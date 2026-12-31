import { parentLinkFilter } from '../eleves/student-scope';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import {
  Animation,
  AnimationDocument,
  AnimationMedia,
} from './animation.schema';
import { UploadService } from '../upload/upload.service';
import { assertOwnedByEcole } from '../common/tenant-scope';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { SectionAccessService } from '../sections/section-access.service';
import { Role } from '../common/enums/roles.enum';

interface RequestUser {
  userId: string;
  roles: string[];
}

@Injectable()
export class AnimationsService {
  constructor(
    @InjectModel(Animation.name) private model: Model<AnimationDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    private readonly uploadService: UploadService,
    private readonly sectionAccess: SectionAccessService,
  ) {}

  async findByEcole(
    ecoleId: string,
    sectionId?: string,
    eleveId?: string,
    user?: RequestUser,
  ) {
    const filter = await this.buildReadFilter(
      ecoleId,
      sectionId,
      eleveId,
      user,
    );
    const docs = await this.model
      .find(filter)
      .sort({ createdAt: -1 })
      .lean()
      .exec();
    return Promise.all(docs.map((d) => this.toDto(d)));
  }

  async findById(id: string, ecoleId: string, user?: RequestUser) {
    // Une animation porte des médias d'enfants. La route étant indexée par
    // `:id`, le TenantGuard n'avait aucun `ecoleId` à comparer : n'importe quel
    // parent pouvait lire l'animation d'une autre école.
    await assertOwnedByEcole(this.model, id, ecoleId, 'Animation');

    const doc = await this.model.findById(id).lean().exec();
    if (!doc) throw new NotFoundException('Animation introuvable');
    if (user) await this.assertAnimationAccessible(doc, ecoleId, user);
    return this.toDto(doc);
  }

  async create(
    ecoleId: string,
    titre: string,
    createdBy: string,
    files: Express.Multer.File[],
    description?: string,
    sectionId?: string,
    eleveId?: string,
  ) {
    const resolvedSectionId = await this.resolveCreateSectionId(
      ecoleId,
      sectionId,
      eleveId,
    );

    const medias: AnimationMedia[] = [];
    for (const file of files) {
      const ext = file.mimetype.split('/')[1] ?? 'bin';
      const type = file.mimetype.startsWith('video/') ? 'video' : 'photo';
      const objectPath = `${ecoleId}/animations/${uuidv4()}.${ext}`;
      await this.uploadService.uploadFile(
        objectPath,
        file.buffer,
        file.mimetype,
      );
      medias.push({ minioPath: objectPath, type, legende: null });
    }

    const doc = await this.model.create({
      ecoleId: new Types.ObjectId(ecoleId),
      titre,
      description: description ?? null,
      sectionId: resolvedSectionId
        ? new Types.ObjectId(resolvedSectionId)
        : null,
      eleveId: eleveId ? new Types.ObjectId(eleveId) : null,
      medias,
      createdBy,
    });

    return this.toDto(doc.toObject());
  }

  async remove(id: string, ecoleId: string) {
    const doc = await this.model.findById(id).lean().exec();
    if (!doc) throw new NotFoundException('Animation introuvable');
    if (doc.ecoleId.toString() !== ecoleId)
      throw new ForbiddenException('Accès refusé');
    await Promise.allSettled(
      doc.medias.map((m) => this.uploadService.deletePhoto(m.minioPath)),
    );
    await this.model.deleteOne({ _id: new Types.ObjectId(id) });
    return { deleted: true };
  }

  private hasSchoolWideRole(user: RequestUser): boolean {
    return (
      user.roles.includes(Role.DIRECTEUR) || user.roles.includes(Role.ADMIN)
    );
  }

