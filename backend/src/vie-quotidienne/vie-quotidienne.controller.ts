import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
} from '@nestjs/common';
import { VieQuotidienneService } from './vie-quotidienne.service';
import { UpsertVqDto } from './dto/upsert-vq.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';
import { SectionAccessService } from '../sections/section-access.service';

@Controller('api/v1/vie-quotidienne')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class VieQuotidienneController {
  constructor(
    private readonly service: VieQuotidienneService,
    private readonly sectionAccess: SectionAccessService,
  ) {}

  /**
   * POST — saisie/maj compte rendu (ENSEIGNANT, ATSEM, DIRECTEUR, ADMIN).
   * Cloisonné : un enseignant ne peut saisir que pour les élèves de ses sections.
   */
  @Post()
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN, Role.ATSEM)
  upsert(
    @Body() dto: UpsertVqDto,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.service.upsert(dto, ecoleId, req.user);
  }

  /** GET /ecole?ecoleId=&date= — toute l'école pour une date (STAFF).
   *  ENSEIGNANT/ATSEM : automatiquement filtré sur leur section. */
  @Get('ecole')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN, Role.ATSEM)
  async getByEcoleDate(
    @CurrentEcole() ecoleId: string,
    @Query('date') date: string,
    @Request() req: AuthRequest,
  ) {
    const allowedSectionIds = await this.sectionAccess.resolveAllowedSections(
      req.user.userId,
      req.user.roles,
      ecoleId,
    );
    const rows = await this.service.getByEcoleDate(
      ecoleId,
      date,
      allowedSectionIds,
    );
    return rows.map((row) => ({ ...row, repas: null }));
  }

  /** GET /historique — historique complet par période, restreint à la section de l'enseignant si besoin. */
  @Get('historique')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN, Role.ATSEM)
  async getHistorique(
    @CurrentEcole() ecoleId: string,
    @Query('dateDebut') dateDebut: string | undefined,
    @Query('dateFin') dateFin: string | undefined,
    @Query('sectionId') sectionId: string | undefined,
    @Request() req: AuthRequest,
  ) {
    const allowedSectionIds = await this.sectionAccess.resolveAllowedSections(
      req.user.userId,
      req.user.roles,
      ecoleId,
      sectionId,
    );

    return this.service.getHistorique(ecoleId, {
      dateDebut,
      dateFin,
      includeMeals: !req.user.roles.includes(Role.ENSEIGNANT),
      sectionId,
      allowedSectionIds,
    });
  }

  /**
   * GET /:eleveId?date= — vie quotidienne d'un élève.
   * Cloisonné : PARENT → ses enfants ; ENSEIGNANT/ATSEM → élèves de leurs sections.
   */
  @Get(':eleveId')
  @Roles(Role.PARENT, Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN, Role.ATSEM)
  getByEleveDate(
    @Param('eleveId') eleveId: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Query('date') date?: string,
    @Query('dateDebut') dateDebut?: string,
    @Query('dateFin') dateFin?: string,
    @Query('limit') limit?: string,
  ) {
    if (date)
      return this.service.getByEleveDate(eleveId, date, ecoleId, req.user);
    return this.service.getByEleve(eleveId, ecoleId, req.user, {
      dateDebut,
      dateFin,
      limit: limit ? Number(limit) : undefined,
    });
  }
}
