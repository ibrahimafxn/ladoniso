import { Controller, Get, Query, Request, UseGuards } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

@Controller(['api/v1/dashboard', 'api/v2/dashboard'])
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  /** GET /compteurs — élèves actifs, messages non lus (de l'utilisateur courant) */
  @Get('compteurs')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  getCompteurs(@CurrentEcole() ecoleId: string, @Request() req: AuthRequest) {
    return this.dashboardService.getCompteurs(ecoleId, req.user.userId);
  }

  /** GET /presences — taux de présence pour une date */
  @Get('presences')
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN)
  getPresencesJour(
    @CurrentEcole() ecoleId: string,
    @Query('date') date: string,
  ) {
    return this.dashboardService.getPresencesJour(ecoleId, date);
  }

  /** GET /acquis — synthèse acquis école */
  @Get('acquis')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  getSyntheseAcquis(
    @CurrentEcole() ecoleId: string,
    @Query('periode') periode: string,
  ) {
    return this.dashboardService.getSyntheseAcquis(ecoleId, periode);
  }

  /** GET /integrite-effectifs — réconciliation effectifs ↔ répartition par section */
  @Get('integrite-effectifs')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  getIntegriteEffectifs(
    @CurrentEcole() ecoleId: string,
    @Query('anneeScol') anneeScol: string,
  ) {
    return this.dashboardService.verifyEffectifsIntegrity(ecoleId, anneeScol);
  }

  /** GET /vue-ensemble — tableau de bord directeur */
  @Get('vue-ensemble')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  getVueEnsemble(
    @CurrentEcole() ecoleId: string,
    @Query('periode') periode: string,
    @Request() req: AuthRequest,
  ) {
    return this.dashboardService.getVueEnsemble(
      ecoleId,
      periode,
      req.user.userId,
    );
  }
}
