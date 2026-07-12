import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { JwtService } from '@nestjs/jwt';
import { GaleriePhoto, GaleriePhotoDocument } from './galerie-photo.schema';
import { UploadService } from '../upload/upload.service';
import { SectionAccessService } from '../sections/section-access.service';

const PARTAGE_TTL_SECONDS = 7 * 24 * 3600; // 7 jours

@Injectable()
export class GalerieService {
  constructor(
    @InjectModel(GaleriePhoto.name) private model: Model<GaleriePhotoDocument>,
    private readonly uploadService: UploadService,
    private readonly jwtService: JwtService,
    private readonly sectionAccess: SectionAccessService,
  ) {}

  async findByEcole(
    ecoleId: string,
    sectionId?: string,
    album?: string,
    eleveId?: string,
    userId?: string,
    roles?: string[],
  ) {
    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
    };
    if (album) filter.album = album;
    if (eleveId) filter.eleveId = new Types.ObjectId(eleveId);

    if (userId && roles) {
      const sectionIds = await this.sectionAccess.getSectionIdsForUser(
        userId,
        roles,
        ecoleId,
      );
      if (sectionIds !== null) {
        // Enseignant/ATSEM : photos sans section (événements école) + photos de ses sections
        if (sectionIds.length === 0) {
          // Aucune section assignée → uniquement photos générales (sectionId = null)
          filter.sectionId = null;
        } else {
          const allowedIds = sectionIds.map((id) => new Types.ObjectId(id));
          filter.$or = [
            { sectionId: null },
            { sectionId: { $in: allowedIds } },
          ];
          // Si le front a demandé un sectionId spécifique, on vérifie qu'il est bien autorisé
          if (sectionId) {
            const isAllowed = sectionIds.includes(sectionId);
            filter.$or = isAllowed
              ? [{ sectionId: new Types.ObjectId(sectionId) }]
              : [{ sectionId: null }]; // section non autorisée → photos générales seulement
          }
        }
      } else if (sectionId) {
        // Admin/directeur avec filtre explicite
        filter.sectionId = new Types.ObjectId(sectionId);
      }
    } else if (sectionId) {
      filter.sectionId = new Types.ObjectId(sectionId);
    }

    const photos = await this.model
      .find(filter)
      .sort({ createdAt: -1 })
      .lean()
      .exec();
    return Promise.all(
      photos.map(async (p) => ({
        ...p,
        url: await this.uploadService.getSignedUrl(p.minioPath),
      })),
    );
  }

  async addPhoto(
    ecoleId: string,
    album: string,
    file: Express.Multer.File,
    user: { userId: string; roles: string[] },
    sectionId?: string,
    legende?: string,
    eleveId?: string,
  ) {
    // ENSEIGNANT/ATSEM : ne peut publier dans une section que si c'est l'une des leurs.
    if (sectionId) {
      await this.sectionAccess.assertSectionAllowed(
        user.userId,
        user.roles,
        ecoleId,
        sectionId,
      );
    }

    const ext = file.mimetype.split('/')[1] ?? 'jpg';
    const objectPath = `${ecoleId}/galerie/${album}/${uuidv4()}.${ext}`;
    await this.uploadService.uploadFile(objectPath, file.buffer, file.mimetype);

    const photo = await this.model.create({
      ecoleId: new Types.ObjectId(ecoleId),
      sectionId: sectionId ? new Types.ObjectId(sectionId) : null,
      eleveId: eleveId ? new Types.ObjectId(eleveId) : null,
      album,
      minioPath: objectPath,
      legende: legende ?? null,
      uploadedBy: user.userId,
    });

    const url = await this.uploadService.getSignedUrl(objectPath);
    return { ...photo.toObject(), url };
  }

  // ── Partage sécurisé ──────────────────────────────────────────────────────

  generatePartageToken(
    ecoleId: string,
    album: string,
  ): { token: string; expiresAt: string } {
    const payload = { sub: ecoleId, album, type: 'galerie-partage' };
    const token = this.jwtService.sign(payload, {
      expiresIn: PARTAGE_TTL_SECONDS,
    });
    const expiresAt = new Date(
      Date.now() + PARTAGE_TTL_SECONDS * 1000,
    ).toISOString();
    return { token, expiresAt };
  }

  async getAlbumByToken(token: string) {
    let payload: { sub: string; album: string; type: string };
    try {
      payload = this.jwtService.verify<{
        sub: string;
        album: string;
        type: string;
      }>(token);
    } catch {
      throw new UnauthorizedException('Lien de partage invalide ou expiré');
    }
    if (payload.type !== 'galerie-partage') {
      throw new UnauthorizedException('Token invalide');
    }
    return this.findByEcole(payload.sub, undefined, payload.album);
  }

  async remove(
    id: string,
    ecoleId: string,
    user: { userId: string; roles: string[] },
  ) {
    const photo = await this.model.findById(id).lean().exec();
    if (!photo) throw new NotFoundException('Photo introuvable');
    if (photo.ecoleId.toString() !== ecoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }

    // ENSEIGNANT/ATSEM : ne peut supprimer qu'une photo de ses sections
    // ou une photo qu'il a lui-même téléversée.
    const sectionIds = await this.sectionAccess.getSectionIdsForUser(
      user.userId,
      user.roles,
      ecoleId,
    );
    if (sectionIds !== null) {
      const sid = photo.sectionId?.toString();
      const ownUpload = photo.uploadedBy === user.userId;
      if (!ownUpload && (!sid || !sectionIds.includes(sid))) {
        throw new ForbiddenException(
          'Accès refusé : photo hors de votre périmètre',
        );
      }
    }

    try {
      await this.uploadService.deletePhoto(photo.minioPath);
    } catch {
      /* MinIO peut être indisponible */
    }
    await this.model.deleteOne({ _id: new Types.ObjectId(id) });
    return { deleted: true };
  }

  async removeAlbum(
    album: string,
    ecoleId: string,
    user: { userId: string; roles: string[] },
  ) {
    if (!this.canDeleteAlbum(user.roles)) {
      throw new ForbiddenException(
        'Accès refusé : suppression album réservée aux éditeurs',
      );
    }

    const filter = {
      ecoleId: new Types.ObjectId(ecoleId),
      album,
    };
    const photos = await this.model.find(filter).lean().exec();
    if (photos.length === 0) throw new NotFoundException('Album introuvable');

    const sectionIds = await this.sectionAccess.getSectionIdsForUser(
      user.userId,
      user.roles,
      ecoleId,
    );
    if (sectionIds !== null) {
      const forbidden = photos.some((photo) => {
        const sid = photo.sectionId?.toString();
        const ownUpload = photo.uploadedBy === user.userId;
        return !ownUpload && (!sid || !sectionIds.includes(sid));
      });
      if (forbidden) {
        throw new ForbiddenException(
          'Accès refusé : album hors de votre périmètre',
        );
      }
    }

    await Promise.all(
      photos.map(async (photo) => {
        try {
          await this.uploadService.deletePhoto(photo.minioPath);
        } catch {
          /* MinIO peut être indisponible */
        }
      }),
    );
    await this.model.deleteMany(filter);
    return { deleted: true, count: photos.length };
  }

  private canDeleteAlbum(roles: string[] = []): boolean {
    return (
      roles.includes('DIRECTEUR') ||
      roles.includes('ADMIN') ||
      roles.includes('ENSEIGNANT')
    );
  }
}
