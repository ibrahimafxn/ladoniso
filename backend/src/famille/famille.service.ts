import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  Eleve,
  EleveDocument,
  ResponsableLegalSubdoc,
} from '../eleves/eleve.schema';
import { User, UserDocument } from '../auth/user.schema';
import { CryptoService } from '../crypto/crypto.service';
import { UpdateFamilleDto } from './dto/update-famille.dto';
import { ResponsableLegalDto } from './dto/responsable-legal.dto';
import { CreateParentDto } from './dto/create-parent.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { Role } from '../common/enums/roles.enum';
import { hash } from 'bcryptjs';
import { UploadService } from '../upload/upload.service';
import {
  EleveAccessService,
  ScopedCaller,
} from '../eleves/eleve-access.service';
import { rolesNonAttribuables } from '../common/roles-policy';
import { TokenBlocklistService } from '../auth/token-blocklist.service';
import { MFA_REQUIRED_ROLES } from '../auth/guards/mfa.guard';
import {
  isStrongPassword,
  STRONG_PASSWORD_MIN_LENGTH,
} from '../common/validators/strong-password.validator';

/** Appelant d'une opération d'administration de compte (`/users/:userId`). */
export interface AccountCaller {
  userId: string;
  roles: string[];
  ecoleId?: string | null;
}

@Injectable()
export class FamilleService {
  constructor(
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private crypto: CryptoService,
    private uploadService: UploadService,
    private eleveAccess: EleveAccessService,
    private blocklist: TokenBlocklistService,
  ) {}

  async getFamille(eleveId: string, user: ScopedCaller, ecoleId?: string) {
    // Responsables légaux = données personnelles déchiffrées. Le TenantGuard
    // ne protège pas cette route (clé = `:id` élève, pas `ecoleId`).
    await this.eleveAccess.assertCanAccessEleve(eleveId, user, ecoleId);

    const eleve = await this.eleveModel.findById(eleveId).lean().exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');

    return eleve.responsablesLegaux.map((r) => this.decrypt(r));
  }

  async updateFamille(
    eleveId: string,
    dto: UpdateFamilleDto,
    user: ScopedCaller,
    ecoleId?: string,
  ) {
    await this.eleveAccess.assertCanAccessEleve(eleveId, user, ecoleId);

    const eleve = await this.eleveModel.findById(eleveId).exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');

    const previousUserIds = new Set(
      (eleve.responsablesLegaux ?? [])
        .filter((r) => r.userId)
        .map((r) => r.userId!.toString()),
    );
    // Les `_id` déjà attribués par Mongoose à ce document : un `id` envoyé
    // par le client qui n'en fait pas partie est ignoré (nouveau responsable
    // ou valeur forgée), pour laisser Mongoose lui attribuer un `_id` propre
    // plutôt que d'imposer une valeur arbitraire.
    const previousIds = new Set(
      (eleve.responsablesLegaux ?? [])
        .filter((r) => r._id)
        .map((r) => r._id!.toString()),
    );

    // Le lien responsable↔compte ne peut être établi que par `createParent`
    // (qui vérifie l'école et l'absence de doublon père/mère). Le client se
    // contente de faire écho au `userId` reçu via GET ; un `userId` qui ne
    // correspond à AUCUN lien déjà présent sur ce document est donc ignoré,
    // pour empêcher un appelant de forger un lien vers un compte arbitraire.
    eleve.responsablesLegaux = dto.responsablesLegaux.map((r) => {
      if (r.id && !previousIds.has(r.id)) {
        r = { ...r, id: undefined };
      }
      const encrypted = this.encrypt(r);
      if (
        encrypted.userId &&
        !previousUserIds.has(encrypted.userId.toString())
      ) {
        encrypted.userId = null;
      }
      return encrypted;
    });

    // Un responsable supprimé (ou dont le lien est retiré) ne doit plus
    // laisser son compte accéder au dossier de l'élève : sans ce nettoyage,
    // le compte restait dans `parentIds` alors qu'aucun responsable légal
    // ne le justifie plus.
    const remainingUserIds = new Set(
      eleve.responsablesLegaux
        .filter((r) => r.userId)
        .map((r) => r.userId!.toString()),
    );
    const dropped = new Set(
      [...previousUserIds].filter((id) => !remainingUserIds.has(id)),
    );
    if (dropped.size > 0) {
      eleve.parentIds = eleve.parentIds.filter(
        (id) => !dropped.has(id.toString()),
      );
    }

    await eleve.save();

    return eleve.responsablesLegaux.map((r) => this.decrypt(r));
  }

