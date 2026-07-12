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

@Injectable()
export class PostsDuJourService {
  constructor(
    @InjectModel(PostDuJour.name)
    private readonly model: Model<PostDuJourDocument>,
    private readonly uploadService: UploadService,
  ) {}

  async upsert(opts: {
    ecoleId: string;
    sectionId: string;
    date: string;
    file: Express.Multer.File;
    legende?: string;
    auteurId: string;
  }): Promise<Record<string, unknown> & { url: string }> {
    const ext = opts.file.mimetype.split('/')[1] ?? 'jpg';
    const objectPath = `${opts.ecoleId}/posts-du-jour/${opts.sectionId}/${opts.date}-${randomUUID().slice(0, 8)}.${ext}`;

    const existing = await this.model
      .findOne({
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
        { sectionId: new Types.ObjectId(opts.sectionId), date: opts.date },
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

    const url = await this.uploadService.getSignedUrl(objectPath);
    return { ...doc, url };
  }

  async getBySection(
    ecoleId: string,
    sectionId: string,
    limit = 30,
  ): Promise<Array<Record<string, unknown> & { url: string }>> {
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
  ): Promise<Array<Record<string, unknown> & { url: string }>> {
    const posts = (await this.model
      .find({ ecoleId: new Types.ObjectId(ecoleId), date })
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

  async remove(id: string, ecoleId: string): Promise<{ deleted: boolean }> {
    const post = await this.model.findById(id).lean().exec();
    if (!post) throw new NotFoundException('Post introuvable');
    if (post.ecoleId.toString() !== ecoleId)
      throw new ForbiddenException('Accès refusé');
    try {
      await this.uploadService.deletePhoto(post.minioPath);
    } catch {
      /* continue */
    }
    await this.model.deleteOne({ _id: new Types.ObjectId(id) });
    return { deleted: true };
  }
}
