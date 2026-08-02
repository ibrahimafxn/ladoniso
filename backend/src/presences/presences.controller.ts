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
} from '@nestjs/common';
import { PresencesService } from './presences.service';
import { BulkPresenceDto } from './dto/bulk-presence.dto';
import { UpdatePresenceDto } from './dto/update-presence.dto';
import { ScanPresenceQrDto } from './dto/scan-presence-qr.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

@Controller(['api/v1/presences', 'api/v2/presences'])
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class PresencesController {
  constructor(private readonly presencesService: PresencesService) {}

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