  async getParents(eleveId: string, user: ScopedCaller, ecoleId?: string) {
    await this.eleveAccess.assertCanAccessEleve(eleveId, user, ecoleId);

    const eleve = await this.eleveModel.findById(eleveId).lean().exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');

    const parents = await this.userModel
      .find({ _id: { $in: eleve.parentIds ?? [] } })
      .select('_id email nom prenom roles createdAt')
      .lean()
      .exec();

    // Indique, pour chaque compte, le responsable légal (père/mère/tuteur)
    // auquel il est rattaché, pour affichage côté fiche élève.
    const typeByUserId = new Map<string, string>();
    for (const r of eleve.responsablesLegaux ?? []) {
      if (r.userId) typeByUserId.set(r.userId.toString(), r.type);
    }

    return parents.map((p) => ({
      ...p,
      responsableType: typeByUserId.get(p._id.toString()) ?? null,
    }));
  }

  async createParent(
    eleveId: string,
    dto: CreateParentDto,
    ecoleId: string,
    user: ScopedCaller,
  ) {
    await this.eleveAccess.assertCanAccessEleve(eleveId, user, ecoleId);

    const eleve = await this.eleveModel.findById(eleveId).exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');

    // Recherche par `_id` stable plutôt que par position dans le tableau :
    // un ajout/suppression concurrent d'un autre responsable (par un autre
    // utilisateur, entre le chargement de la fiche et cette requête) décale
    // les index sans invalider les `_id`, qui restent donc fiables.
    const responsable = (eleve.responsablesLegaux ?? []).find(
      (r) => r._id?.toString() === dto.responsableId,
    );
    if (!responsable) {
      throw new NotFoundException(
        'Responsable légal introuvable pour cet élève (la fiche a peut-être changé, merci de rafraîchir la page).',
      );
    }
    const previousUserId = responsable.userId;

    const existing = await this.userModel.findOne({
      email: dto.email.trim().toLowerCase(),
      ecoleId,
    });

    let result: {
      userId: string;
      email: string;
      nom: string | null;
      prenom: string | null;
      linked: boolean;
    };
    let uid: Types.ObjectId;

    if (existing) {
      // Rattacher un compte d'une AUTRE école à cet élève le ferait entrer
      // dans deux tenants à la fois — et lui donnerait accès au dossier.
      if ((existing.ecoleId ?? '').toString() !== ecoleId) {
        throw new ForbiddenException(
          'Ce compte appartient à un autre établissement.',
        );
      }
      uid = existing._id;

      // Un même compte ne peut pas être le père ET la mère (ou tout autre
      // doublon) d'un même élève : un responsable = un compte, un compte =
      // un seul rôle de responsable par élève.
      const autreResponsable = (eleve.responsablesLegaux ?? []).find(
        (r) => r._id?.toString() !== dto.responsableId && r.userId?.equals(uid),
      );
      if (autreResponsable) {
        throw new ConflictException(
          `Ce compte est déjà lié comme ${autreResponsable.type === 'pere' ? 'père' : autreResponsable.type === 'mere' ? 'mère' : 'tuteur'} de cet élève.`,
        );
      }

      if (!eleve.parentIds.some((id) => id.equals(uid))) {
        eleve.parentIds.push(uid);
      }
      result = {
        userId: uid.toString(),
        email: existing.email,
        nom: existing.nom,
        prenom: existing.prenom,
        linked: true,
      };
    } else {
      if (!dto.password)
        throw new ConflictException(
          'Un mot de passe est requis pour créer un nouveau compte.',
        );

      const passwordHash = await hash(dto.password, 12);
      const createdParent = await this.userModel.create({
        email: dto.email.toLowerCase(),
        passwordHash,
        roles: [Role.PARENT],
        ecoleId,
        nom: dto.nom ?? null,
        prenom: dto.prenom ?? null,
        mfaSecret: null,
        // Mot de passe saisi par l'école pour le compte du responsable,
        // pas par le parent lui-même : changement forcé à la 1ère connexion.
        mustChangePassword: true,
      });

      uid = createdParent._id;
      eleve.parentIds.push(uid);
      result = {
        userId: uid.toString(),
        email: createdParent.email,
        nom: createdParent.nom,
        prenom: createdParent.prenom,
        linked: false,
      };
    }

    // Un seul compte lié par responsable : si ce responsable pointait déjà
    // vers un autre compte, on le délie (l'ancien compte n'est plus rattaché
    // à cet élève via ce responsable).
    if (previousUserId && !previousUserId.equals(uid)) {
      eleve.parentIds = eleve.parentIds.filter(
        (id) => !id.equals(previousUserId),
      );
    }
    responsable.userId = uid;
    eleve.markModified('responsablesLegaux');
    await eleve.save();

    return result;
  }

