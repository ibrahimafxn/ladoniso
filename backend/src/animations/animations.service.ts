import {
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

@Injectable()
export class AnimationsService {
  constructor(
    @InjectModel(Animation.name) private model: Model<AnimationDocument>,
    private readonly uploadService: UploadService,
  ) {}

  async findByEcole(ecoleId: string, sectionId?: string, eleveId?: string) {
    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
    };
    if (sectionId) filter.sectionId = new Types.ObjectId(sectionId);
    if (eleveId) filter.eleveId = new Types.ObjectId(eleveId);
    const docs = await this.model
      .find(filter)
      .sort({ createdAt: -1 })
      .lean()
      .exec();
    return Promise.all(docs.map((d) => this.toDto(d)));
  }

  async findById(id: string, ecoleId: string) {
    // Une animation porte des médias d'enfants. La route étant indexée par
    // `:id`, le TenantGuard n'avait aucun `ecoleId` à comparer : n'importe quel
    // parent pouvait lire l'animation d'une autre école.
    await assertOwnedByEcole(this.model, id, ecoleId, 'Animation');

    const doc = await this.model.findById(id).lean().exec();
    if (!doc) throw new NotFoundException('Animation introuvable');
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
      sectionId: sectionId ? new Types.ObjectId(sectionId) : null,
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
