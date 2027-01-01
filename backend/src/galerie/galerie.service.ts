import { linkedParents, parentLinkFilter } from '../eleves/student-scope';
import {
  Injectable,
  Logger,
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
import sharp from 'sharp';
import archiver from 'archiver';
import type { Response } from 'express';
import { GaleriePhoto, GaleriePhotoDocument } from './galerie-photo.schema';
import { GalerieFavori, GalerieFavoriDocument } from './galerie-favori.schema';
import { GalerieVisite, GalerieVisiteDocument } from './galerie-visite.schema';
import { UploadService } from '../upload/upload.service';
import { SectionAccessService } from '../sections/section-access.service';
import { TokenBlocklistService } from '../auth/token-blocklist.service';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import {
  NotificationBusinessEventType,
  NotificationRulesService,
} from '../notifications/notification-rules.service';
import { RegistreConsentementsService } from '../consentements/registre-consentements.service';

const PARTAGE_TTL_SECONDS = 7 * 24 * 3600; // 7 jours
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 Mo
const MAX_VIDEO_BYTES = 80 * 1024 * 1024; // 80 Mo
const THUMBNAIL_WIDTH = 480;

/**
 * Type du jeton de partage. Volontairement DISTINCT d'un jeton d'accès : la
 * JwtStrategy n'accepte que `token_use: 'access'`, jamais celui-ci.
 */
const PARTAGE_TOKEN_TYPE = 'galerie-partage';

interface RequestUser {
  userId: string;
  roles: string[];
}

@Injectable()
export class GalerieService {
  private readonly logger = new Logger(GalerieService.name);

  constructor(
    @InjectModel(GaleriePhoto.name) private model: Model<GaleriePhotoDocument>,
    @InjectModel(GalerieFavori.name)
    private favoriModel: Model<GalerieFavoriDocument>,
    @InjectModel(GalerieVisite.name)
    private visiteModel: Model<GalerieVisiteDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    private readonly uploadService: UploadService,
    private readonly jwtService: JwtService,
    private readonly sectionAccess: SectionAccessService,
    private readonly blocklist: TokenBlocklistService,
    private readonly notificationRules: NotificationRulesService,
    private readonly consentements: RegistreConsentementsService,
  ) {}

  private applyOrFilter(
    filter: Record<string, unknown>,
    clause: Record<string, unknown>[],
  ): void {
    const existingOr = filter.$or as Record<string, unknown>[] | undefined;
    if (!existingOr) {
      filter.$or = clause;
      return;
    }

    delete filter.$or;
    const existingAnd = filter.$and as Record<string, unknown>[] | undefined;
    filter.$and = [
      ...(existingAnd ?? []),
      { $or: existingOr },
      { $or: clause },
    ];
  }

  private async visiblePhotoFilter(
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
    if (sectionId && !Types.ObjectId.isValid(sectionId)) {
      throw new BadRequestException('Section invalide');
    }
    if (album) filter.album = album;
    if (eleveId) {
      if (!Types.ObjectId.isValid(eleveId)) {
        throw new BadRequestException('Élève invalide');
      }
      filter.eleveId = new Types.ObjectId(eleveId);
    }

    if (userId && roles) {
      const hasSchoolWideRole = roles.some((role) =>
        ['SUPER_ADMIN', 'DIRECTEUR', 'ADMIN'].includes(role),
      );
      if (roles.includes('PARENT') && !hasSchoolWideRole) {
        const ownedEleves = await this.eleveModel
          .find({
            ecoleId: new Types.ObjectId(ecoleId),
            actif: true,
            ...parentLinkFilter(new Types.ObjectId(userId)),
          })
          .select('_id sectionId')
          .lean()
          .exec();
        const ownedIds = ownedEleves.map((eleve) => eleve._id.toString());
        const ownedSectionIds = [
          ...new Set(
            ownedEleves
              .map((eleve) => eleve.sectionId?.toString())
              .filter((id): id is string => !!id),
          ),
        ];

        if (ownedIds.length === 0) return null;

        if (eleveId) {
          if (!ownedIds.includes(eleveId)) {
            throw new ForbiddenException(
              'Accès refusé : élève hors de votre périmètre',
            );
          }
          filter.eleveId = new Types.ObjectId(eleveId);
        } else {
          this.applyOrFilter(filter, [
            { eleveId: { $in: ownedIds.map((id) => new Types.ObjectId(id)) } },
            {
              eleveId: null,
              sectionId: {
                $in: ownedSectionIds.map((id) => new Types.ObjectId(id)),
              },
            },
            { eleveId: null, sectionId: null },
          ]);
        }

        if (sectionId && !ownedSectionIds.includes(sectionId)) {
          throw new ForbiddenException(
            'Accès refusé : section hors de votre périmètre',
          );
        }
      }

      const sectionIds = await this.sectionAccess.getSectionIdsForUser(
        userId,
        roles,
        ecoleId,
      );
      if (sectionIds !== null) {
        // Enseignant/ATSEM : photos sans section (événements école) + photos de ses sections
        if (eleveId) {
          const eleve = await this.eleveModel
            .findOne({
              _id: new Types.ObjectId(eleveId),
              ecoleId: new Types.ObjectId(ecoleId),
              actif: true,
            })
            .select('sectionId')
            .lean()
            .exec();
          const eleveSectionId = eleve?.sectionId?.toString();
          if (!eleveSectionId || !sectionIds.includes(eleveSectionId)) {
            throw new ForbiddenException(
              'Accès refusé : élève hors de votre périmètre de section',
            );
          }
        }
        if (sectionId) {
          await this.sectionAccess.assertSectionAllowed(
            userId,
            roles,
            ecoleId,
            sectionId,
          );
          filter.sectionId = new Types.ObjectId(sectionId);
        } else if (sectionIds.length === 0) {
          // Aucune section assignée → uniquement photos générales (sectionId = null)
          filter.sectionId = null;
        } else {
          const allowedIds = sectionIds.map((id) => new Types.ObjectId(id));
          this.applyOrFilter(filter, [
            { sectionId: null },
            { sectionId: { $in: allowedIds } },
          ]);
        }
      } else if (sectionId) {
        await this.sectionAccess.assertSectionBelongsToEcole(
          ecoleId,
          sectionId,
        );
        filter.sectionId = new Types.ObjectId(sectionId);
      }
    } else if (sectionId) {
      filter.sectionId = new Types.ObjectId(sectionId);
    }

    // Même périmètre pour les badges, ZIP, aperçus et liens partagés.
    if (eleveId) {
      if (!(await this.consentements.estActif(ecoleId, eleveId, 'DROIT_IMAGE'))) return null;
    } else {
      const autorises = await this.consentements.elevesImageAutorisee(ecoleId);
      filter.eleveId = { $in: [null, ...autorises] };
    }
    return filter;
  }

  async countForChild(
    ecoleId: string,
    eleveId: string,
    parentId: string,
    debut: Date,
    fin: Date,
  ) {
    const filter = await this.visiblePhotoFilter(
      ecoleId,
      undefined,
      undefined,
      eleveId,
      parentId,
      ['PARENT'],
    );
    if (!filter) return 0;
    return this.model
      .countDocuments({ ...filter, createdAt: { $gte: debut, $lte: fin } })
      .exec();
  }

  async findByEcole(
    ecoleId: string,
    sectionId?: string,
    album?: string,
    eleveId?: string,
    userId?: string,
    roles?: string[],
  ) {
    const filter = await this.visiblePhotoFilter(
      ecoleId,
      sectionId,
      album,
      eleveId,
      userId,
      roles,
    );
    if (!filter) return [];
    return this.signedPhotos(filter);
  }

  async getChildPreview(ecoleId: string, eleveId: string, parentId: string) {
    const filter = await this.visiblePhotoFilter(
      ecoleId,
      undefined,
      undefined,
      eleveId,
      parentId,
      ['PARENT'],
    );
    if (!filter) return { photos: [], ids: [] };
    // Les badges portent sur toute la galerie. Seuls les quatre derniers
    // médias ont besoin de leurs métadonnées et de liens signés.
    const [photos, ids] = await Promise.all([
      this.signedPhotos(filter, 4),
      this.model.distinct('_id', filter).exec(),
    ]);
    return { photos, ids: ids.map(String) };
  }

  private async signedPhotos(filter: Record<string, unknown>, limit?: number) {
    const query = this.model.find(filter).sort({ createdAt: -1 });
    if (limit) query.limit(limit);
    const photos = await query.lean().exec();
    return Promise.all(
      photos.map(async (p) => ({
        ...p,
        // .lean() ne rétro-applique pas les valeurs par défaut du schéma sur
        // les documents créés avant leur ajout — on les explicite ici pour les
        // photos historiques (type/mimeType absents en base).
        type: p.type ?? 'photo',
        mimeType: p.mimeType ?? null,
        url: await this.uploadService.getSignedUrl(p.minioPath, 300),
        thumbnailUrl: p.thumbnailPath
          ? await this.uploadService.getSignedUrl(p.thumbnailPath, 300)
          : null,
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
    if (sectionId && !Types.ObjectId.isValid(sectionId)) {
      throw new BadRequestException('Section invalide');
    }
    if (eleveId && !Types.ObjectId.isValid(eleveId)) {
      throw new BadRequestException('Élève invalide');
    }

    const resolvedSectionId = await this.resolveUploadSectionId(
      ecoleId,
      user,
      sectionId,
      eleveId,
    );

    // Une photo nominative ne se publie qu'avec un droit à l'image ACTIF.
    // Le contrôle précède l'envoi vers le stockage : téléverser d'abord
    // laisserait l'image sur le serveur d'objets même en cas de refus.
    if (eleveId) {
      await this.consentements.assertPublicationImageAutorisee(
        ecoleId,
        eleveId,
      );
    }

    const type = this.detectType(file.mimetype);
    const maxBytes = type === 'video' ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
    if (file.size > maxBytes) {
      throw new BadRequestException(
        type === 'video'
          ? 'Vidéo trop volumineuse (max 80 Mo)'
          : 'Photo trop volumineuse (max 10 Mo)',
      );
    }

    const ext = this.extensionFor(file.mimetype);
    const objectPath = `${ecoleId}/galerie/${album}/${uuidv4()}.${ext}`;
    await this.uploadService.uploadFile(objectPath, file.buffer, file.mimetype);

    const thumbnailPath =
      type === 'photo'
        ? await this.generateThumbnail(ecoleId, album, file)
        : null;

    if (eleveId) {
      try {
        await this.consentements.assertPublicationImageAutorisee(ecoleId, eleveId);
      } catch (error) {
        await Promise.allSettled([this.uploadService.deletePhoto(objectPath),
          ...(thumbnailPath ? [this.uploadService.deletePhoto(thumbnailPath)] : [])]);
        throw error;
      }
    }

    const photo = await this.model.create({
      ecoleId: new Types.ObjectId(ecoleId),
      sectionId: resolvedSectionId
        ? new Types.ObjectId(resolvedSectionId)
        : null,
      eleveId: eleveId ? new Types.ObjectId(eleveId) : null,
      album,
      minioPath: objectPath,
      type,
      mimeType: file.mimetype,
      thumbnailPath,
      legende: legende ?? null,
      uploadedBy: user.userId,
    });

    await this.notifyParents(photo, ecoleId, resolvedSectionId, album, eleveId);

    const url = await this.uploadService.getSignedUrl(objectPath, 300);
    const thumbnailUrl = thumbnailPath
      ? await this.uploadService.getSignedUrl(thumbnailPath, 300)
      : null;
    return { ...photo.toObject(), url, thumbnailUrl };
  }

  private async resolveUploadSectionId(
    ecoleId: string,
    user: RequestUser,
    sectionId?: string,
    eleveId?: string,
  ): Promise<string | undefined> {
    let resolvedSectionId = sectionId;

    if (eleveId) {
      const eleve = await this.eleveModel
        .findOne({
          _id: new Types.ObjectId(eleveId),
          ecoleId: new Types.ObjectId(ecoleId),
          actif: true,
        })
        .select('sectionId')
        .lean()
        .exec();
      if (!eleve) {
        throw new BadRequestException('Élève introuvable dans cette école');
      }

      const eleveSectionId = eleve.sectionId?.toString();
      if (sectionId && eleveSectionId && sectionId !== eleveSectionId) {
        throw new BadRequestException(
          "La section fournie ne correspond pas à la section de l'élève",
        );
      }
      resolvedSectionId = resolvedSectionId ?? eleveSectionId;
    }

    // ENSEIGNANT/ATSEM : ne peut publier dans une section que si c'est l'une des leurs.
    if (resolvedSectionId) {
      await this.sectionAccess.assertSectionAllowed(
        user.userId,
        user.roles,
        ecoleId,
        resolvedSectionId,
      );
    }

    return resolvedSectionId;
  }

  private detectType(mimeType: string): 'photo' | 'video' {
    return mimeType.startsWith('video/') ? 'video' : 'photo';
  }

  private extensionFor(mimeType: string): string {
    if (mimeType === 'video/quicktime') return 'mov';
    return mimeType.split('/')[1] ?? 'jpg';
  }

  private async generateThumbnail(
    ecoleId: string,
    album: string,
    file: Express.Multer.File,
  ): Promise<string | null> {
    try {
      const buffer = await sharp(file.buffer)
        .resize({ width: THUMBNAIL_WIDTH, withoutEnlargement: true })
        .webp({ quality: 70 })
        .toBuffer();
      const thumbnailPath = `${ecoleId}/galerie/${album}/thumb-${uuidv4()}.webp`;
      await this.uploadService.uploadFile(thumbnailPath, buffer, 'image/webp');
      return thumbnailPath;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Génération de miniature échouée : ${message}`);
      return null;
    }
  }

  // ── Notification "nouvelle publication" ──────────────────────────────────

  private async notifyParents(
    photo: GaleriePhotoDocument,
    ecoleId: string,
    sectionId: string | undefined,
    album: string,
    eleveId?: string,
  ): Promise<void> {
    try {
      const parentIds = await this.resolveConcernedParentIds(
        ecoleId,
        sectionId,
        eleveId,
      );
      if (parentIds.length === 0) return;

      const day = new Date().toISOString().slice(0, 10);
      await this.notificationRules.dispatch({
        ecoleId,
        eventId: `galerie:${ecoleId}:${album}:${day}`,
        type: NotificationBusinessEventType.GALERIE_PUBLICATION,
        recipients: { parents: parentIds },
        ressourceId: photo._id?.toString(),
        message: `Nouvelles photos dans l'album « ${album} »`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Notification galerie non envoyée : ${message}`);
    }
  }

  private async resolveConcernedParentIds(
    ecoleId: string,
    sectionId?: string,
    eleveId?: string,
  ): Promise<string[]> {
    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      actif: true,
      parentIds: { $exists: true, $ne: [] },
    };
    if (eleveId) {
      filter._id = new Types.ObjectId(eleveId);
    } else if (sectionId) {
      filter.sectionId = new Types.ObjectId(sectionId);
    }

    const eleves = await this.eleveModel
      .find(filter)
      .select('parentIds parentIdsRevoques')
      .lean()
      .exec();

    return [
      ...new Set(
        eleves.flatMap((eleve) =>
          linkedParents(eleve).map((id) => id.toString()),
        ),
      ),
    ];
  }

  // ── Accès à une ressource par id ──────────────────────────────────────────

  /**
   * Angle mort connu : `TenantGuard` ne voit que `ecoleId` explicite, pas les
   * routes par id de ressource. Toute route `:id` doit donc revérifier ici le
   * périmètre (école + section ENSEIGNANT/ATSEM), jamais se reposer sur le
   * seul guard — cf. remove().
   */
  private async assertPhotoAccessible(
    photo: {
      ecoleId: Types.ObjectId;
      sectionId: Types.ObjectId | null;
      eleveId?: Types.ObjectId | null;
    },
    ecoleId: string,
    user: RequestUser,
  ): Promise<void> {
    if (photo.ecoleId.toString() !== ecoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }

    if (photo.eleveId) {
      await this.consentements.assertPublicationImageAutorisee(ecoleId, photo.eleveId);
    }

    const hasSchoolWideRole = user.roles.some((role) =>
      ['SUPER_ADMIN', 'DIRECTEUR', 'ADMIN'].includes(role),
    );
    if (user.roles.includes('PARENT') && !hasSchoolWideRole) {
      const ownedEleves = await this.eleveModel
        .find({
          ecoleId: new Types.ObjectId(ecoleId),
          actif: true,
          ...parentLinkFilter(new Types.ObjectId(user.userId)),
        })
        .select('_id sectionId')
        .lean()
        .exec();
      const ownedIds = new Set(
        ownedEleves.map((eleve) => eleve._id.toString()),
      );
      const ownedSectionIds = new Set(
        ownedEleves
          .map((eleve) => eleve.sectionId?.toString())
          .filter((id): id is string => !!id),
      );
      if (ownedIds.size === 0) {
        throw new ForbiddenException(
          'Accès refusé : aucun enfant rattaché à ce compte',
        );
      }

      const photoEleveId = photo.eleveId?.toString();
      const photoSectionId = photo.sectionId?.toString();
      const isGeneral = !photoEleveId && !photoSectionId;
      const isOwnedEleve = !!photoEleveId && ownedIds.has(photoEleveId);
      const isChildSection =
        !photoEleveId &&
        !!photoSectionId &&
        ownedSectionIds.has(photoSectionId);

      if (!isGeneral && !isOwnedEleve && !isChildSection) {
        throw new ForbiddenException(
          'Accès refusé : photo hors de votre périmètre familial',
        );
      }
    }

    const sectionIds = await this.sectionAccess.getSectionIdsForUser(
      user.userId,
      user.roles,
      ecoleId,
    );
    if (sectionIds !== null) {
      const sid = photo.sectionId?.toString();
      if (sid && !sectionIds.includes(sid)) {
        throw new ForbiddenException(
          'Accès refusé : photo hors de votre périmètre',
        );
      }
    }
  }

  // ── Téléchargement ────────────────────────────────────────────────────────

  async downloadPhoto(
    id: string,
    ecoleId: string,
    user: RequestUser,
    res: Response,
  ): Promise<void> {
    const photo = await this.model.findById(id).lean().exec();
    if (!photo) throw new NotFoundException('Photo introuvable');
    await this.assertPhotoAccessible(photo, ecoleId, user);

    const stream = await this.uploadService.getObjectStream(photo.minioPath);
    const filename = photo.minioPath.split('/').pop() ?? 'media';
    res.setHeader('Content-Type', photo.mimeType ?? 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename.replace(/"/g, '')}"`,
    );
    stream.pipe(res);
  }

  async downloadAlbum(
    album: string,
    ecoleId: string,
    user: RequestUser,
    res: Response,
  ): Promise<void> {
    const photos = await this.findByEcole(
      ecoleId,
      undefined,
      album,
      undefined,
      user.userId,
      user.roles,
    );
    if (photos.length === 0) throw new NotFoundException('Album introuvable');

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${album.replace(/"/g, '')}.zip"`,
    );

    const archive = archiver('zip', { zlib: { level: 9 } });
    archive.on('warning', (err: Error) =>
      this.logger.warn(`Zip album ${album}: ${err.message}`),
    );
    archive.on('error', (err: Error) => {
      this.logger.error(`Zip album ${album}: ${err.message}`);
      res.destroy(err);
    });
    archive.pipe(res);

    for (const photo of photos) {
      const stream = await this.uploadService.getObjectStream(photo.minioPath);
      const name = photo.minioPath.split('/').pop() ?? photo._id.toString();
      archive.append(stream, { name });
    }

    await archive.finalize();
  }

  // ── Favoris ───────────────────────────────────────────────────────────────

  async listFavoris(ecoleId: string, userId: string, roles: string[]): Promise<string[]> {
    const favoris = await this.favoriModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        userId: new Types.ObjectId(userId),
      })
      .select('photoId')
      .lean()
      .exec();
    if (!favoris.length) return [];
    const filter = await this.visiblePhotoFilter(ecoleId, undefined, undefined, undefined, userId, roles);
    if (!filter) return [];
    const ids = await this.model.distinct('_id', {
      ...filter, _id: { $in: favoris.map(f => f.photoId) },
    }).exec();
    return ids.map(String);
  }

  async addFavori(
    photoId: string,
    ecoleId: string,
    user: RequestUser,
  ): Promise<{ ok: true }> {
    const photo = await this.model.findById(photoId).lean().exec();
    if (!photo) throw new NotFoundException('Photo introuvable');
    await this.assertPhotoAccessible(photo, ecoleId, user);

    await this.favoriModel.updateOne(
      {
        userId: new Types.ObjectId(user.userId),
        photoId: new Types.ObjectId(photoId),
      },
      {
        $setOnInsert: {
          ecoleId: new Types.ObjectId(ecoleId),
          userId: new Types.ObjectId(user.userId),
          photoId: new Types.ObjectId(photoId),
        },
      },
      { upsert: true },
    );
    return { ok: true };
  }

  async removeFavori(photoId: string, userId: string): Promise<{ ok: true }> {
    await this.favoriModel.deleteOne({
      userId: new Types.ObjectId(userId),
      photoId: new Types.ObjectId(photoId),
    });
    return { ok: true };
  }

  // ── Dernière visite (badge nouveauté) ───────────────────────────────────

  async getDerniereVisite(
    ecoleId: string,
    userId: string,
  ): Promise<{ lastVisitAt: string | null }> {
    const visite = await this.visiteModel
      .findOne({
        ecoleId: new Types.ObjectId(ecoleId),
        userId: new Types.ObjectId(userId),
      })
      .lean()
      .exec();
    return { lastVisitAt: visite?.lastVisitAt?.toISOString() ?? null };
  }

  async marquerVisite(
    ecoleId: string,
    userId: string,
  ): Promise<{ lastVisitAt: string }> {
    const now = new Date();
    await this.visiteModel.updateOne(
      {
        ecoleId: new Types.ObjectId(ecoleId),
        userId: new Types.ObjectId(userId),
      },
      { $set: { lastVisitAt: now } },
      { upsert: true },
    );
    return { lastVisitAt: now.toISOString() };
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
    user: RequestUser,
  ): { token: string; expiresAt: string; jti: string } {
    const jti = randomUUID();
    const payload = {
      sub: ecoleId,
      album,
      type: PARTAGE_TOKEN_TYPE,
      jti,
      sharedByUserId: user.userId,
      sharedByRoles: user.roles,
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
      sharedByUserId?: string | null;
      sharedByRoles?: string[];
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
    if (!payload.sharedByUserId || !payload.sharedByRoles?.length) {
      throw new UnauthorizedException('Lien de partage obsolète');
    }
    return this.findByEcole(
      payload.sub,
      undefined,
      payload.album,
      undefined,
      payload.sharedByUserId ?? undefined,
      payload.sharedByRoles ?? undefined,
    );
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
    const ttl = Math.max(0, (payload.exp ?? 0) - Math.floor(Date.now() / 1000));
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

    const scope = this.deletionScope(user);
    this.assertOwnership(scope, photo);

    try {
      await this.uploadService.deletePhoto(photo.minioPath);
      if (photo.thumbnailPath) {
        await this.uploadService.deletePhoto(photo.thumbnailPath);
      }
    } catch {
      /* MinIO peut être indisponible */
    }
    await this.model.deleteOne({
      _id: new Types.ObjectId(id),
      ecoleId: new Types.ObjectId(ecoleId),
      ...scope,
    });
    await this.favoriModel.deleteMany({ photoId: new Types.ObjectId(id) });
    return { deleted: true };
  }

  async removeAlbum(
    album: string,
    ecoleId: string,
    user: { userId: string; roles: string[] },
  ) {
    const scope = this.deletionScope(user);
    const filter = {
      ecoleId: new Types.ObjectId(ecoleId),
      album,
    };
    const photos = await this.model.find(filter).lean().exec();
    if (photos.length === 0) throw new NotFoundException('Album introuvable');

    // Vérifier tout l’album avant de toucher aux fichiers, même les médias
    // d’une autre classe qui ne sont pas visibles dans la galerie de l’auteur.
    for (const photo of photos) this.assertOwnership(scope, photo);
    const ids = photos.map((photo) => photo._id);

    await Promise.all(
      photos.map(async (photo) => {
        try {
          await this.uploadService.deletePhoto(photo.minioPath);
          if (photo.thumbnailPath) {
            await this.uploadService.deletePhoto(photo.thumbnailPath);
          }
        } catch {
          /* MinIO peut être indisponible */
        }
      }),
    );
    // Une publication ajoutée pendant le nettoyage ne fait pas partie du lot vérifié.
    await this.model.deleteMany({ ...filter, ...scope, _id: { $in: ids } });
    await this.favoriModel.deleteMany({ photoId: { $in: ids } });
    return { deleted: true, count: photos.length };
  }

  private deletionScope(user: RequestUser): { uploadedBy?: string } {
    if (user.roles.includes('DIRECTEUR') || user.roles.includes('ADMIN'))
      return {};
    if (user.roles.includes('ENSEIGNANT') && user.userId)
      return { uploadedBy: user.userId };
    throw new ForbiddenException('Suppression non autorisée.');
  }

  private assertOwnership(
    scope: { uploadedBy?: string },
    media: Pick<GaleriePhoto, 'uploadedBy'>,
  ) {
    if (scope.uploadedBy && media.uploadedBy !== scope.uploadedBy) {
      throw new ForbiddenException(
        'Vous pouvez uniquement supprimer les médias que vous avez ajoutés.',
      );
    }
  }
}
