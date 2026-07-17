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
import { Role } from '../common/enums/roles.enum';
import { hash } from 'bcryptjs';
import { UploadService } from '../upload/upload.service';
import {
  EleveAccessService,
  ScopedCaller,
} from '../eleves/eleve-access.service';
import { rolesNonAttribuables } from '../common/roles-policy';
import { TokenBlocklistService } from '../auth/token-blocklist.service';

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

    eleve.responsablesLegaux = dto.responsablesLegaux.map((r) =>
      this.encrypt(r),
    );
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

    return parents;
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

    const existing = await this.userModel.findOne({
      email: dto.email.toLowerCase(),
    });
    if (existing) {
      // Rattacher un compte d'une AUTRE école à cet élève le ferait entrer
      // dans deux tenants à la fois — et lui donnerait accès au dossier.
      if ((existing.ecoleId ?? '').toString() !== ecoleId) {
        throw new ForbiddenException(
          'Ce compte appartient à un autre établissement.',
        );
      }
      // Le compte existe déjà : on le lie simplement s'il ne l'est pas encore
      const uid = existing._id;
      if (!eleve.parentIds.some((id) => id.equals(uid))) {
        eleve.parentIds.push(uid);
        await eleve.save();
      }
      return {
        userId: uid.toString(),
        email: existing.email,
        nom: existing.nom,
        prenom: existing.prenom,
        linked: true,
      };
    }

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
    });

    eleve.parentIds.push(createdParent._id);
    await eleve.save();

    return {
      userId: createdParent._id.toString(),
      email: createdParent.email,
      nom: createdParent.nom,
      prenom: createdParent.prenom,
      linked: false,
    };
  }

  async listAllParents(ecoleId: string) {
    return this.userModel
      .find({ ecoleId, roles: Role.PARENT })
      .select('_id email nom prenom roles createdAt')
      .lean()
      .exec();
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
    if (!newPassword || newPassword.length < 8) {
      throw new ConflictException(
        'Le mot de passe doit contenir au moins 8 caractères.',
      );
    }
    await this.assertCanAdministerUser(userId, caller);

    // Le champ de connexion lu par AuthService est `passwordHash` — écrire
    // dans `password` laissait le hash inopérant (réinitialisation sans effet).
    const passwordHash = await hash(newPassword, 12);
    const updated = await this.userModel
      .findByIdAndUpdate(
        userId,
        { $set: { passwordHash } },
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

  async updateUser(
    userId: string,
    dto: { nom?: string; prenom?: string; email?: string; roles?: string[] },
    caller: AccountCaller,
  ) {
    await this.assertCanAdministerUser(userId, caller);

    const callerIsSuperAdmin = caller.roles.includes(Role.SUPER_ADMIN);

    const update: Record<string, unknown> = {};
    if (dto.nom !== undefined) update.nom = dto.nom;
    if (dto.prenom !== undefined) update.prenom = dto.prenom;
    if (dto.email !== undefined) update.email = dto.email;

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

    const updated = await this.userModel
      .findByIdAndUpdate(userId, { $set: update }, { returnDocument: 'after' })
      .select('_id email nom prenom roles createdAt')
      .lean()
      .exec();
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
      .select('_id email nom prenom roles ecoleId createdAt photoMinioPath')
      .lean()
      .exec();
    return Promise.all(
      users.map(async (u) => ({
        ...u,
        photoUrl: u.photoMinioPath
          ? await this.uploadService.getSignedUrl(u.photoMinioPath)
          : null,
      })),
    );
  }

  /**
   * Téléverse/remplace la photo de profil d'un utilisateur (typiquement
   * un enseignant). Restreint à l'école de l'appelant pour éviter les
   * accès cross-tenant.
   */
  async uploadUserPhoto(
    userId: string,
    callerEcoleId: string,
    buffer: Buffer,
    mimeType: string,
  ): Promise<{ photoUrl: string }> {
    const user = await this.userModel.findById(userId).exec();
    if (!user) throw new NotFoundException('Utilisateur introuvable');
    if (user.ecoleId && callerEcoleId && user.ecoleId !== callerEcoleId) {
      throw new ForbiddenException(
        'Cet utilisateur appartient à une autre école',
      );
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

    eleve.parentIds = eleve.parentIds.filter(
      (id) => !id.equals(new Types.ObjectId(userId)),
    );
    await eleve.save();
    return { message: 'Compte parent délié.' };
  }

  private encrypt(r: ResponsableLegalDto): ResponsableLegalSubdoc {
    return {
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
    };
  }

  private decrypt(r: ResponsableLegalSubdoc): Omit<
    ResponsableLegalSubdoc,
    'situationFamiliale'
  > & {
    situationFamiliale: string | null;
  } {
    return {
      type: r.type,
      prenom: r.prenom,
      nom: r.nom,
      telephone: r.telephone,
      email: r.email,
      adresse: r.adresse,
      situationFamiliale: this.crypto.decryptIfPresent(r.situationFamiliale),
      autoriteParentale: r.autoriteParentale,
    };
  }
}
