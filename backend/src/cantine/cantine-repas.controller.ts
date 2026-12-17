import { ChangeDayDto, MealDayService } from './meal-day.service';
import {
  Controller,
  Get,
  Patch,
  Param,
  Query,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  Request,
} from '@nestjs/common';
import { CantineRepasService } from './cantine-repas.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MfaGuard } from '../auth/guards/mfa.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import { SectionAccessService } from '../sections/section-access.service';
import { SaisirRepasDto } from './dto/saisir-repas.dto';
import { MarquerSectionMangeDto } from './dto/marquer-section-mange.dto';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

@Controller('api/v1/cantine/repas')
@UseGuards(JwtAuthGuard, MfaGuard, RolesGuard, TenantGuard)
@Roles(Role.GESTIONNAIRE_CANTINE, Role.DIRECTEUR, Role.ADMIN)
export class CantineRepasController {
  constructor(
    private readonly days: MealDayService,
    private readonly repasService: CantineRepasService,
    private readonly sectionAccess: SectionAccessService,
  ) {}

  @Get('journee')
  @Roles(
    Role.ADMIN,
    Role.DIRECTEUR,
    Role.GESTIONNAIRE_CANTINE,
    Role.ATSEM,
    Role.ENSEIGNANT,
  )
  status(@CurrentEcole() ecoleId: string, @Query('date') date: string) {
    return this.days.status(ecoleId, date);
  }

  @Patch('journee')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  changeDay(
    @CurrentEcole() ecoleId: string,
    @Body() dto: ChangeDayDto,
    @Request() req: AuthRequest,
  ) {
    return this.days.change(ecoleId, dto, req.user.email || req.user.userId);
  }

  @Get('journal')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  journal(@CurrentEcole() ecoleId: string, @Query('date') date: string) {
    return this.repasService.journal(ecoleId, date);
  }

  @Get('etats')
  @Roles(Role.ADMIN, Role.DIRECTEUR, Role.ATSEM)
  async states(
    @CurrentEcole() ecoleId: string,
    @Query('date') date: string,
    @Request() req: AuthRequest,
  ) {
    const allowed = await this.sectionAccess.getSectionIdsForUser(
      req.user.userId,
      req.user.roles,
      ecoleId,
    );
    const rows = await this.repasService.getBySection(
      ecoleId,
      undefined,
      date,
      allowed,
    );
    return rows.map(({ eleveId, etat, revision }) => ({
      eleveId,
      etat,
      revision,
    }));
  }

  @Get()
  async getBySection(
    @CurrentEcole() ecoleId: string,
    @Query('sectionId') sectionId: string | undefined,
    @Query('date') date: string,
    @Request() req: AuthRequest,
  ) {
    const allowedSectionIds = await this.sectionAccess.resolveAllowedSections(
      req.user.userId,
      req.user.roles,
      ecoleId,
      sectionId,
    );
    return this.repasService.getBySection(
      ecoleId,
      sectionId,
      date,
      allowedSectionIds,
    );
  }

  @Get('historique')
  async getHistorique(
    @CurrentEcole() ecoleId: string,
    @Query('dateDebut') dateDebut: string,
    @Query('dateFin') dateFin: string,
    @Query('sectionId') sectionId: string | undefined,
    @Request() req: AuthRequest,
  ) {
    const allowedSectionIds = await this.sectionAccess.resolveAllowedSections(
      req.user.userId,
      req.user.roles,
      ecoleId,
      sectionId,
    );
    return this.repasService.getHistorique(
      ecoleId,
      dateDebut,
      dateFin,
      allowedSectionIds,
    );
  }

  // Route littérale AVANT `:eleveId` : sinon `PATCH .../marquer-section-mange`
  // matcherait le wildcard `:eleveId` (cf. l'incident de shadowing corrigé
  // sur GET /cantine/repas dans CantineModule).
  @Patch('marquer-section-mange')
  @HttpCode(HttpStatus.OK)
  async marquerSectionMange(
    @CurrentEcole() ecoleId: string,
    @Body() dto: MarquerSectionMangeDto,
    @Request() req: AuthRequest,
  ) {
    await this.sectionAccess.assertSectionAllowed(
      req.user.userId,
      req.user.roles,
      ecoleId,
      dto.sectionId,
    );
    return this.repasService.marquerSectionMange(
      ecoleId,
      dto.sectionId,
      dto.date,
      { userId: req.user.userId, email: req.user.email },
    );
  }

  @Patch(':eleveId')
  @HttpCode(HttpStatus.OK)
  saisir(
    @CurrentEcole() ecoleId: string,
    @Param('eleveId') eleveId: string,
    @Query('date') date: string,
    @Body() dto: SaisirRepasDto,
    @Request() req: AuthRequest,
  ) {
    return this.repasService.saisir(ecoleId, eleveId, date, dto, {
      userId: req.user.userId,
      email: req.user.email,
    });
  }
}
