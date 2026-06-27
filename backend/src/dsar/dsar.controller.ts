import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Request,
  UseGuards,
} from '@nestjs/common';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Role } from '../common/enums/roles.enum';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import { DsarService } from './dsar.service';
import { TraiterDemandeDto } from './dto/traiter-demande.dto';

interface AuthRequest {
  user: { userId: string };
}

/**
 * File de traitement des demandes d'exercice de droits (DSAR) — US-SEC-04.
 * Réservée à la direction / DPO ; cloisonnée à l'école courante.
 */
@Controller(['api/v1/dsar', 'api/v2/dsar'])
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
@Roles(Role.DIRECTEUR, Role.ADMIN)
export class DsarController {
  constructor(private readonly dsar: DsarService) {}

  /** GET / — file de traitement (avec délais et retards). */
  @Get()
  liste(@CurrentEcole() ecoleId: string) {
    return this.dsar.listeFile(ecoleId);
  }

  /** PATCH /:id — clôture ou refus d'une demande. */
  @Patch(':id')
  traiter(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentEcole() ecoleId: string,
    @Body() dto: TraiterDemandeDto,
    @Request() req: AuthRequest,
  ) {
    return this.dsar.traiter(
      id,
      ecoleId,
      dto.statut,
      dto.reponse ?? '',
      req.user.userId,
    );
  }
}
