import {
  Controller,
  Get,
  NotFoundException,
  Param,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Role } from '../common/enums/roles.enum';
import { RegistreIaService } from './registre-ia.service';

/**
 * Registre IA & transparence algorithmique (US-SEC-05).
 * Pas de TenantGuard : le registre décrit les algorithmes du produit, pas
 * des données d'une école — il est commun à tous les tenants.
 */
@Controller(['api/v1/registre-ia', 'api/v2/registre-ia'])
@UseGuards(JwtAuthGuard, RolesGuard)
export class RegistreIaController {
  constructor(private readonly registre: RegistreIaService) {}

  /** GET / — registre complet (DPO / administrateurs). */
  @Get()
  @Roles(Role.ADMIN, Role.SUPER_ADMIN, Role.DIRECTEUR, Role.SUPERVISEUR_MENA)
  getRegistre() {
    return this.registre.getRegistre();
  }

  /** GET /:id — notice de transparence d'un traitement (vue utilisateur). */
  @Get(':id')
  @Roles(
    Role.ADMIN,
    Role.SUPER_ADMIN,
    Role.DIRECTEUR,
    Role.ENSEIGNANT,
    Role.PARENT,
  )
  getFiche(@Param('id') id: string) {
    const fiche = this.registre.getFiche(id);
    if (!fiche) throw new NotFoundException('Traitement IA inconnu.');
    return fiche;
  }
}
