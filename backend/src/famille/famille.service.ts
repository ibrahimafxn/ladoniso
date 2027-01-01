import { verifierFonctionPersonnel } from '../schools/fonctions-personnel';
import { School, SchoolDocument } from '../schools/school.schema';
import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { contexteScolaire } from '../schools/annee-active';
import { linkedParents, parentLinkFilter } from '../eleves/student-scope';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import {
  DossierScolarite,
  DossierScolariteDocument,
} from '../inscriptions/dossier-scolarite.schema';
import { User, UserDocument } from '../auth/user.schema';
import { CryptoService } from '../crypto/crypto.service';
import { UpdateFamilleDto } from './dto/update-famille.dto';
import { ResponsablesLiesService } from './responsables-lies.service';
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
    crypto: CryptoService,
    private uploadService: UploadService,
    private eleveAccess: EleveAccessService,
    private blocklist: TokenBlocklistService,
    @InjectModel(DossierScolarite.name)
    private dossiers: Model<DossierScolariteDocument>,
    private readonly liens: ResponsablesLiesService = new ResponsablesLiesService(
      eleveModel,
      userModel,
      crypto,
    ),
    @InjectModel(School.name)
    private readonly schoolModel?: Model<SchoolDocument>,
  ) {}

  async getFamille(eleveId: string, user: ScopedCaller, ecoleId?: string) {
    // Responsables légaux = données personnelles déchiffrées. Le TenantGuard
    // ne protège pas cette route (clé = `:id` élève, pas `ecoleId`).
    await this.eleveAccess.assertCanAccessEleve(eleveId, user, ecoleId);

    const eleve = await this.eleveModel
      .findById(eleveId, '+parentIdsRevoques')
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');

    return this.vueFamille(eleve, user);
  }

  private async vueFamille(
    eleve: Eleve & { _id: Types.ObjectId },
    user: ScopedCaller,
  ) {
    const direction =
      user?.roles?.some(
        (role) => role === Role.ADMIN || role === Role.DIRECTEUR,
      ) ?? false;
    const lignes = await this.liens.lire(eleve, direction);
    return lignes.map(({ _id, userId, ...r }) => ({
      ...r,
      id: _id?.toString() ?? null,
      userId: userId?.toString() ?? null,
    }));
  }

  async updateFamille(
    eleveId: string,
    dto: UpdateFamilleDto,
    user: ScopedCaller,
    ecoleId?: string,
  ) {
    await this.eleveAccess.assertCanAccessEleve(eleveId, user, ecoleId);

    const eleve = await this.eleveModel
      .findById(eleveId, '+parentIdsRevoques')
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');

    const previousUserIds = new Set(
      (eleve.responsablesLegaux ?? [])
        .filter((r) => r.userId)
        .map((r) => r.userId!.toString()),
    );
    const avant = eleve.toObject?.() ?? { ...eleve };
    const lignes = this.liens.preparer(avant, dto.responsablesLegaux);
    eleve.responsablesLegaux = lignes;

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

    await this.sauvegarderEtRevoquer(
      eleve,
      [...dropped].map((id) => new Types.ObjectId(id)),
      undefined,
      lignes.some((r) => r.userId)
        ? (session) =>
            this.liens.synchroniser(
              avant,
              lignes,
              dto.responsablesLegaux,
              session,
            )
        : undefined,
    );

    return this.vueFamille(eleve.toObject?.() ?? eleve, user);
  }

  async getParents(eleveId: string, user: ScopedCaller, ecoleId?: string) {
    await this.eleveAccess.assertCanAccessEleve(eleveId, user, ecoleId);

    const eleve = await this.eleveModel
      .findById(eleveId, '+parentIdsRevoques')
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');

    const revoques = new Set((eleve.parentIdsRevoques ?? []).map(String));
    const parentSeul =
      user?.roles.includes(Role.PARENT) &&
      !user.roles.some(
        (role) => role === Role.ADMIN || role === Role.DIRECTEUR,
      );
    const actifs = (eleve.parentIds ?? []).filter(
      (id) =>
        !revoques.has(String(id)) &&
        (!parentSeul || String(id) === user.userId),
    );
    if (!actifs.length) return [];
    const parents = await this.userModel
      .find({
        _id: { $in: actifs },
        ecoleId: String(eleve.ecoleId),
        roles: Role.PARENT,
      })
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

      if (!(existing.roles ?? []).includes(Role.PARENT)) {
        await this.userModel
          .updateOne(
            { _id: uid, ecoleId },
            { $addToSet: { roles: Role.PARENT } },
          )
          .exec();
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
        email: dto.email.trim().toLowerCase(),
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
    await this.sauvegarderEtRevoquer(
      eleve,
      previousUserId && !previousUserId.equals(uid) ? [previousUserId] : [],
      uid,
    );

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
      {
        $set: {
          parentIds: {
            $setDifference: [
              { $ifNull: ['$parentIds', []] },
              { $ifNull: ['$parentIdsRevoques', []] },
            ],
          },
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
                    { $eq: [{ $type: '$whatsappOptInAt' }, 'date'] },
                    { $eq: ['$contactOptInPhone', '$telephone'] },
                    { $eq: [{ $type: '$telephone' }, 'string'] },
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

    if (dto.fonctionPersonnel !== undefined) {
      if (dto.fonctionPersonnel !== null) {
        await verifierFonctionPersonnel(
          this.schoolModel,
          targetUser.ecoleId,
          dto.roles ?? targetUser.roles,
          dto.fonctionPersonnel,
        );
      }
      update.fonctionPersonnel = dto.fonctionPersonnel;
    } else if (
      targetUser.fonctionPersonnel &&
      dto.roles?.includes(Role.PARENT)
    ) {
      update.fonctionPersonnel = null;
    }

    const modifier = async (session?: ClientSession) => {
      const compte = await this.userModel
        .findByIdAndUpdate(
          userId,
          { $set: update },
          { returnDocument: 'after', ...(session ? { session } : {}) },
        )
        .select('_id email nom prenom roles fonctionPersonnel createdAt')
        .lean()
        .exec();
      if (
        compte &&
        session &&
        targetUser.ecoleId &&
        compte.roles.includes(Role.PARENT)
      ) {
        await this.liens.diffuser(
          targetUser.ecoleId,
          compte._id,
          {
            ...(dto.nom !== undefined ? { nom: dto.nom } : {}),
            ...(dto.prenom !== undefined ? { prenom: dto.prenom } : {}),
          },
          session,
        );
      }
      return compte;
    };
    let updated;
    try {
      const diffuser =
        targetUser.roles.includes(Role.PARENT) &&
        targetUser.ecoleId &&
        (dto.nom !== undefined || dto.prenom !== undefined);
      updated = diffuser
        ? await this.userModel.db.transaction(modifier)
        : await modifier();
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
    const uid = new Types.ObjectId(userId);
    await this.eleveModel.db.transaction(async (session) => {
      await this.userModel.findByIdAndDelete(userId, { session }).exec();
      await this.eleveModel
        .updateMany(
          { parentIds: uid },
          {
            $pull: { parentIds: uid },
            $set: { 'responsablesLegaux.$[responsable].userId': null },
          },
          { session, arrayFilters: [{ 'responsable.userId': uid }] },
        )
        .exec();
      await this.dossiers
        .updateMany(
          { comptesFamille: uid },
          { $pull: { comptesFamille: uid } },
          { session },
        )
        .exec();
    });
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

    const childScope: Record<string, unknown> = ecoleId
      ? { ecoleId: new Types.ObjectId(ecoleId) }
      : {};
    if (!isSuper && !ecoleId) throw new ForbiddenException('École requise');
    if (!isSuper && !isStaffFull && callerId && ecoleId) {
      const ecoleObjId = new Types.ObjectId(ecoleId);
      const callerObjId = new Types.ObjectId(callerId);

      if (isTeacher) {
        if (!this.schoolModel) throw new ForbiddenException('École requise');
        const { active } = await contexteScolaire(this.schoolModel, ecoleId);
        // Sections enseignées par cet utilisateur
        const sections = await this.eleveModel.db
          .collection('sections')
          .find(
            {
              ecoleId: ecoleObjId,
              enseignantId: callerObjId,
              active: true,
              anneeScol: active,
            },
            { projection: { _id: 1 } },
          )
          .toArray();
        const sectionIds = sections.map((s) => s._id);

        childScope.sectionId = { $in: sectionIds };
        childScope.actif = true;
        // Parents des élèves de ces sections
        const eleves = await this.eleveModel
          .find(childScope)
          .select('parentIds parentIdsRevoques')
          .lean()
          .exec();
        const parentIdSet = new Set<string>();
        for (const e of eleves)
          for (const p of linkedParents(e)) parentIdSet.add(p.toString());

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
          .find({ ecoleId: ecoleObjId, ...parentLinkFilter(callerObjId) })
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
        '_id email nom prenom roles ecoleId createdAt photoMinioPath mfaSecret' +
          (isStaffFull || isSuper ? ' fonctionPersonnel' : ''),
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
        .find({ ...childScope, parentIds: { $in: parentIds } })
        .select('prenom nom parentIds parentIdsRevoques')
        .lean()
        .exec();
      for (const e of eleves) {
        const enfant = { _id: e._id.toString(), prenom: e.prenom, nom: e.nom };
        for (const pid of linkedParents(e)) {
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
    await this.sauvegarderEtRevoquer(eleve, [uidObj]);
    return { message: 'Compte parent délié.' };
  }

  private async sauvegarderEtRevoquer(
    eleve: EleveDocument,
    comptes: Types.ObjectId[],
    retabli?: Types.ObjectId,
    synchroniser?: (session: ClientSession) => Promise<void>,
  ) {
    if (!comptes.length && !retabli && !synchroniser) {
      await eleve.save();
      return;
    }
    // Connection.transaction restaure le suivi des champs Mongoose si une
    // transaction doit être rejouée après un conflit d'écriture.
    await this.eleveModel.db.transaction(async (session) => {
      await synchroniser?.(session);
      await eleve.save({ session });
      const filtre = { _id: eleve._id, ecoleId: eleve.ecoleId };
      if (retabli) {
        await this.eleveModel
          .updateMany(
            filtre,
            { $pull: { parentIdsRevoques: retabli } },
            { session },
          )
          .exec();
      }
      if (!comptes.length) return;
      await this.eleveModel
        .updateMany(
          filtre,
          { $addToSet: { parentIdsRevoques: { $each: comptes } } },
          { session },
        )
        .exec();
      await this.dossiers
        .updateMany(
          {
            ecoleId: eleve.ecoleId,
            $or: [{ eleveId: eleve._id }, { eleveReinscriptionId: eleve._id }],
          },
          { $pull: { comptesFamille: { $in: comptes } } },
          { session },
        )
        .exec();
    });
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
}