  private async parentScope(
    userId: string,
    ecoleId: string,
  ): Promise<{
    eleveIds: string[];
    sectionIds: string[];
  }> {
    const eleves = await this.eleveModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        actif: true,
        ...parentLinkFilter(new Types.ObjectId(userId)),
      })
      .select('_id sectionId')
      .lean()
      .exec();
    return {
      eleveIds: eleves.map((eleve) => eleve._id.toString()),
      sectionIds: [
        ...new Set(
          eleves
            .map((eleve) => eleve.sectionId?.toString())
            .filter((id): id is string => !!id),
        ),
      ],
    };
  }

  private async assertEleveInEcole(
    ecoleId: string,
    eleveId: string,
  ): Promise<{ sectionId?: Types.ObjectId | null }> {
    if (!Types.ObjectId.isValid(eleveId)) {
      throw new BadRequestException('Élève invalide');
    }
    const eleve = await this.eleveModel
      .findOne({
        _id: new Types.ObjectId(eleveId),
        ecoleId: new Types.ObjectId(ecoleId),
        actif: true,
      })
      .select('sectionId')
      .lean()
      .exec();
    if (!eleve)
      throw new BadRequestException('Élève introuvable dans cette école');
    return eleve;
  }

  private async buildReadFilter(
    ecoleId: string,
    sectionId?: string,
    eleveId?: string,
    user?: RequestUser,
  ): Promise<Record<string, unknown>> {
    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
    };

    if (eleveId) {
      const eleve = await this.assertEleveInEcole(ecoleId, eleveId);
      if (sectionId && eleve.sectionId?.toString() !== sectionId) {
        throw new BadRequestException(
          "La section fournie ne correspond pas à la section de l'élève",
        );
      }
      filter.eleveId = new Types.ObjectId(eleveId);
    }

    if (user?.roles.includes(Role.PARENT) && !this.hasSchoolWideRole(user)) {
      const scope = await this.parentScope(user.userId, ecoleId);
      if (scope.eleveIds.length === 0) return { _id: { $in: [] } };

      if (eleveId && !scope.eleveIds.includes(eleveId)) {
        throw new ForbiddenException(
          'Accès refusé : élève hors de votre périmètre familial',
        );
      }
      if (sectionId && !scope.sectionIds.includes(sectionId)) {
        throw new ForbiddenException(
          'Accès refusé : section hors de votre périmètre familial',
        );
      }
      if (!eleveId) {
        filter.$or = [
          {
            eleveId: {
              $in: scope.eleveIds.map((id) => new Types.ObjectId(id)),
            },
          },
          {
            eleveId: null,
            sectionId: {
              $in: scope.sectionIds.map((id) => new Types.ObjectId(id)),
            },
          },
          { eleveId: null, sectionId: null },
        ];
      }
    }

    const sectionIds = user
      ? await this.sectionAccess.getSectionIdsForUser(
          user.userId,
          user.roles,
          ecoleId,
        )
      : null;
    if (sectionIds !== null) {
      if (sectionId) {
        await this.sectionAccess.assertSectionAllowed(
          user!.userId,
          user!.roles,
          ecoleId,
          sectionId,
        );
        filter.sectionId = new Types.ObjectId(sectionId);
      } else if (eleveId) {
        const eleve = await this.assertEleveInEcole(ecoleId, eleveId);
        const eleveSectionId = eleve.sectionId?.toString();
        if (!eleveSectionId || !sectionIds.includes(eleveSectionId)) {
          throw new ForbiddenException(
            'Accès refusé : élève hors de votre périmètre de section',
          );
        }
      } else {
        filter.$or =
          sectionIds.length === 0
            ? [{ sectionId: null }]
            : [
                { sectionId: null },
                {
                  sectionId: {
                    $in: sectionIds.map((id) => new Types.ObjectId(id)),
                  },
                },
              ];
      }
    } else if (sectionId) {
      await this.sectionAccess.assertSectionBelongsToEcole(ecoleId, sectionId);
      filter.sectionId = new Types.ObjectId(sectionId);
    }

    return filter;
  }

  private async assertAnimationAccessible(
    animation: {
      sectionId?: Types.ObjectId | null;
      eleveId?: Types.ObjectId | null;
    },
    ecoleId: string,
    user: RequestUser,
  ): Promise<void> {
    if (user.roles.includes(Role.PARENT) && !this.hasSchoolWideRole(user)) {
      const scope = await this.parentScope(user.userId, ecoleId);
      if (scope.eleveIds.length === 0) {
        throw new ForbiddenException(
          'Accès refusé : aucun enfant rattaché à ce compte',
        );
      }
      const eleveId = animation.eleveId?.toString();
      const sectionId = animation.sectionId?.toString();
      const isGeneral = !eleveId && !sectionId;
      const isOwnedEleve = !!eleveId && scope.eleveIds.includes(eleveId);
      const isChildSection =
        !eleveId && !!sectionId && scope.sectionIds.includes(sectionId);
      if (!isGeneral && !isOwnedEleve && !isChildSection) {
        throw new ForbiddenException(
          'Accès refusé : animation hors de votre périmètre familial',
        );
      }
    }

    const sectionIds = await this.sectionAccess.getSectionIdsForUser(
      user.userId,
      user.roles,
      ecoleId,
    );
    if (sectionIds !== null) {
      let sectionId = animation.sectionId?.toString();
      if (!sectionId && animation.eleveId) {
        const eleve = await this.assertEleveInEcole(
          ecoleId,
          animation.eleveId.toString(),
        );
        sectionId = eleve.sectionId?.toString();
      }
      if (sectionId && !sectionIds.includes(sectionId)) {
        throw new ForbiddenException(
          'Accès refusé : animation hors de votre périmètre de section',
        );
      }
      if (!sectionId && animation.eleveId) {
        throw new ForbiddenException(
          'Accès refusé : animation hors de votre périmètre de section',
        );
      }
    }
  }

  private async resolveCreateSectionId(
    ecoleId: string,
    sectionId?: string,
    eleveId?: string,
  ): Promise<string | undefined> {
    let resolvedSectionId = sectionId;
    if (eleveId) {
      const eleve = await this.assertEleveInEcole(ecoleId, eleveId);
      const eleveSectionId = eleve.sectionId?.toString();
      if (sectionId && eleveSectionId && sectionId !== eleveSectionId) {
        throw new BadRequestException(
          "La section fournie ne correspond pas à la section de l'élève",
        );
      }
      resolvedSectionId = resolvedSectionId ?? eleveSectionId;
    }
    if (resolvedSectionId) {
      await this.sectionAccess.assertSectionBelongsToEcole(
        ecoleId,
        resolvedSectionId,
      );
    }
    return resolvedSectionId;
  }

  /** Appelé par PurgeService — TTL 365 jours : supprime MinIO + document */
  async purgeExpired(): Promise<number> {
    const cutoff = new Date();
    cutoff.setFullYear(cutoff.getFullYear() - 1);
    const expired = await this.model
      .find({ createdAt: { $lt: cutoff } })
      .lean()
      .exec();
    let count = 0;
    for (const doc of expired) {
      await Promise.allSettled(
        doc.medias.map((m) => this.uploadService.deletePhoto(m.minioPath)),
      );
      await this.model.deleteOne({ _id: doc._id });
      count++;
    }
    return count;
  }

  private async toDto(doc: any) {
    const mediasWithUrls = await Promise.all(
      (doc.medias ?? []).map(async (m: AnimationMedia) => ({
        ...m,
        url: await this.uploadService.getSignedUrl(m.minioPath),
      })),
    );
    return { ...doc, medias: mediasWithUrls };
  }
}
