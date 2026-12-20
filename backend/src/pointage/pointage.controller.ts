import { PointageEventDto } from './dto/pointage-event.dto';
import {
  Controller,
  Body,
  Get,
  Patch,
  Delete,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  Request,
} from '@nestjs/common';
import { PointageService } from './pointage.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MfaGuard } from '../auth/guards/mfa.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import { SectionAccessService } from '../sections/section-access.service';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

@Controller('api/v1/pointage')
@UseGuards(JwtAuthGuard, MfaGuard, RolesGuard, TenantGuard)
export class PointageController {
  constructor(
    private readonly pointageService: PointageService,
    private readonly sectionAccess: SectionAccessService,
  ) {}

  @Get('historique')
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN)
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
    return this.pointageService.getHistorique(
      ecoleId,
      dateDebut,
      dateFin,
      allowedSectionIds,
      this.sectionAccess.isTeacher(req.user.roles),
    );
  }

  @Get()
  @Roles(
    Role.ENSEIGNANT,
    Role.ATSEM,
    Role.SURVEILLANT,
    Role.DIRECTEUR,
    Role.ADMIN,
  )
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
    return this.pointageService.getBySection(
      ecoleId,
      sectionId,
      date,
      allowedSectionIds,
    );
  }

  @Patch(':eleveId/arrivee')
  @Roles(
    Role.ENSEIGNANT,
    Role.ATSEM,
    Role.SURVEILLANT,
    Role.DIRECTEUR,
    Role.ADMIN,
  )
  @HttpCode(HttpStatus.OK)
  pointerArrivee(
    @CurrentEcole() ecoleId: string,
    @Param('eleveId') eleveId: string,
    @Request() req: AuthRequest,
    @Query('date') date: string,
    @Body() dto: PointageEventDto,
  ) {
    return this.pointageService.pointerArrivee(
      ecoleId,
      eleveId,
      date,
      {
        userId: req.user.userId,
        roles: req.user.roles,
      },
      dto?.occurredAt,
    );
  }

  @Patch(':eleveId/depart')
  @Roles(
    Role.ENSEIGNANT,
    Role.ATSEM,
    Role.SURVEILLANT,
    Role.DIRECTEUR,
    Role.ADMIN,
  )
  @HttpCode(HttpStatus.OK)
  pointerDepart(
    @CurrentEcole() ecoleId: string,
    @Param('eleveId') eleveId: string,
    @Request() req: AuthRequest,
    @Query('date') date: string,
    @Body() dto: PointageEventDto,
  ) {
    return this.pointageService.pointerDepart(
      ecoleId,
      eleveId,
      date,
      {
        userId: req.user.userId,
        roles: req.user.roles,
      },
      dto?.occurredAt,
    );
  }

  @Delete(':eleveId')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  reset(
    @CurrentEcole() ecoleId: string,
    @Param('eleveId') eleveId: string,
    @Query('date') date: string,
  ) {
    return this.pointageService.resetPointage(ecoleId, eleveId, date);
  }
}
