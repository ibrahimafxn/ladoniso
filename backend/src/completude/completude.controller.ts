import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import { IsString, MaxLength } from 'class-validator';
import { CompletudeService } from './completude.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

export class RienASignalerDto {
  @IsString()
  @MaxLength(64)
  code: string;
}

/**
 * Complétude des dossiers élèves.
 *
 * Réservée à la direction : c'est un outil de pilotage interne, et la liste
 * des manques d'un enfant n'a rien à faire devant une famille.
 *
 * L'école vient du jeton, jamais du client — les routes indexées par
 * identifiant de ressource sont invisibles du `TenantGuard`, et le service
 * refait l'assertion à chaque chargement.
 */
@Controller('api/v1/completude')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class CompletudeController {
  constructor(private readonly completude: CompletudeService) {}

  /**
   * GET /ecole — combien de dossiers sont tenus, et lesquels ne le sont pas.
   *
   * DÉCLARÉE AVANT `GET /:eleveId` : Nest résout dans l'ordre, et le
   * paramètre avalerait sinon le littéral « ecole ».
   */
  @Get('ecole')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  agregat(@CurrentEcole() ecoleId: string) {
    return this.completude.agregatEcole(ecoleId);
  }

  /**
   * GET /dossier/:dossierId — complétude avant l'admission.
   *
   * Bascule d'elle-même sur la fiche élève dès que le dossier est inscrit :
   * un seul score suit l'enfant.
   */
  @Get('dossier/:dossierId')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  pourDossier(
    @CurrentEcole() ecoleId: string,
    @Param('dossierId') dossierId: string,
  ) {
    return this.completude.pourDossier(ecoleId, dossierId);
  }

  /** GET /:eleveId — score, domaines et ce qu'il reste à faire. */
  @Get(':eleveId')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  pourEleve(
    @CurrentEcole() ecoleId: string,
    @Param('eleveId') eleveId: string,
  ) {
    return this.completude.pourEleve(ecoleId, eleveId);
  }

  /**
   * POST /:eleveId/rien-a-signaler — « aucune allergie connue ».
   *
   * Une affirmation de la direction, horodatée et signée : c'est ce qui
   * distingue une absence vérifiée d'une case jamais ouverte.
   */
  @Post(':eleveId/rien-a-signaler')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  @HttpCode(HttpStatus.OK)
  marquer(
    @CurrentEcole() ecoleId: string,
    @Param('eleveId') eleveId: string,
    @Body() dto: RienASignalerDto,
    @Request() req: AuthRequest,
  ) {
    const acteur = req.user.email ?? req.user.userId;
    return this.completude.marquerRienASignaler(
      ecoleId,
      eleveId,
      dto.code,
      acteur,
    );
  }

  /** DELETE /:eleveId/rien-a-signaler/:code — la direction se ravise. */
  @Delete(':eleveId/rien-a-signaler/:code')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  retirer(
    @CurrentEcole() ecoleId: string,
    @Param('eleveId') eleveId: string,
    @Param('code') code: string,
  ) {
    return this.completude.retirerRienASignaler(ecoleId, eleveId, code);
  }
}