  async listAllParents(ecoleId: string) {
    return this.userModel
      .find({ ecoleId, roles: Role.PARENT })
      .select('_id email nom prenom telephone roles createdAt')
      .lean()
      .exec();
  }

  /**
   * Parents groupés par section, avec téléphone — pour l'onglet WhatsApp.
   *
   * L'agrégation part des élèves actifs, remonte vers les comptes parents
   * via `parentIds`, et enrichit avec le nom de la section. Les parents
   * sans téléphone sont inclus (le frontend affiche « aucun numéro »).
   */
  async parentsParSection(ecoleId: string) {
    if (!Types.ObjectId.isValid(ecoleId)) {
      throw new ForbiddenException('Aucune école associée à ce compte');
    }

    return this.eleveModel.aggregate([
      {
        $match: {
          ecoleId: new Types.ObjectId(ecoleId),
          actif: true,
          sectionId: { $ne: null },
        },
      },
      { $unwind: '$parentIds' },
      {
        $group: {
          _id: '$sectionId',
          parentIds: { $addToSet: '$parentIds' },
          eleveCount: { $addToSet: '$_id' },
        },
      },
      {
        $lookup: {
          from: 'sections',
          let: { sectionId: '$_id' },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ['$_id', '$$sectionId'] },
                    { $eq: ['$ecoleId', new Types.ObjectId(ecoleId)] },
                  ],
                },
              },
            },
            { $project: { nom: 1, niveau: 1 } },
          ],
          as: 'section',
        },
      },
      { $unwind: '$section' },
      {
        $lookup: {
          from: 'users',
          let: { parentIds: '$parentIds' },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $in: ['$_id', '$$parentIds'] },
                    { $eq: ['$ecoleId', ecoleId] },
                    { $in: [Role.PARENT, '$roles'] },
                  ],
                },
              },
            },
            {
              $project: {
                _id: 1,
                nom: 1,
                prenom: 1,
                email: 1,
                telephone: 1,
              },
            },
          ],
          as: 'parents',
        },
      },
      {
        $project: {
          _id: 0,
          sectionId: '$_id',
          sectionNom: '$section.nom',
          sectionNiveau: '$section.niveau',
          eleveCount: { $size: '$eleveCount' },
          parents: {
            $map: {
              input: '$parents',
              as: 'p',
              in: {
                _id: '$$p._id',
                nom: '$$p.nom',
                prenom: '$$p.prenom',
                email: '$$p.email',
                telephone: '$$p.telephone',
              },
            },
          },
        },
      },
      { $sort: { sectionNom: 1 } },
    ]);
  }

  /**
   * Garde-fou commun aux trois opérations d'administration de comptes
   * (`resetPassword`, `updateUser`, `deleteUser`). Ces routes sont indexées
   * par `:userId` : le TenantGuard ne voit aucun `ecoleId` dans la requête et
   * les laisse donc passer intégralement. Sans ce contrôle, un DIRECTEUR
   * pouvait administrer N'IMPORTE QUEL compte de la plateforme — y compris
   * un SUPER_ADMIN.
   *
   * Renvoie le compte cible, vérifié dans le périmètre de l'appelant.
   */
  private async assertCanAdministerUser(
    userId: string,
    caller: AccountCaller,
  ): Promise<UserDocument> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new NotFoundException('Utilisateur introuvable');
    }
    const target = await this.userModel.findById(userId).exec();
    if (!target) throw new NotFoundException('Utilisateur introuvable');
    const targetUser = target as UserDocument;

    if (caller.roles.includes(Role.SUPER_ADMIN)) return targetUser;

    // Un compte école n'administre que les comptes de SA propre école…
    if (!caller.ecoleId) {
      throw new ForbiddenException('Aucune école associée à ce compte');
    }
    if ((targetUser.ecoleId ?? '').toString() !== caller.ecoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }
    // …et jamais un compte plateforme ou de tutelle, même dans son école.
    const targetRoles: string[] = targetUser.roles ?? [];
    if (rolesNonAttribuables(targetRoles, false).length > 0) {
      throw new ForbiddenException(
        'Ce compte relève de la plateforme ou de la tutelle : administration réservée au super-administrateur.',
      );
    }
    return targetUser;
  }

  async resetPassword(
    userId: string,
    newPassword: string,
    caller: AccountCaller,
  ) {
    // L'autorisation doit être vérifiée AVANT toute validation du mot de
    // passe : un appelant non habilité (autre école, cible privilégiée...)
    // ne doit recevoir qu'un refus d'accès, jamais un signal sur la
    // validité de l'entrée qu'il a soumise.
    await this.assertCanAdministerUser(userId, caller);
    if (!isStrongPassword(newPassword)) {
      throw new ConflictException(
        `Le mot de passe doit contenir au moins ${STRONG_PASSWORD_MIN_LENGTH} caractères, avec une majuscule, une minuscule et un chiffre.`,
      );
    }

    // Le champ de connexion lu par AuthService est `passwordHash` — écrire
    // dans `password` laissait le hash inopérant (réinitialisation sans effet).
    const passwordHash = await hash(newPassword, 12);
    const updated = await this.userModel
      .findByIdAndUpdate(
        userId,
        // Le nouveau mot de passe est choisi par l'admin/directeur, pas par
        // le titulaire du compte : celui-ci devra en choisir un à lui dès
        // sa prochaine connexion.
        { $set: { passwordHash, mustChangePassword: true } },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
    if (!updated) throw new NotFoundException('Utilisateur introuvable');

    // Une réinitialisation fait suite à une perte ou à une compromission :
    // laisser vivre les sessions ouvertes laisserait l'attaquant en place.
    await this.blocklist.revokeAllForUser(userId);

    return { message: 'Mot de passe réinitialisé.' };
  }

  async updateUser(userId: string, dto: UpdateUserDto, caller: AccountCaller) {
    const targetUser = await this.assertCanAdministerUser(userId, caller);

    const callerIsSuperAdmin = caller.roles.includes(Role.SUPER_ADMIN);

    const update: Record<string, unknown> = {};
    if (dto.nom !== undefined) update.nom = dto.nom;
    if (dto.prenom !== undefined) update.prenom = dto.prenom;
    if (dto.email !== undefined) {
      const normalizedEmail = dto.email.trim().toLowerCase();
      if (!normalizedEmail) {
        throw new ConflictException('Email obligatoire.');
      }
      if (normalizedEmail !== targetUser.email.toLowerCase()) {
        const existing = await this.userModel.findOne({
          email: normalizedEmail,
          ecoleId: targetUser.ecoleId ?? null,
          _id: { $ne: targetUser._id },
        });
        if (existing) {
          throw new ConflictException('Un compte existe déjà avec cet email.');
        }
      }
      update.email = normalizedEmail;
    }

    if (dto.roles !== undefined) {
      // Sans ce filtre, un DIRECTEUR se PATCHait lui-même en SUPER_ADMIN et
      // franchissait le TenantGuard sur toutes les écoles. Même liste de
      // rôles attribuables que `/auth/register`.
      const refuses = rolesNonAttribuables(dto.roles, callerIsSuperAdmin);
      if (refuses.length > 0) {
        throw new ForbiddenException(
          `Rôle(s) non autorisé(s) pour cet appelant : ${refuses.join(', ')}`,
        );
      }
      update.roles = dto.roles;
    }

    let updated;
    try {
      updated = await this.userModel
        .findByIdAndUpdate(
          userId,
          { $set: update },
          { returnDocument: 'after' },
        )
        .select('_id email nom prenom roles createdAt')
        .lean()
        .exec();
    } catch (error) {
      if (this.isDuplicateEmailError(error)) {
        throw new ConflictException('Un compte existe déjà avec cet email.');
      }
      throw error;
    }
    if (!updated) throw new NotFoundException('Utilisateur introuvable');

    // Les rôles voyagent DANS le JWT : sans révocation, une rétrogradation
    // ne prendrait effet qu'à l'expiration du token d'accès en cours.
    if (dto.roles !== undefined) {
      await this.blocklist.revokeAllForUser(userId);
    }

    return updated;
  }

  async deleteUser(userId: string, caller: AccountCaller) {
    if (userId === caller.userId) {
      throw new ConflictException('Impossible de supprimer son propre compte.');
    }
    await this.assertCanAdministerUser(userId, caller);

    await this.userModel.findByIdAndDelete(userId).exec();
    // Un compte supprimé dont les sessions survivent continue d'appeler l'API.
    await this.blocklist.revokeAllForUser(userId);

    return { message: 'Compte supprimé.' };
  }

  /**
   * Liste les utilisateurs, scopés par école ET par périmètre métier
   * de l'appelant. La portée appliquée :
   *
   *  - SUPER_ADMIN   : multi-tenant complet (ecoleId facultatif).
   *  - ADMIN/DIRECTEUR : tous les utilisateurs de leur école.
   *  - ENSEIGNANT/ATSEM : staff complet (DIR, ADMIN, ENS, ATSEM, SURVEILLANT)
   *    + uniquement les PARENTS rattachés aux élèves de leurs sections.
   *  - PARENT        : uniquement les ENSEIGNANT/ATSEM des sections où
   *    sont scolarisés ses propres enfants, plus la DIRECTION (DIRECTEUR/ADMIN).
   *    Aucun autre parent visible.
   *
   * Les photos de profil sont signées (URL temporaire MinIO) si présentes.
   */
  async listUsersByRole(
    ecoleId: string,
    role?: string,
    caller?: { userId: string; roles: string[] },
  ) {
    const filter: Record<string, unknown> = {};
    if (ecoleId) filter.ecoleId = ecoleId;
    if (role) filter.roles = role;

    // ── Filtrage métier additionnel par périmètre du caller ─────────
    const callerRoles = caller?.roles ?? [];
    const callerId = caller?.userId;
    const isSuper = callerRoles.includes(Role.SUPER_ADMIN);
    const isStaffFull =
      callerRoles.includes(Role.DIRECTEUR) || callerRoles.includes(Role.ADMIN);
    const isTeacher =
      callerRoles.includes(Role.ENSEIGNANT) || callerRoles.includes(Role.ATSEM);
    const isParent = callerRoles.includes(Role.PARENT);

    if (!isSuper && !isStaffFull && callerId && ecoleId) {
      const ecoleObjId = new Types.ObjectId(ecoleId);
      const callerObjId = new Types.ObjectId(callerId);

      if (isTeacher) {
        // Sections enseignées par cet utilisateur
        const sections = await this.eleveModel.db
          .collection('sections')
          .find(
            { ecoleId: ecoleObjId, enseignantId: callerObjId },
            { projection: { _id: 1 } },
          )
          .toArray();
        const sectionIds = sections.map((s) => s._id);

        // Parents des élèves de ces sections
        const eleves = await this.eleveModel
          .find({ ecoleId: ecoleObjId, sectionId: { $in: sectionIds } })
          .select('parentIds')
          .lean()
          .exec();
        const parentIdSet = new Set<string>();
        for (const e of eleves)
          for (const p of e.parentIds ?? []) parentIdSet.add(p.toString());

        // Tout sauf les autres parents : on garde le staff complet de l'école
        // (sauf rôle DIRECTEUR/ADMIN/ENSEIGNANT/ATSEM/PARENT — on filtre les PARENT)
        filter.$or = [
          {
            roles: {
              $in: [
                Role.DIRECTEUR,
                Role.ADMIN,
                Role.ENSEIGNANT,
                Role.ATSEM,
                Role.SURVEILLANT,
              ],
            },
          },
          {
            roles: Role.PARENT,
            _id: {
              $in: Array.from(parentIdSet).map((id) => new Types.ObjectId(id)),
            },
          },
        ];
      } else if (isParent) {
        // Sections où ses propres enfants sont scolarisés
        const eleves = await this.eleveModel
          .find({ ecoleId: ecoleObjId, parentIds: callerObjId })
          .select('sectionId')
          .lean()
          .exec();
        const sectionIds = [
          ...new Set(
            eleves
              .map((e) => e.sectionId?.toString())
              .filter((v): v is string => !!v),
          ),
        ].map((id) => new Types.ObjectId(id));

        // Enseignants/ATSEM rattachés à ces sections
        const sections = await this.eleveModel.db
          .collection('sections')
          .find(
            { ecoleId: ecoleObjId, _id: { $in: sectionIds } },
            { projection: { enseignantId: 1 } },
          )
          .toArray();
        const enseignantIds = sections
          .map((s) => s['enseignantId'])
          .filter((v) => !!v) as Types.ObjectId[];

        filter.$or = [
          // Direction visible — un parent peut toujours joindre la direction
          { roles: { $in: [Role.DIRECTEUR, Role.ADMIN] } },
          // Enseignants/ATSEM des sections de ses enfants
          {
            roles: { $in: [Role.ENSEIGNANT, Role.ATSEM] },
            _id: { $in: enseignantIds },
          },
        ];
      }
    }

    const users = await this.userModel
      .find(filter)
      .select(
        '_id email nom prenom roles ecoleId createdAt photoMinioPath mfaSecret',
      )
      .lean()
      .exec();

    // Pour les comptes PARENT affichés : la liste "Utilisateurs" ne montrait
    // jusqu'ici que nom/prénom/email/rôle, sans dire à quel(s) élève(s) le
    // compte est rattaché — impossible de vérifier un compte parent sans
    // rouvrir la fiche de chaque élève un par un.
    const parentIds = users
      .filter((u) => (u.roles ?? []).includes(Role.PARENT))
      .map((u) => u._id);
    const enfantsByParentId = new Map<
      string,
      { _id: string; prenom: string; nom: string }[]
    >();
    if (parentIds.length > 0) {
      const eleves = await this.eleveModel
        .find({ parentIds: { $in: parentIds } })
        .select('prenom nom parentIds')
        .lean()
        .exec();
      for (const e of eleves) {
        const enfant = { _id: e._id.toString(), prenom: e.prenom, nom: e.nom };
        for (const pid of e.parentIds ?? []) {
          const key = pid.toString();
          if (!enfantsByParentId.has(key)) enfantsByParentId.set(key, []);
          enfantsByParentId.get(key)!.push(enfant);
        }
      }
    }

    return Promise.all(
      users.map(async (u) => {
        // `mfaSecret` n'est lu que pour dériver un booléen : le secret TOTP
        // brut ne doit jamais quitter le backend (fiche « Utilisateurs »).
        const { mfaSecret, ...rest } = u;
        return {
          ...rest,
          mfaEnabled: !!mfaSecret,
          mfaRequired: (u.roles ?? []).some((r) =>
            MFA_REQUIRED_ROLES.includes(r),
          ),
          photoUrl: u.photoMinioPath
            ? await this.uploadService.getSignedUrl(u.photoMinioPath)
            : null,
          enfants: (u.roles ?? []).includes(Role.PARENT)
            ? (enfantsByParentId.get(u._id.toString()) ?? [])
            : undefined,
        };
      }),
    );
  }

  /** Profil du compte connecté (dont photoUrl signée), pour l'en-tête d'accueil. */
  async getOwnProfile(userId: string) {
    const u = await this.userModel
      .findById(userId)
      .select('_id email nom prenom roles photoMinioPath')
      .lean()
      .exec();
    if (!u) throw new NotFoundException('Utilisateur introuvable');
    return {
      ...u,
      photoUrl: u.photoMinioPath
        ? await this.uploadService.getSignedUrl(u.photoMinioPath)
        : null,
    };
  }

  /**
   * Téléverse/remplace la photo de profil d'un utilisateur. Autorisé pour
   * DIRECTEUR/ADMIN sur n'importe quel compte de leur école, ou pour
   * n'importe quel utilisateur sur son propre compte (auto-service).
   * Restreint à l'école de l'appelant pour éviter les accès cross-tenant.
   */
  async uploadUserPhoto(
    userId: string,
    callerEcoleId: string,
    buffer: Buffer,
    mimeType: string,
    caller: { userId: string; roles: string[] },
  ): Promise<{ photoUrl: string }> {
    const isSelf = caller.userId === userId;

    let user: UserDocument;
    if (isSelf) {
      const found = await this.userModel.findById(userId).exec();
      if (!found) throw new NotFoundException('Utilisateur introuvable');
      user = found;
    } else {
      const isAdmin =
        caller.roles.includes(Role.DIRECTEUR) ||
        caller.roles.includes(Role.ADMIN) ||
        caller.roles.includes(Role.SUPER_ADMIN);
      if (!isAdmin) {
        throw new ForbiddenException(
          'Vous ne pouvez modifier que votre propre photo',
        );
      }
      // Même garde fail-closed que resetPassword/updateUser/deleteUser :
      // `user.ecoleId && callerEcoleId && …` sautait silencieusement le
      // contrôle dès que la CIBLE n'avait pas d'ecoleId — précisément le cas
      // des comptes SUPER_ADMIN et institutionnels. Un DIRECTEUR pouvait donc
      // remplacer la photo de profil d'un compte de tutelle sans aucune
      // vérification d'appartenance.
      user = await this.assertCanAdministerUser(userId, {
        userId: caller.userId,
        roles: caller.roles,
        ecoleId: callerEcoleId || null,
      });
    }

    const ecoleSegment = user.ecoleId ?? 'global';
    const ext = mimeType.split('/')[1] ?? 'jpg';
    const objectPath = `users/${ecoleSegment}/${userId}/photo.${ext}`;

    await this.uploadService.uploadFile(objectPath, buffer, mimeType);
    user.photoMinioPath = objectPath;
    await user.save();

    const photoUrl = await this.uploadService.getSignedUrl(objectPath);
    return { photoUrl };
  }

  async unlinkParent(
    eleveId: string,
    userId: string,
    user: ScopedCaller,
    ecoleId?: string,
  ) {
    await this.eleveAccess.assertCanAccessEleve(eleveId, user, ecoleId);

    const eleve = await this.eleveModel.findById(eleveId).exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');

    const uidObj = new Types.ObjectId(userId);
    eleve.parentIds = eleve.parentIds.filter((id) => !id.equals(uidObj));
    for (const r of eleve.responsablesLegaux ?? []) {
      if (r.userId?.equals(uidObj)) r.userId = null;
    }
    eleve.markModified('responsablesLegaux');
    await eleve.save();
    return { message: 'Compte parent délié.' };
  }

  private isDuplicateEmailError(error: unknown): boolean {
    if (!error || typeof error !== 'object') return false;
    const mongoError = error as {
      code?: unknown;
      keyPattern?: Record<string, unknown>;
      keyValue?: Record<string, unknown>;
    };
    return (
      mongoError.code === 11000 &&
      (mongoError.keyPattern?.['email'] === 1 ||
        mongoError.keyValue?.['email'] !== undefined)
    );
  }

  private encrypt(r: ResponsableLegalDto): ResponsableLegalSubdoc {
    return {
      // Omis (undefined) si absent : Mongoose attribue alors un `_id` neuf
      // au moment de l'assignation à `eleve.responsablesLegaux`.
      _id: r.id ? new Types.ObjectId(r.id) : undefined,
      type: r.type,
      prenom: r.prenom,
      nom: r.nom,
      telephone: r.telephone ?? null,
      email: r.email ?? null,
      adresse: r.adresse ?? null,
      situationFamiliale: this.crypto.encryptIfPresent(
        r.situationFamiliale ?? null,
      ),
      autoriteParentale: r.autoriteParentale ?? false,
      userId: r.userId ? new Types.ObjectId(r.userId) : null,
    };
  }

  private decrypt(r: ResponsableLegalSubdoc): Omit<
    ResponsableLegalSubdoc,
    'situationFamiliale' | 'userId' | '_id'
  > & {
    id: string | null;
    situationFamiliale: string | null;
    userId: string | null;
  } {
    return {
      id: r._id ? r._id.toString() : null,
      type: r.type,
      prenom: r.prenom,
      nom: r.nom,
      telephone: r.telephone,
      email: r.email,
      adresse: r.adresse,
      situationFamiliale: this.crypto.decryptIfPresent(r.situationFamiliale),
      autoriteParentale: r.autoriteParentale,
      userId: r.userId ? r.userId.toString() : null,
    };
  }
}
