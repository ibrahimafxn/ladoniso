import { FamilyPublicationsService } from '../notifications/family-publications.service';
import { NotificationBusinessEventType } from '../notifications/notification-rules.service';
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { randomUUID } from 'crypto';
import { PostDuJour, PostDuJourDocument } from './post-du-jour.schema';
import { UploadService } from '../upload/upload.service';
import { SectionAccessService } from '../sections/section-access.service';

/** Identité minimale de l'appelant pour les contrôles d'accès. */
export interface RequestUser {
  userId: string;
  roles: string[];
}

@Injectable()
export class PostsDuJourService {
  constructor(
    @InjectModel(PostDuJour.name)
    private readonly model: Model<PostDuJourDocument>,
    private readonly uploadService: UploadService,
    private readonly sectionAccess: SectionAccessService,
    private readonly publications: FamilyPublicationsService,
  ) {}

  async upsert(opts: {
    ecoleId: string;
    sectionId: string;
    date: string;
    file: Express.Multer.File;
    legende?: string;
    auteurId: string;
    user: RequestUser;
  }): Promise<Record<string, unknown> & { url: string }> {
    // ENSEIGNANT/ATSEM : ne peut publier le post du jour que sur l'une de
    // ses propres sections (sinon il pouvait écraser la photo de n'importe
    // quelle autre classe de l'école).
    await this.sectionAccess.assertSectionAllowed(
      opts.user.userId,
      opts.user.roles,
      opts.ecoleId,
      opts.sectionId,
    );

    const ext = opts.file.mimetype.split('/')[1] ?? 'jpg';
    const objectPath = `${opts.ecoleId}/posts-du-jour/${opts.sectionId}/${opts.date}-${randomUUID().slice(0, 8)}.${ext}`;

    const existing = await this.model
      .findOne({
        ecoleId: new Types.ObjectId(opts.ecoleId),
        sectionId: new Types.ObjectId(opts.sectionId),
        date: opts.date,
      })
      .lean()
      .exec();

    if (existing?.minioPath) {
      try {
        await this.uploadService.deletePhoto(existing.minioPath);
      } catch {
        /* MinIO peut être indisponible */
      }
    }

    await this.uploadService.uploadFile(
      objectPath,
      opts.file.buffer,
      opts.file.mimetype,
    );

    const doc = (await this.model
      .findOneAndUpdate(
        {
          ecoleId: new Types.ObjectId(opts.ecoleId),
          sectionId: new Types.ObjectId(opts.sectionId),
          date: opts.date,
        },
        {
          $set: {
            ecoleId: new Types.ObjectId(opts.ecoleId),
            sectionId: new Types.ObjectId(opts.sectionId),
            date: opts.date,
            minioPath: objectPath,
            legende: opts.legende ?? null,
            auteurId: opts.auteurId,
          },
        },
        { upsert: true, returnDocument: 'after' },
      )
      .lean()
      .exec()) as unknown as Record<string, unknown>;

    if (!existing) {
      await this.publications.notify(opts.ecoleId, String(doc._id), {
        type: NotificationBusinessEventType.JOURNAL_VIE_PUBLIE,
        sectionId: opts.sectionId,
      });
    }
    const url = await this.uploadService.getSignedUrl(objectPath);
    return { ...doc, url };
  }

  async getBySection(
    ecoleId: string,
    sectionId: string,
    user: RequestUser,
    limit = 30,
  ): Promise<Array<Record<string, unknown> & { url: string }>> {
    // ENSEIGNANT/ATSEM : ne peut consulter que le post du jour de ses
    // propres sections.
    await this.sectionAccess.assertSectionAllowed(
      user.userId,
      user.roles,
      ecoleId,
      sectionId,
    );

    const posts = (await this.model
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        sectionId: new Types.ObjectId(sectionId),
      })
      .sort({ date: -1 })
      .limit(limit)
      .lean()
      .exec()) as unknown as Array<
      Record<string, unknown> & { minioPath: string }
    >;

    return Promise.all(
      posts.map(async (p) => ({
        ...p,
        url: await this.uploadService.getSignedUrl(p.minioPath),
      })),
    );
  }

  async getByEcoleDate(
    ecoleId: string,
    date: string,
    user: RequestUser,
  ): Promise<Array<Record<string, unknown> & { url: string }>> {
    // ENSEIGNANT/ATSEM : la vue "toute l'école pour une date" ne doit
    // remonter que ses propres sections, pas celles de ses collègues.
    const allowedSectionIds = await this.sectionAccess.getSectionIdsForUser(
      user.userId,
      user.roles,
      ecoleId,
    );

    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      date,
    };
    if (allowedSectionIds !== null) {
      filter.sectionId = {
        $in: allowedSectionIds.map((id) => new Types.ObjectId(id)),
      };
    }

    const posts = (await this.model
      .find(filter)
      .lean()
      .exec()) as unknown as Array<
      Record<string, unknown> & { minioPath: string }
    >;

    return Promise.all(
      posts.map(async (p) => ({
        ...p,
        url: await this.uploadService.getSignedUrl(p.minioPath),
      })),
    );
  }

  async remove(
    id: string,
    ecoleId: string,
    user: RequestUser,
  ): Promise<{ deleted: boolean }> {
    const post = await this.model.findById(id).lean().exec();
    if (!post) throw new NotFoundException('Post introuvable');
    if (post.ecoleId.toString() !== ecoleId)
      throw new ForbiddenException('Accès refusé');

    // ENSEIGNANT : ne peut supprimer que le post du jour de ses propres
    // sections.
    await this.sectionAccess.assertSectionAllowed(
      user.userId,
      user.roles,
      ecoleId,
      post.sectionId.toString(),
    );

    try {
      await this.uploadService.deletePhoto(post.minioPath);
    } catch {
      /* continue */
    }
    await this.model.deleteOne({ _id: new Types.ObjectId(id) });
    return { deleted: true };
  }
}
