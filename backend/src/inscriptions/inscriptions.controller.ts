import { TransfertClasseDto } from './dto/transfert-classe.dto';
import { GoneException } from '@nestjs/common';
import {
  Controller,
  Get,
  Post,
  Put,
  Body,
  Param,
  Query,
  Request,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { InscriptionsService } from './inscriptions.service';
import { InscrireEleveDto } from './dto/inscrire-eleve.dto';
import { ClotureAnneeDto } from './dto/cloture-annee.dto';
import { CreateReinscriptionDto } from './dto/create-reinscription.dto';
import { ValiderReinscriptionDto } from './dto/valider-reinscription.dto';
import { RejeterReinscriptionDto } from './dto/rejeter-reinscription.dto';
import type { ReinscriptionStatut } from './reinscription.schema';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

@Controller('api/v1/inscriptions')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class InscriptionsController {
  constructor(private readonly inscriptionsService: InscriptionsService) {}

  /** POST / — inscrire un élève dans une section */
  @Post()
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  inscrire(@CurrentEcole() ecoleId: string, @Body() dto: InscrireEleveDto) {
    return this.inscriptionsService.inscrire(ecoleId, dto);
  }

  /** PUT /:eleveId/section — changer de section */
  @Put(':eleveId/section')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  changerSection(
    @CurrentEcole() ecoleId: string,
    @Param('eleveId') eleveId: string,
    @Body() dto: TransfertClasseDto,
    @Request() req: AuthRequest,
  ) {
    return this.inscriptionsService.changerSection(
      ecoleId,
      eleveId,
      dto,
      req.user,
    );
  }

  @Get(':eleveId/transferts')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  historiqueTransferts(
    @CurrentEcole() ecoleId: string,
    @Param('eleveId') eleveId: string,
  ) {
    return this.inscriptionsService.historiqueTransferts(ecoleId, eleveId);
  }

  /**
   * POST /cloture-annee — protocole complet de clôture d'année scolaire.
   * L'école est TOUJOURS celle du JWT (cloisonnement) ; le champ `ecoleId`
   * du body n'est accepté que pour compatibilité et vérifié par TenantGuard.
   * Réservé à la direction (RG-EDU-06 : action direction/admin auditée).
   */
  @Post('cloture-annee')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  @HttpCode(HttpStatus.OK)
  clotureAnnee(@CurrentEcole() ecoleId: string, @Body() dto: ClotureAnneeDto) {
    return this.inscriptionsService.clotureAnnee(ecoleId, dto);
  }

  /** GET /reinscriptions — dossiers de réinscription de l'école (résumés + compteurs). */
  @Get('reinscriptions')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  listerReinscriptions(
    @CurrentEcole() ecoleId: string,
    @Query('statut') statut?: ReinscriptionStatut,
    @Query('anneeScol') anneeScol?: string,
  ) {
    return this.inscriptionsService.listerReinscriptions(ecoleId, {
      statut,
      anneeScol,
    });
  }

  /** GET /reinscriptions/:id — dossier complet déchiffré pour instruction. */
  @Get('reinscriptions/:id')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  detailReinscription(
    @CurrentEcole() ecoleId: string,
    @Param('id') id: string,
  ) {
    return this.inscriptionsService.detailReinscription(ecoleId, id);
  }

  /**
   * POST /reinscriptions/:id/valider — valide le dossier puis affecte
   * automatiquement l'élève à sa classe (cloisonnement école respecté).
   */
  @Post('reinscriptions/:id/valider')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  @HttpCode(HttpStatus.OK)
  validerReinscription(
    @CurrentEcole() ecoleId: string,
    @Param('id') id: string,
    @Body() dto: ValiderReinscriptionDto,
    @Request() req: AuthRequest,
  ) {
    const validateur = req.user.email ?? req.user.userId;
    return this.inscriptionsService.validerReinscription(
      ecoleId,
      id,
      validateur,
      dto,
    );
  }

  /** POST /reinscriptions/:id/rejeter — rejette le dossier avec motif. */
  @Post('reinscriptions/:id/rejeter')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  @HttpCode(HttpStatus.OK)
  rejeterReinscription(
    @CurrentEcole() ecoleId: string,
    @Param('id') id: string,
    @Body() dto: RejeterReinscriptionDto,
    @Request() req: AuthRequest,
  ) {
    const validateur = req.user.email ?? req.user.userId;
    return this.inscriptionsService.rejeterReinscription(
      ecoleId,
      id,
      validateur,
      dto.motif,
    );
  }
}

@Controller('api/v1/reinscriptions-public')
export class ReinscriptionsPublicController {
  constructor(private readonly inscriptionsService: InscriptionsService) {}

  /**
   * GET /:slug/ping — permet au formulaire public de vérifier le portail
   * et de connaître l'année de la campagne. L'année provient de la
   * configuration de l'école, plus d'une constante figée.
   */
  @Get(':slug/ping')
  async ping(@Param('slug') slug: string) {
    const anneeScol =
      await this.inscriptionsService.anneeScolaireDuPortail(slug);
    return { slug, anneeScol };
  }

  /** POST /:slug — dépôt public d'un dossier de réinscription. */
  @Post(':slug')
  @HttpCode(HttpStatus.CREATED)
  deposer(@Param('slug') slug: string, @Body() dto: CreateReinscriptionDto) {
    void dto;
    throw new GoneException({
      message:
        'Ce formulaire anonyme a été remplacé. Connectez-vous au portail famille de votre école pour inscrire ou réinscrire un enfant.',
      familyLoginPath: `/login/${encodeURIComponent(slug)}?audience=family`,
    });
  }
}
