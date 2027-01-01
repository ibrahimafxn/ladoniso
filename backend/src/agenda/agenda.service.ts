import { linkedParents, parentLinkFilter } from '../eleves/student-scope';
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { assertOwnedByEcole } from '../common/tenant-scope';
import { Destinataires, Evenement, EvenementDocument } from './evenement.schema';
import { CreateEvenementDto } from './dto/create-evenement.dto';
import { SectionAccessService } from '../sections/section-access.service';
import { Role } from '../common/enums/roles.enum';
import { UploadService } from '../upload/upload.service';
import {
  assertSchoolAssetPath,
  isSchoolAssetPath,
} from '../upload/school-asset-path';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import {
  NotificationBusinessEventType,
  NotificationRulesService,
} from '../notifications/notification-rules.service';

interface RequestUser {
  userId: string;
  roles: string[];
}

const STAFF_ROLES: string[] = [
  Role.ENSEIGNANT,
  Role.ATSEM,
  Role.DIRECTEUR,
  Role.ADMIN,
];

@Injectable()
export class AgendaService {
  private readonly logger = new Logger(AgendaService.name);

  constructor(
    @InjectModel(Evenement.name)
    private evenementModel: Model<EvenementDocument>,
    @InjectModel(Eleve.name)
    private eleveModel: Model<EleveDocument>,
    private readonly sectionAccess: SectionAccessService,
    private readonly uploadService: UploadService,
    private readonly notificationRules: NotificationRulesService,
  ) {}

  async findByEcole(
    ecoleId: string,
    dateDebut: string | undefined,
    dateFin: string | undefined,
    user: RequestUser,
  ) {
    const isStaff = user.roles.some((r) => STAFF_ROLES.includes(r));

    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
    };
    if (user.roles.includes(Role.PARENT)) {
      filter.visibleParents = true;
      filter.$or = await this.parentAgendaScope(user.userId, ecoleId);
    } else if (!isStaff) {
      filter.visibleParents = true;
    }

    // ENSEIGNANT/ATSEM : événements de l'école entière (sectionId null) +
    // événements rattachés à l'une de leurs sections.
    const sectionIds = await this.sectionAccess.getSectionIdsForUser(
      user.userId,
      user.roles,
      ecoleId,
    );
    if (sectionIds !== null) {
      const allowed = sectionIds.map((id) => new Types.ObjectId(id));
      filter.$or = [{ sectionId: null }, { sectionId: { $in: allowed } }];
    }

    if (dateDebut || dateFin) {
      const dateFilter: Record<string, Date> = {};
      if (dateDebut) dateFilter.$gte = new Date(dateDebut);
      if (dateFin) dateFilter.$lte = new Date(dateFin);
      filter.dateDebut = dateFilter;
    }

