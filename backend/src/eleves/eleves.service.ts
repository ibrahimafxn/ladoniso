import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Eleve, EleveDocument } from './eleve.schema';
import { CreateEleveDto } from './dto/create-eleve.dto';
import { UpdateEleveDto } from './dto/update-eleve.dto';
import { Role } from '../common/enums/roles.enum';
import { UploadService } from '../upload/upload.service';
import { SectionAccessService } from '../sections/section-access.service';
import { EleveAccessService, EleveScopeFields } from './eleve-access.service';

interface RequestUser {
  userId: string;
  roles: string[];
}

@Injectable()
export class ElevesService {
  constructor(
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    private uploadService: UploadService,
    private sectionAccessService: SectionAccessService,
    private eleveAccess: EleveAccessService,
  ) {}

  private async assertScopedAccess(
    eleve: EleveScopeFields,
    user: RequestUser,
    ecoleId?: string,
  ): Promise<void> {
    return this.eleveAccess.assertScopedAccess(eleve, user, ecoleId);
  }

  /** Vrai si l'utilisateur est enseignant/ATSEM sans casquette de direction. */
  private isTeacherOnly(user: RequestUser): boolean {
    const isStaffAdmin =
      user.roles.includes(Role.DIRECTEUR) || user.roles.includes(Role.ADMIN);
    const isTeacher =
      user.roles.includes(Role.ENSEIGNANT) || user.roles.includes(Role.ATSEM);
    return isTeacher && !isStaffAdmin;
  }

  /**
   * Vrai si l'utilisateur n'a qu'un accès pédagogique de terrain
   * (ENSEIGNANT / ATSEM / SURVEILLANT) sans casquette direction ni parent.
   * Ces rôles ne doivent recevoir qu'une fiche enfant allégée : la fiche
   * complète (contacts parents, santé, vulnérabilité, personnes autorisées)
   * reste réservée à DIRECTEUR / ADMIN / PARENT (son propre enfant).
   */
  private isFieldStaffOnly(user: RequestUser): boolean {
    const isStaffAdmin =
      user.roles.includes(Role.DIRECTEUR) || user.roles.includes(Role.ADMIN);
    const isParent = user.roles.includes(Role.PARENT);
    const isFieldStaff =
      user.roles.includes(Role.ENSEIGNANT) ||
      user.roles.includes(Role.ATSEM) ||
      user.roles.includes(Role.SURVEILLANT);
    return isFieldStaff && !isStaffAdmin && !isParent;
  }

  /**
   * Fiche enfant allégée pour le personnel de terrain : identité, section,
   * photo, statut cantine. Exclut explicitement contacts parents, santé,
   * vulnérabilité/inclusion (détail) et personnes autorisées au retrait.
   *
   * Exception volontaire : `amenagementRequis`, un simple booléen dérivé,
   * reste exposé — un enseignant a besoin de savoir qu'un enfant de sa
   * classe nécessite un aménagement pédagogique, sans accéder au détail
   * (type de handicap, statut orphelin, observations libres, etc.).
   */
  private toLightFiche(eleve: Record<string, unknown>) {
    const {
      _id,
      ecoleId,
      prenom,
      nom,
      dateNaissance,
      genre,
      sectionId,
      actif,
      inscritCantine,
      nationalite,
      photoUrl,
      vulnerabilite,
    } = eleve as Record<string, unknown> & {
      photoUrl?: string | null;
      vulnerabilite?: {
        amenagementRequis?: boolean;
        situationHandicap?: boolean;
      } | null;
    };
    return {
      _id,
      ecoleId,
      prenom,
      nom,
      dateNaissance,
      genre,
      sectionId,
      actif,
      inscritCantine,
      nationalite,
      photoUrl: photoUrl ?? null,
      amenagementRequis: Boolean(
        vulnerabilite?.amenagementRequis || vulnerabilite?.situationHandicap,
      ),
    };
  }

  async findAll(user: RequestUser, ecoleId: string) {
    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      actif: true,
    };

    // PARENT ne voit que ses propres enfants
    if (user.roles.includes(Role.PARENT)) {
      filter.parentIds = new Types.ObjectId(user.userId);
    }

    // ENSEIGNANT / ATSEM : limité aux élèves de ses sections
    if (
      user.roles.includes(Role.ENSEIGNANT) ||
      user.roles.includes(Role.ATSEM)
    ) {
      const sectionIds = await this.sectionAccessService.getSectionIdsForUser(
        user.userId,
        user.roles,
        ecoleId,
      );
      if (sectionIds !== null) {
        filter.sectionId =
          sectionIds.length > 0
            ? { $in: sectionIds.map((id) => new Types.ObjectId(id)) }
            : { $in: [] }; // aucune section assignée → aucun résultat
      }
    }

