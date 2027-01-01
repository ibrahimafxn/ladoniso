import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Query,
  Request,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { GalerieService } from './galerie.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

// ── Contrôleur public (pas de guard) ────────────────────────────────────────
@Controller('api/v1/galerie-partage')
export class GaleriePartagePublicController {
  constructor(private readonly svc: GalerieService) {}

  @Get(':token')
  getAlbumByToken(@Param('token') token: string) {
    return this.svc.getAlbumByToken(token);
  }
}

// ── Contrôleur principal ─────────────────────────────────────────────────────
@Controller('api/v1/galerie')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class GalerieController {
  constructor(private readonly svc: GalerieService) {}

  @Get()
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN, Role.PARENT)
  findByEcole(
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Query('sectionId') sectionId?: string,
    @Query('eleveId') eleveId?: string,
  ) {
    return this.svc.findByEcole(
      ecoleId,
      sectionId,
      undefined,
      eleveId,
      req.user.userId,
      req.user.roles,
    );
  }

  @Post()
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  @UseInterceptors(
    FileInterceptor('photo', {
      limits: { fileSize: 80 * 1024 * 1024 },
      fileFilter: (
        _: unknown,
        file: { mimetype: string },
        cb: (e: Error | null, ok: boolean) => void,
      ) => {
        const isImage = file.mimetype.match(/^image\/(jpeg|png|webp|gif)$/);
        const isVideo = file.mimetype.match(/^video\/(mp4|webm|quicktime)$/);
        if (!isImage && !isVideo) {
          return cb(
            new BadRequestException(
              'Format accepté : JPEG, PNG, WebP, GIF, MP4, WebM, MOV',
            ),
            false,
          );
        }
        cb(null, true);
      },
    }),
  )
  @HttpCode(HttpStatus.CREATED)
  addPhoto(
    @UploadedFile() file: Express.Multer.File,
    @Body()
    body: {
      album: string;
      sectionId?: string;
      legende?: string;
      eleveId?: string;
    },
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    if (!file) throw new BadRequestException('Aucun fichier fourni');
    if (!ecoleId)
      throw new BadRequestException('Aucune école associée à ce compte');
    return this.svc.addPhoto(
      ecoleId,
      body.album,
      file,
      { userId: req.user.userId, roles: req.user.roles },
      body.sectionId,
      body.legende,
      body.eleveId,
    );
  }

  // ── Favoris personnels ────────────────────────────────────────────────────

  @Get('favoris')
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN, Role.PARENT)
  listFavoris(@CurrentEcole() ecoleId: string, @Request() req: AuthRequest) {
    return this.svc.listFavoris(ecoleId, req.user.userId, req.user.roles);
  }

  @Post(':id/favoris')
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN, Role.PARENT)
  @HttpCode(HttpStatus.CREATED)
  addFavori(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.svc.addFavori(id, ecoleId, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
  }

  @Delete(':id/favoris')
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN, Role.PARENT)
  @HttpCode(HttpStatus.OK)
  removeFavori(
    @Param('id', ParseObjectIdPipe) id: string,
    @Request() req: AuthRequest,
  ) {
    return this.svc.removeFavori(id, req.user.userId);
  }

  // ── Badge nouveauté (dernière visite) ────────────────────────────────────

  @Get('derniere-visite')
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN, Role.PARENT)
  getDerniereVisite(
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.svc.getDerniereVisite(ecoleId, req.user.userId);
  }

  @Post('derniere-visite')
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN, Role.PARENT)
  marquerVisite(@CurrentEcole() ecoleId: string, @Request() req: AuthRequest) {
    return this.svc.marquerVisite(ecoleId, req.user.userId);
  }

  // ── Téléchargement ────────────────────────────────────────────────────────

  @Get(':id/download')
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN, Role.PARENT)
  downloadPhoto(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Res() res: Response,
  ) {
    return this.svc.downloadPhoto(
      id,
      ecoleId,
      { userId: req.user.userId, roles: req.user.roles },
      res,
    );
  }

  @Get('albums/:album/download')
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN, Role.PARENT)
  downloadAlbum(
    @Param('album') album: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Res() res: Response,
  ) {
    return this.svc.downloadAlbum(
      album,
      ecoleId,
      { userId: req.user.userId, roles: req.user.roles },
      res,
    );
  }

  @Post('partage')
  @Roles(Role.PARENT, Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  createPartageToken(
    @Body() body: { album: string },
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    if (!ecoleId)
      throw new BadRequestException('Aucune école associée à ce compte');
    if (!body.album) throw new BadRequestException('album requis');
    return this.svc.generatePartageToken(ecoleId, body.album, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
  }

  /**
   * DELETE /partage — révoque un lien de partage encore valide.
   *
   * Un lien d'album est une URL-capacité : qui le détient voit l'album. Jusqu'ici
   * il ne pouvait que périmer (7 jours) — un lien ayant fuité restait exploitable
   * jusqu'au bout. La direction dispose désormais d'un vrai recours, notamment
   * lorsqu'une famille retire son consentement à l'image.
   */
  @Delete('partage')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  async revoquerPartage(
    @Body() body: { token: string },
    @CurrentEcole() ecoleId: string,
  ) {
    if (!ecoleId)
      throw new BadRequestException('Aucune école associée à ce compte');
    if (!body?.token) throw new BadRequestException('token requis');
    await this.svc.revoquerPartage(body.token, ecoleId);
  }

  @Delete('albums')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  removeAlbum(
    @Body() body: { album: string },
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    if (!body.album?.trim()) throw new BadRequestException('album requis');
    return this.svc.removeAlbum(body.album.trim(), ecoleId, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
  }

  @Delete(':id')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  remove(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.svc.remove(id, ecoleId, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
  }
}