    const docs = await this.evenementModel
      .find(filter)
      .sort({ dateDebut: 1 })
      .lean()
      .exec();
    return this.toDtos(docs);
  }

  async findById(id: string, ecoleId: string, user: RequestUser) {
    const ev = await this.evenementModel.findById(id).lean().exec();
    if (!ev) throw new NotFoundException('Événement introuvable');
    if (ev.ecoleId.toString() !== ecoleId)
      throw new ForbiddenException('Accès refusé');

    if (user.roles.includes(Role.PARENT)) {
      if (!ev.visibleParents) throw new ForbiddenException('Accès refusé');
      const sectionIds = await this.parentSectionIds(user.userId, ecoleId);
      if (
        sectionIds === null ||
        (ev.sectionId && !sectionIds.includes(ev.sectionId.toString()))
      ) {
        throw new ForbiddenException('Accès refusé');
      }
    }

    // ENSEIGNANT/ATSEM : un événement rattaché à une section doit être l'une des leurs.
    const sectionIds = await this.sectionAccess.getSectionIdsForUser(
      user.userId,
      user.roles,
      ecoleId,
    );
    if (sectionIds !== null && ev.sectionId) {
      if (!sectionIds.includes(ev.sectionId.toString())) {
        throw new ForbiddenException(
          'Accès refusé : événement hors de votre périmètre de section',
        );
      }
    }
    return this.toDto(ev);
  }

  async create(
    dto: CreateEvenementDto & { ecoleId: string },
    user: RequestUser,
  ) {
    assertSchoolAssetPath(dto.coverMinioPath, dto.ecoleId, 'agenda');
    this.assertPlageValide(dto.dateDebut, dto.dateFin);

    if (dto.destinataires === Destinataires.SECTION && !dto.sectionId) {
      throw new BadRequestException('Choisissez une classe pour cet événement.');
    }

    // ENSEIGNANT/ATSEM : ne peut créer un événement de section que pour ses sections.
    if (dto.sectionId) {
      await this.sectionAccess.assertSectionAllowed(
        user.userId,
        user.roles,
        dto.ecoleId,
        dto.sectionId,
      );
    }
    const doc = await this.evenementModel.create({
      ecoleId: new Types.ObjectId(dto.ecoleId),
      titre: dto.titre,
      description: dto.description ?? null,
      dateDebut: new Date(dto.dateDebut),
      dateFin: new Date(dto.dateFin),
      type: dto.type,
      destinataires: dto.sectionId ? Destinataires.SECTION : dto.destinataires ?? Destinataires.ECOLE,
      sectionId: dto.sectionId ? new Types.ObjectId(dto.sectionId) : null,
      coverMinioPath: dto.coverMinioPath ?? null,
      creePar: new Types.ObjectId(user.userId),
      visibleParents: dto.visibleParents ?? true,
    });
    await this.notifyParentsIfNeeded(doc);
    return this.toDto(
      'toObject' in doc && typeof doc.toObject === 'function'
        ? doc.toObject()
        : doc,
    );
  }

  async uploadCover(
    ecoleId: string,
    user: RequestUser,
    file: Express.Multer.File,
  ) {
    const ext = file.mimetype.split('/')[1] ?? 'jpg';
    const objectPath = `agenda/${ecoleId}/${user.userId}/${Date.now()}-cover.${ext}`;
    const coverMinioPath = await this.uploadService.uploadFile(
      objectPath,
      file.buffer,
      file.mimetype,
    );
    const coverUrl = await this.uploadService
      .getSignedUrl(coverMinioPath)
      .catch(() => null);
    return { coverMinioPath, coverUrl };
  }

  async update(
    id: string,
    dto: Partial<CreateEvenementDto>,
    userId: string,
    isDirecteur: boolean,
    ecoleId: string,
  ) {
    // La route est clé par `:id` : le TenantGuard n'y voit aucune école. Le
    // seul contrôle existant était « créateur OU directeur » — or un DIRECTEUR
    // passait `isDirecteur=true` pour l'agenda de N'IMPORTE QUEL établissement.
    await assertOwnedByEcole(this.evenementModel, id, ecoleId, 'Événement');

    assertSchoolAssetPath(dto.coverMinioPath, ecoleId, 'agenda');

    const ev = await this.evenementModel.findById(id).lean().exec();
    if (!ev) throw new NotFoundException('Événement introuvable');
    if (!isDirecteur && !ev.creePar.equals(new Types.ObjectId(userId))) {
      throw new ForbiddenException(
        'Seul le créateur ou le directeur peut modifier cet événement',
      );
    }

    this.assertPlageValide(
      dto.dateDebut ?? ev.dateDebut.toISOString(),
      dto.dateFin ?? ev.dateFin.toISOString(),
    );

    const update: Record<string, unknown> = {};
    if (dto.titre !== undefined) update.titre = dto.titre;
    if (dto.description !== undefined) update.description = dto.description;
    if (dto.dateDebut !== undefined) update.dateDebut = new Date(dto.dateDebut);
    if (dto.dateFin !== undefined) update.dateFin = new Date(dto.dateFin);
    if (dto.type !== undefined) update.type = dto.type;
    if (dto.visibleParents !== undefined)
      update.visibleParents = dto.visibleParents;
    if (dto.coverMinioPath !== undefined)
      update.coverMinioPath = dto.coverMinioPath;

    const updated = await this.evenementModel
      .findByIdAndUpdate(id, update, { returnDocument: 'after' })
      .lean()
      .exec();
    return updated ? this.toDto(updated) : updated;
  }

  private assertPlageValide(dateDebut: string, dateFin: string): void {
    if (new Date(dateFin).getTime() < new Date(dateDebut).getTime()) {
      throw new BadRequestException(
        'La date de fin doit être postérieure ou égale à la date de début',
      );
    }
  }

  async remove(
    id: string,
    userId: string,
    isDirecteur: boolean,
    ecoleId: string,
  ) {
    await assertOwnedByEcole(this.evenementModel, id, ecoleId, 'Événement');

    const ev = await this.evenementModel.findById(id).lean().exec();
    if (!ev) throw new NotFoundException('Événement introuvable');
    if (!isDirecteur && !ev.creePar.equals(new Types.ObjectId(userId))) {
      throw new ForbiddenException(
        'Seul le créateur ou le directeur peut supprimer cet événement',
      );
    }
    await this.evenementModel.findByIdAndDelete(id).exec();
    return { message: 'Événement supprimé' };
  }

  private async toDtos(docs: unknown[]) {
    return Promise.all(docs.map((doc) => this.toDto(doc)));
  }

  private async parentAgendaScope(userId: string, ecoleId: string) {
    const sectionIds = await this.parentSectionIds(userId, ecoleId);
    if (sectionIds === null) {
      return [{ _id: new Types.ObjectId('000000000000000000000000') }];
    }

    const sectionObjectIds = sectionIds.map((id) => new Types.ObjectId(id));
    return sectionObjectIds.length > 0
      ? [{ sectionId: null }, { sectionId: { $in: sectionObjectIds } }]
      : [{ sectionId: null }];
  }

  private async parentSectionIds(
    userId: string,
    ecoleId: string,
  ): Promise<string[] | null> {
    const parentObjectId = new Types.ObjectId(userId);
    const eleves = await this.eleveModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        ...parentLinkFilter(parentObjectId),
        actif: true,
      })
      .select('sectionId')
      .lean()
      .exec();

    if (eleves.length === 0) return null;

    return [
      ...new Set(
        eleves
          .map((eleve) => eleve.sectionId?.toString())
          .filter((id): id is string => Boolean(id)),
      ),
    ];
  }

  private async notifyParentsIfNeeded(doc: EvenementDocument) {
    if (!doc.visibleParents) return;

    const eventId = doc._id?.toString();
    const ecoleId = doc.ecoleId.toString();
    if (!eventId) return;

    const parentIds = await this.resolveConcernedParentIds(doc);
    if (parentIds.length === 0) return;

    try {
      await this.notificationRules.dispatch({
        ecoleId,
        eventId: `agenda:${eventId}`,
        type: NotificationBusinessEventType.EVENEMENT_AJOUTE,
        recipients: { parents: parentIds },
        ressourceId: eventId,
        occurredAt: doc.dateDebut,
        message: `Nouvel événement : ${doc.titre}`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Notification agenda non envoyée pour ${eventId}: ${message}`,
      );
    }
  }

  private async resolveConcernedParentIds(doc: EvenementDocument) {
    const filter: Record<string, unknown> = {
      ecoleId: doc.ecoleId,
      actif: true,
      parentIds: { $exists: true, $ne: [] },
    };

    if (doc.sectionId) {
      filter.sectionId = doc.sectionId;
    }

    const eleves = await this.eleveModel
      .find(filter)
      .select('parentIds parentIdsRevoques')
      .lean()
      .exec();

    return [
      ...new Set(
        eleves.flatMap((eleve) =>
          linkedParents(eleve).map((parentId) => parentId.toString()),
        ),
      ),
    ];
  }

  private async toDto(doc: unknown) {
    const ev = doc as Record<string, unknown> & {
      coverMinioPath?: string | null;
    };
    const coverUrl =
      ev.coverMinioPath &&
      isSchoolAssetPath(ev.coverMinioPath, String(ev.ecoleId), 'agenda')
        ? await this.uploadService
            .getSignedUrl(ev.coverMinioPath)
            .catch(() => null)
        : null;
    return { ...ev, coverUrl };
  }
}
