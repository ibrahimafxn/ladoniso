import { OfflineMultipartOperationsInterceptor } from '../offline-operations/offline-operations.interceptor';
import {
  Controller,
  Get,
  Post,
  Put,
  Param,
  Body,
  Query,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { PresencesService } from './presences.service';
import { BulkPresenceDto } from './dto/bulk-presence.dto';
import { UpdatePresenceDto } from './dto/update-presence.dto';
import { ScanPresenceQrDto } from './dto/scan-presence-qr.dto';
import { CreateAbsenceJustificationDto } from './dto/create-absence-justification.dto';
import { ReviewAbsenceJustificationDto } from './dto/review-absence-justification.dto';
import {
  ABSENCE_JUSTIFICATION_MAX_SIZE,
  ABSENCE_JUSTIFICATION_MIMES,
} from './presences.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

const absenceJustificationFileFilter = (
  _: unknown,
  file: { mimetype: string },
  cb: (err: Error | null, accept: boolean) => void,
) => {
  if (!ABSENCE_JUSTIFICATION_MIMES.includes(file.mimetype)) {
    return cb(
      new BadRequestException(
        'Format accepté : photo (JPEG, PNG, WebP, HEIC) ou PDF.',
      ),
      false,
    );
  }
  cb(null, true);
};

@Controller(['api/v1/presences', 'api/v2/presences'])
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class PresencesController {
  constructor(private readonly presencesService: PresencesService) {}

  /**
   * POST /justifications — Parent : déclare une absence justifiée avec note
   * et/ou pièce. La direction doit valider avant modification de la présence.
   */
  @Post('justifications')
  @Roles(Role.PARENT)
  @UseInterceptors(
    FileInterceptor('piece', {
      fileFilter: absenceJustificationFileFilter,
      limits: { fileSize: ABSENCE_JUSTIFICATION_MAX_SIZE, files: 1 },
    }),
    OfflineMultipartOperationsInterceptor,
  )
  @HttpCode(HttpStatus.CREATED)
  declarerAbsenceJustifiee(
    @Body() dto: CreateAbsenceJustificationDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.presencesService.declarerAbsenceJustifieeParent(
      ecoleId,
      req.user.userId,
      dto,
      file,
    );
  }

  /** GET /justifications/parent — Parent : suivi de ses demandes. */
  @Get('justifications/parent')
  @Roles(Role.PARENT)
  listerMesJustificatifs(
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Query('eleveId') eleveId?: string,
  ) {
    return this.presencesService.listerDemandesAbsenceJustifieeParent(
      ecoleId,
      req.user.userId,
      eleveId,
    );
  }

  /** GET /justifications — Direction : file de validation. */
  @Get('justifications')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  listerJustificatifs(
    @CurrentEcole() ecoleId: string,
    @Query('statut') statut?: string,
  ) {
    return this.presencesService.listerDemandesAbsenceJustifiee(
      ecoleId,
      statut,
    );
  }

  /** POST /justifications/:id/accepter — applique la présence en justifié. */
  @Post('justifications/:id/accepter')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  accepterJustificatif(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: ReviewAbsenceJustificationDto,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.presencesService.accepterDemandeAbsenceJustifiee(
      id,
      ecoleId,
      { userId: req.user.userId, roles: req.user.roles },
      dto,
    );
  }

  /** POST /justifications/:id/rejeter — conserve la présence existante. */
  @Post('justifications/:id/rejeter')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  rejeterJustificatif(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: ReviewAbsenceJustificationDto,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.presencesService.rejeterDemandeAbsenceJustifiee(
      id,
      ecoleId,
      { userId: req.user.userId, roles: req.user.roles },
      dto,
    );
  }

  /** GET /presences/enfant/:eleveId — lecture seule pour les parents (filtrée sur leurs enfants) */
  @Get('enfant/:eleveId')
  @Roles(Role.PARENT)
  findByEleveMonth(
    @Param('eleveId') eleveId: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Query('annee') annee?: string,
    @Query('mois') mois?: string,
  ) {
    const a = annee ? parseInt(annee, 10) : new Date().getFullYear();
    const m = mois ? parseInt(mois, 10) : new Date().getMonth() + 1;
    return this.presencesService.findByEleveMonth(
      eleveId,
      a,
      m,
      req.user.userId,
      ecoleId,
    );
  }

  /** GET /historique — présences sur une plage de dates */
  @Get('historique')
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN)
  findHistorique(
    @CurrentEcole() ecoleId: string,
    @Query('dateDebut') dateDebut: string,
    @Query('dateFin') dateFin: string,
    @Query('session') session: string | undefined,
    @Request() req: AuthRequest,
  ) {
    return this.presencesService.findHistorique(
      ecoleId,
      dateDebut,
      dateFin,
      req.user.userId,
      req.user.roles,
      session,
    );
  }

  @Get('alertes')
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN)
  getAlertes(
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Query('seuil') seuil = 3,
    @Query('jours') jours = 14,
  ) {
    return this.presencesService.getAlertes(ecoleId, +seuil, +jours, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
  }

  @Get('qr/:eleveId')
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN)
  generateQr(
    @CurrentEcole() ecoleId: string,
    @Param('eleveId', ParseObjectIdPipe) eleveId: string,
    @Request() req: AuthRequest,
  ) {
    return this.presencesService.generateQrToken(ecoleId, eleveId, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
  }

  @Post('qr/scan')
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  scanQr(
    @CurrentEcole() ecoleId: string,
    @Body() dto: ScanPresenceQrDto,
    @Request() req: AuthRequest,
  ) {
    return this.presencesService.scanQr(
      ecoleId,
      dto.token,
      { userId: req.user.userId, roles: req.user.roles },
      { date: dto.date, session: dto.session, statut: dto.statut },
    );
  }

  /**
   * GET — Liste par école + date (+ sectionId optionnel)
   * Accès : tous les rôles sauf PARENT (qui accède via son enfant)
   */
  @Get()
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN)
  findByClasseAndDate(
    @CurrentEcole() ecoleId: string,
    @Query('date') date: string,
    @Query('sectionId') sectionId: string | undefined,
    @Query('session') session: string | undefined,
    @Request() req: AuthRequest,
  ) {
    return this.presencesService.findByClasseAndDate(
      ecoleId,
      date,
      req.user.userId,
      req.user.roles,
      sectionId,
      session,
    );
  }

  /**
   * POST /bulk — Saisie groupée
   * Accès : ENSEIGNANT, ATSEM, DIRECTEUR
   */
  @Post('bulk')
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  bulkUpsert(@Body() dto: BulkPresenceDto, @Request() req: AuthRequest) {
    return this.presencesService.bulkUpsert(
      dto,
      req.user.userId,
      req.user.roles,
    );
  }

  /**
   * GET /stats — Statistiques anonymisées
   * Accès : DIRECTEUR, ADMIN
   */
  @Get('stats-eleves')
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN)
  getStatsEleves(
    @CurrentEcole() ecoleId: string,
    @Query('dateDebut') dateDebut: string,
    @Query('dateFin') dateFin: string,
    @Query('session') session: string | undefined,
    @Request() req: AuthRequest,
  ) {
    return this.presencesService.getStatsEleves(
      ecoleId,
      dateDebut,
      dateFin,
      req.user.userId,
      req.user.roles,
      session,
    );
  }

  @Get('stats')
  @Roles(Role.PARENT, Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN)
  getStats(
    @CurrentEcole() ecoleId: string,
    @Query('dateDebut') dateDebut: string,
    @Query('dateFin') dateFin: string,
    @Request() req: AuthRequest,
    @Query('eleveIds') eleveIds?: string,
  ) {
    const ids =
      eleveIds !== undefined ? eleveIds.split(',').filter(Boolean) : undefined;
    return this.presencesService.getStats(ecoleId, dateDebut, dateFin, ids, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
  }

  /**
   * PUT /:id — Correction d'une présence
   * Accès : ENSEIGNANT, DIRECTEUR
   */
  @Put(':id')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  update(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: UpdatePresenceDto,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.presencesService.update(id, dto, ecoleId, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
  }
}
