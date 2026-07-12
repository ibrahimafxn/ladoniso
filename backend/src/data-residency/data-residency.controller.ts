import { Controller, Get, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Role } from '../common/enums/roles.enum';
import { DataResidencyService } from './data-residency.service';

/**
 * Résidence & souveraineté des données (US-SEC-06).
 * Lecture réservée DISI / DPO (administrateurs) et pilotage national.
 * Pas de TenantGuard : décrit l'infrastructure du produit, pas une école.
 */
@Controller(['api/v1/data-residency', 'api/v2/data-residency'])
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(
  Role.DIRECTEUR,
  Role.ADMIN,
  Role.SUPER_ADMIN,
  Role.DISI,
  Role.SUPERVISEUR_MENA,
)
export class DataResidencyController {
  constructor(private readonly service: DataResidencyService) {}

  /** GET / — tableau de bord de résidence + synthèse de conformité. */
  @Get()
  getTableauBord() {
    return this.service.getTableauBord();
  }

  /** GET /attestation — attestation de résidence datée (exportable). */
  @Get('attestation')
  getAttestation() {
    return this.service.getAttestation();
  }
}