    const eleves = await this.eleveModel.find(filter).lean().exec();
    const withUrls = await this.attachPhotoUrls(eleves);
    return this.isFieldStaffOnly(user)
      ? withUrls.map((e) => this.toLightFiche(e))
      : withUrls;
  }

  async findOne(id: string, user: RequestUser, ecoleId?: string) {
    const eleve = await this.eleveModel.findById(id).lean().exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');

    await this.assertScopedAccess(eleve, user, ecoleId);

    const [withUrl] = await this.attachPhotoUrls([eleve]);
    return this.isFieldStaffOnly(user) ? this.toLightFiche(withUrl) : withUrl;
  }

  async create(dto: CreateEleveDto & { ecoleId: string }) {
    if (dto.sectionId) {
      await this.sectionAccessService.assertSectionBelongsToEcole(
        dto.ecoleId,
        dto.sectionId,
      );
    }
    const eleve = new this.eleveModel({
      ...dto,
      ecoleId: new Types.ObjectId(dto.ecoleId),
      sectionId: dto.sectionId ? new Types.ObjectId(dto.sectionId) : undefined,
    });
    return eleve.save();
  }

  async update(
    id: string,
    dto: UpdateEleveDto,
    ecoleId: string,
    user: RequestUser,
  ) {
    const existing = await this.eleveModel
      .findById(id)
      .select('ecoleId sectionId parentIds')
      .lean()
      .exec();
    if (!existing) throw new NotFoundException('Élève introuvable');
    await this.assertScopedAccess(existing, user, ecoleId);

    // Un enseignant ne peut pas réaffecter un élève (école / section / parents /
    // archivage) : ces opérations relèvent de la direction.
    const patch: Record<string, unknown> = { ...dto };
    delete patch.ecoleId;
    if (this.isTeacherOnly(user)) {
      delete patch.sectionId;
      delete patch.parentIds;
      delete patch.actif;
    }
    if (patch.sectionId) {
      await this.sectionAccessService.assertSectionBelongsToEcole(
        ecoleId,
        String(patch.sectionId),
      );
    }

    const eleve = await this.eleveModel
      .findByIdAndUpdate(id, patch, { returnDocument: 'after' })
      .lean()
      .exec();
    return eleve;
  }

  /**
   * Met à jour les marqueurs d'inclusion / vulnérabilité d'un élève.
   * Seules les clés fournies sont écrites ; horodate la modification.
   */
  async updateVulnerabilite(
    id: string,
    patch: Record<string, unknown>,
    ecoleId: string,
    user: RequestUser,
  ) {
    const existing = await this.eleveModel
      .findById(id)
      .select('ecoleId sectionId parentIds')
      .lean()
      .exec();
    if (!existing) throw new NotFoundException('Élève introuvable');
    await this.assertScopedAccess(existing, user, ecoleId);

    const set: Record<string, unknown> = {
      'vulnerabilite.miseAJour': new Date(),
    };
    for (const [cle, valeur] of Object.entries(patch)) {
      if (valeur !== undefined) set[`vulnerabilite.${cle}`] = valeur;
    }

    return this.eleveModel
      .findByIdAndUpdate(id, { $set: set }, { returnDocument: 'after' })
      .select('vulnerabilite')
      .lean()
      .exec();
  }

  async setCantine(
    id: string,
    inscrit: boolean,
    ecoleId: string,
    user: RequestUser,
  ) {
    const existing = await this.eleveModel
      .findById(id)
      .select('ecoleId sectionId parentIds')
      .lean()
      .exec();
    if (!existing) throw new NotFoundException('Élève introuvable');
    await this.assertScopedAccess(existing, user, ecoleId);
    const eleve = await this.eleveModel
      .findByIdAndUpdate(
        id,
        { inscritCantine: inscrit },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
    return eleve;
  }

  async uploadPhotoEleve(
    id: string,
    file: Express.Multer.File,
    ecoleId: string,
    user: RequestUser,
  ) {
    const eleve = await this.eleveModel.findById(id).exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    await this.assertScopedAccess(eleve, user, ecoleId);

    if (
      !eleve.consentementImage?.accord ||
      eleve.consentementImage.dateRetrait
    ) {
      throw new BadRequestException(
        'Consentement image actif requis avant d’ajouter une photo.',
      );
    }

    if (eleve.photoMinioPath) {
      try {
        await this.uploadService.deletePhoto(eleve.photoMinioPath);
      } catch {
        /* continue */
      }
    }

    const ext = file.mimetype.split('/')[1] ?? 'jpg';
    const objectPath = `${eleve.ecoleId.toString()}/eleves/${id}/profil-${Date.now()}.${ext}`;
    await this.uploadService.uploadFile(objectPath, file.buffer, file.mimetype);

    eleve.photoMinioPath = objectPath;
    await eleve.save();

    const photoUrl = await this.uploadService.getSignedUrl(objectPath);
    const plain =
      typeof (eleve as any).toObject === 'function'
        ? (eleve as any).toObject()
        : eleve;
    return { ...plain, photoUrl };
  }

  async archive(id: string, ecoleId: string) {
    const existing = await this.eleveModel
      .findById(id)
      .select('ecoleId')
      .lean()
      .exec();
    if (!existing) throw new NotFoundException('Élève introuvable');
    if (existing.ecoleId.toString() !== ecoleId)
      throw new ForbiddenException('Accès refusé');
    const eleve = await this.eleveModel
      .findByIdAndUpdate(id, { actif: false }, { returnDocument: 'after' })
      .lean()
      .exec();
    return eleve;
  }

  // ── Personnes autorisées retrait ─────────────────────────────────────────

  async getPersonnesAutorisees(
    eleveId: string,
    ecoleId: string,
    user: RequestUser,
  ) {
    const eleve = await this.eleveModel.findById(eleveId).lean().exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    await this.assertScopedAccess(eleve, user, ecoleId);
    return Promise.all(
      (eleve.personnesAutorisees ?? []).map(async (p) => ({
        ...p,
        photoUrl: p.photoMinioPath
          ? await this.uploadService.getSignedUrl(p.photoMinioPath)
          : null,
      })),
    );
  }

  async addPersonneAutorisee(
    eleveId: string,
    dto: {
      prenom: string;
      nom: string;
      telephone?: string;
      lienAvecEnfant: string;
    },
    file: Express.Multer.File | undefined,
    ecoleId: string,
    user: RequestUser,
  ) {
    const eleve = await this.eleveModel.findById(eleveId).exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    await this.assertScopedAccess(eleve, user, ecoleId);

    let photoMinioPath: string | null = null;
    if (file) {
      const ext = file.mimetype.split('/')[1] ?? 'jpg';
      photoMinioPath = `${eleve.ecoleId.toString()}/personnes-autorisees/${eleveId}/${Date.now()}.${ext}`;
      await this.uploadService.uploadFile(
        photoMinioPath,
        file.buffer,
        file.mimetype,
      );
    }

    eleve.personnesAutorisees = eleve.personnesAutorisees ?? [];
    eleve.personnesAutorisees.push({
      prenom: dto.prenom,
      nom: dto.nom,
      telephone: dto.telephone ?? null,
      lienAvecEnfant: dto.lienAvecEnfant,
      photoMinioPath,
    } as never);

    await eleve.save();
    return this.getPersonnesAutorisees(eleveId, ecoleId, user);
  }

  async removePersonneAutorisee(
    eleveId: string,
    personneId: string,
    ecoleId: string,
    user: RequestUser,
  ) {
    const eleve = await this.eleveModel.findById(eleveId).exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    await this.assertScopedAccess(eleve, user, ecoleId);

    const personne = eleve.personnesAutorisees?.find(
      (p) =>
        (p as unknown as { _id: Types.ObjectId })._id.toString() === personneId,
    );

    if (personne?.photoMinioPath) {
      try {
        await this.uploadService.deletePhoto(personne.photoMinioPath);
      } catch {
        /* continue */
      }
    }

    eleve.personnesAutorisees = (eleve.personnesAutorisees ?? []).filter(
      (p) =>
        (p as unknown as { _id: Types.ObjectId })._id.toString() !== personneId,
    );
    await eleve.save();
    return { deleted: true };
  }

  async uploadPhotoPersonne(
    eleveId: string,
    personneId: string,
    file: Express.Multer.File,
    ecoleId: string,
    user: RequestUser,
  ) {
    const eleve = await this.eleveModel.findById(eleveId).exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    await this.assertScopedAccess(eleve, user, ecoleId);

    const idx = (eleve.personnesAutorisees ?? []).findIndex(
      (p) =>
        (p as unknown as { _id: Types.ObjectId })._id.toString() === personneId,
    );
    if (idx === -1)
      throw new NotFoundException('Personne autorisée introuvable');

    const personne = eleve.personnesAutorisees[idx];
    if (personne.photoMinioPath) {
      try {
        await this.uploadService.deletePhoto(personne.photoMinioPath);
      } catch {
        /* continue */
      }
    }

    const ext = file.mimetype.split('/')[1] ?? 'jpg';
    const objectPath = `${eleve.ecoleId.toString()}/personnes-autorisees/${eleveId}/${Date.now()}.${ext}`;
    await this.uploadService.uploadFile(objectPath, file.buffer, file.mimetype);

    eleve.personnesAutorisees[idx].photoMinioPath = objectPath;
    await eleve.save();

    const photoUrl = await this.uploadService.getSignedUrl(objectPath);
    const p = eleve.personnesAutorisees[idx] as unknown as Record<
      string,
      unknown
    >;
    const plain =
      typeof (p as any).toObject === 'function' ? (p as any).toObject() : p;
    return { ...plain, photoUrl };
  }

  private async attachPhotoUrls(
    eleves: Array<EleveDocument | Record<string, unknown>>,
  ) {
    return Promise.all(
      eleves.map(async (e) => {
        const eleve = e as EleveDocument;
        const photoUrl = eleve.photoMinioPath
          ? await this.uploadService.getSignedUrl(eleve.photoMinioPath)
          : null;
        return { ...eleve, photoUrl };
      }),
    );
  }
}
