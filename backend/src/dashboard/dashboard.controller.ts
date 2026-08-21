import { Controller, Get, Query, Request, UseGuards } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentTenant } from '../auth/decorators/current-tenant.decorator';
import { Role } from '../common/enums/roles.enum';
import { TenantContext } from '../common/tenant-context';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

@Controller(['api/v1/dashboard', 'api/v2/dashboard'])
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  /** GET /compteurs — élèves actifs, messages non lus (de l'utilisateur courant) */
  @Get('compteurs')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  getCompteurs(
    @CurrentTenant() tenant: TenantContext,
    @Request() req: AuthRequest,
  ) {
    return this.dashboardService.getCompteurs(
      tenant.requireEcoleId(),
      req.user.userId,
    );
  }

  /** GET /presences — taux de présence pour une date */
  @Get('presences')
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN)
  getPresencesJour(
    @CurrentTenant() tenant: TenantContext,
    @Query('date') date: string,
  ) {
    return this.dashboardService.getPresencesJour(
      tenant.requireEcoleId(),
      date,
    );
  }

  /** GET /acquis — synthèse acquis école */
  @Get('acquis')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  getSyntheseAcquis(
    @CurrentTenant() tenant: TenantContext,
    @Query('periode') periode: string,
  ) {
    return this.dashboardService.getSyntheseAcquis(
      tenant.requireEcoleId(),
      periode,
    );
  }

  /** GET /integrite-effectifs — réconciliation effectifs ↔ répartition par section */
  @Get('integrite-effectifs')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  getIntegriteEffectifs(
    @CurrentTenant() tenant: TenantContext,
    @Query('anneeScol') anneeScol: string,
  ) {
    return this.dashboardService.verifyEffectifsIntegrity(
      tenant.requireEcoleId(),
      anneeScol,
    );
  }

  /** GET /vue-ensemble — tableau de bord directeur */
  @Get('vue-ensemble')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  getVueEnsemble(
    @CurrentTenant() tenant: TenantContext,
    @Query('periode') periode: string,
    @Request() req: AuthRequest,
  ) {
    return this.dashboardService.getVueEnsemble(
      tenant.requireEcoleId(),
      periode,
      req.user.userId,
    );
  }
}
