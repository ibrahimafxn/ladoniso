import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { randomUUID } from 'crypto';
import { JwtService } from '@nestjs/jwt';
import { GaleriePhoto, GaleriePhotoDocument } from './galerie-photo.schema';
import { UploadService } from '../upload/upload.service';
import { SectionAccessService } from '../sections/section-access.service';
import { TokenBlocklistService } from '../auth/token-blocklist.service';

const PARTAGE_TTL_SECONDS = 7 * 24 * 3600; // 7 jours

/**
 * Type du jeton de partage. Volontairement DISTINCT d'un jeton d'accès : la
 * JwtStrategy n'accepte que `token_use: 'access'`, jamais celui-ci.
 */
const PARTAGE_TOKEN_TYPE = 'galerie-partage';

@Injectable()
export class GalerieService {
  constructor(
    @InjectModel(GaleriePhoto.name) private model: Model<GaleriePhotoDocument>,
    private readonly uploadService: UploadService,
    private readonly jwtService: JwtService,
    private readonly sectionAccess: SectionAccessService,
    private readonly blocklist: TokenBlocklistService,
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

  /**
   * Lien de partage d'album — URL-capacité : QUI DÉTIENT LE LIEN VOIT L'ALBUM.
   *
   * Le jeton est signé avec le secret d'authentification de l'application. Il
   * ne porte donc PAS `token_use: 'access'` : sans cette revendication, la
   * `JwtStrategy` le refuse comme jeton d'API (liste blanche fail-closed). Sans
   * ce garde-fou, coller ce lien — public par construction — dans un en-tête
   * `Authorization: Bearer` suffisait à obtenir une session authentifiée.
   *
   * `jti` permet de RÉVOQUER un lien avant son échéance (fuite, retrait de
   * consentement à l'image), via la blocklist déjà utilisée pour les sessions.
   */
  generatePartageToken(
    ecoleId: string,
    album: string,
  ): { token: string; expiresAt: string; jti: string } {
    const jti = randomUUID();
    const payload = {
      sub: ecoleId,
      album,
      type: PARTAGE_TOKEN_TYPE,
      jti,
    };
    const token = this.jwtService.sign(payload, {
      expiresIn: PARTAGE_TTL_SECONDS,
    });
    const expiresAt = new Date(
      Date.now() + PARTAGE_TTL_SECONDS * 1000,
    ).toISOString();
    return { token, expiresAt, jti };
  }

  async getAlbumByToken(token: string) {
    let payload: {
      sub: string;
      album: string;
      type: string;
      jti?: string;
      exp?: number;
    };
    try {
      payload = this.jwtService.verify(token);
    } catch {
      throw new UnauthorizedException('Lien de partage invalide ou expiré');
    }
    if (payload.type !== PARTAGE_TOKEN_TYPE) {
      throw new UnauthorizedException('Token invalide');
    }
    // Un lien révoqué (fuite, retrait du consentement) cesse immédiatement de
    // fonctionner, sans attendre son expiration à 7 jours.
    if (payload.jti && (await this.blocklist.isRevoked(payload.jti))) {
      throw new UnauthorizedException('Lien de partage révoqué');
    }
    return this.findByEcole(payload.sub, undefined, payload.album);
  }

  /**
   * Révoque un lien de partage encore valide. Réservé à la direction : c'est
   * le recours quand un lien a circulé au-delà du cercle prévu, ou qu'une
   * famille retire son consentement à l'image.
   */
  async revoquerPartage(token: string, ecoleId: string): Promise<void> {
    let payload: { sub: string; type: string; jti?: string; exp?: number };
    try {
      payload = this.jwtService.verify(token);
    } catch {
      throw new UnauthorizedException('Lien de partage invalide ou expiré');
    }
    if (payload.type !== PARTAGE_TOKEN_TYPE) {
      throw new UnauthorizedException('Token invalide');
    }
    // On ne révoque que les liens de SA propre école.
    if (payload.sub !== ecoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }
    if (!payload.jti) {
      throw new BadRequestException(
        'Ce lien est antérieur à la révocation : laissez-le expirer.',
      );
    }
    const ttl = Math.max(
      0,
      (payload.exp ?? 0) - Math.floor(Date.now() / 1000),
    );
    await this.blocklist.revoke(payload.jti, ttl);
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
