import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Role } from '../common/enums/roles.enum';
import { EwsService } from './ews.service';

/**
 * EWS — Système d'alerte précoce du décrochage (US-IA-11).
 * Lecture réservée à la direction d'établissement et à l'encadrement.
 * TenantGuard : l'évaluation est strictement cloisonnée à l'école courante.
 */
@Controller(['api/v1/ews', 'api/v2/ews'])
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class EwsController {
  constructor(private readonly ews: EwsService) {}

  /** GET /ecole?anneeScol= — scores de risque de l'école courante. */
  @Get('ecole')
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.ENSEIGNANT)
  evaluerEcole(
    @CurrentEcole() ecoleId: string,
    @Query('anneeScol') anneeScol: string,
  ) {
    return this.ews.evaluerEcole(ecoleId, anneeScol);
  }

  /**
   * GET /dob-connect?anneeScol= — payload d'interopérabilité DOB Connect
   * (secondaire, élèves à risque, pseudonymisé). Réservé à la direction/admin.
   */
  @Get('dob-connect')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  dobConnect(
    @CurrentEcole() ecoleId: string,
    @Query('anneeScol') anneeScol: string,
  ) {
    return this.ews.buildDobConnectPayload(ecoleId, anneeScol);
  }
}
