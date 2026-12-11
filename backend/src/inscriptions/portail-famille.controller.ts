import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Request,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { DossiersService } from './dossiers.service';
import { DossierFamillePrefillService } from './dossier-famille-prefill.service';
import { DossierAutorisationsFamilleService } from './dossier-autorisations-famille.service';
import { OPTIONS_UPLOAD_PIECE } from './pieces.controller';
import { RattacherDossierDto } from './dto/rattacher-dossier.dto';
import { DeposerDossierDto } from './dto/deposer-dossier.dto';
import { DeposerFratrieDto } from './dto/deposer-fratrie.dto';
import { MettreAJourDossierDto } from './dto/mettre-a-jour-dossier.dto';
import { MajAutorisationsFamilleDto } from './dto/maj-autorisations-famille.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums/roles.enum';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

/**
 * Suivi du dossier d'inscription par la famille, depuis son compte.
 *
 * Le cloisonnement ne passe PAS par le `TenantGuard` : ces routes sont
 * indexées par identifiant de dossier, que le guard ne sait pas rattacher à
 * une école. C'est le lien explicite `dossier.comptesFamille` qui autorise,
 * et le service le revérifie à chaque chargement.
 */
@Controller('api/v1/portail-famille')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.PARENT)
export class PortailFamilleController {
  constructor(
    private readonly dossiers: DossiersService,
    private readonly depotFamille: DossierFamillePrefillService,
    private readonly autorisationsFamille: DossierAutorisationsFamilleService,
  ) {}

  /** GET /dossiers — les dossiers rattachés à ce compte. */
  @Get('dossiers')
  mesDossiers(@Request() req: AuthRequest) {
    return this.dossiers.mesDossiers(req.user.userId, req.user.ecoleId ?? '');
  }

  /**
   * Dépôt fratrie depuis une session parent.
   *
   * Le profil parent est lu une seule fois et sert de valeur par défaut aux
   * dossiers du lot ; chaque enfant garde toutefois ses corrections propres.
   */
  @Get('reinscription/:slug/enfants')
  enfantsReinscription(
    @Param('slug') slug: string,
    @Request() req: AuthRequest,
  ) {
    return this.dossiers.enfantsReinscription(slug, {
      userId: req.user.userId,
      ecoleId: req.user.ecoleId,
    });
  }

  @Post('reinscription/:slug/:eleveId')
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @HttpCode(HttpStatus.CREATED)
  deposerReinscription(
    @Param('slug') slug: string,
    @Param('eleveId') eleveId: string,
    @Body() dto: DeposerDossierDto,
    @Request() req: AuthRequest,
  ) {
    return this.depotFamille.deposer(
      slug,
      dto,
      { userId: req.user.userId, ecoleId: req.user.ecoleId },
      eleveId,
    );
  }

  @Post('dossiers/:slug/fratrie')
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @HttpCode(HttpStatus.CREATED)
  deposerFratrie(
    @Request() req: AuthRequest,
    @Param('slug') slug: string,
    @Body() dto: DeposerFratrieDto,
  ) {
    return this.depotFamille.deposerFratrie(slug, dto, {
      userId: req.user.userId,
      ecoleId: req.user.ecoleId,
    });
  }

  /**
   * Dépôt depuis une session parent : le profil du compte complète les champs
   * absents, puis le dossier en garde un snapshot administratif chiffré.
   */
  @Post('dossiers/:slug')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.CREATED)
  deposer(
    @Request() req: AuthRequest,
    @Param('slug') slug: string,
    @Body() dto: DeposerDossierDto,
  ) {
    return this.depotFamille.deposer(slug, dto, {
      userId: req.user.userId,
      ecoleId: req.user.ecoleId,
    });
  }

  /** GET /dossiers/:id — le dossier tel que la famille peut le voir. */
  @Get('dossiers/:id')
  detail(@Request() req: AuthRequest, @Param('id') id: string) {
    return this.dossiers.detailFamille(req.user.userId, id);
  }

  /** GET /dossiers/:id/completude — le même score que voit la direction. */
  @Get('dossiers/:id/completude')
  completude(@Request() req: AuthRequest, @Param('id') id: string) {
    return this.dossiers.completudeFamille(req.user.userId, id);
  }

  /**
   * GET /dossiers/:id/autorisations — uniquement les réponses de la famille.
   *
   * Cette projection séparée évite d'élargir le détail du dossier avec les
   * traces d'entretien réservées à la direction.
   */
  @Get('dossiers/:id/autorisations')
  autorisations(@Request() req: AuthRequest, @Param('id') id: string) {
    return this.autorisationsFamille.lire(req.user.userId, id);
  }

  /**
   * PATCH /dossiers/:id/autorisations — réponse explicite oui/non depuis le
   * compte parent. Le service garde l'auteur dans l'historique du dossier.
   */
  @Patch('dossiers/:id/autorisations')
  majAutorisations(
    @Request() req: AuthRequest,
    @Param('id') id: string,
    @Body() dto: MajAutorisationsFamilleDto,
  ) {
    const acteur = `Famille — ${req.user.email ?? req.user.userId}`;
    return this.autorisationsFamille.mettreAJour(
      req.user.userId,
      id,
      acteur,
      dto,
    );
  }

  /**
   * POST /dossiers/rattacher — « j'ai déjà déposé un dossier ».
   *
   * Preuve exigée : numéro de dossier + date de naissance de l'enfant, le
   * même couple que le suivi public.
   */
  @Post('dossiers/rattacher')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  rattacher(@Request() req: AuthRequest, @Body() dto: RattacherDossierDto) {
    return this.dossiers.rattacherAMonCompte(
      req.user.userId,
      req.user.ecoleId ?? '',
      dto.numeroDossier,
      dto.dateNaissance,
      `Famille — ${req.user.email ?? req.user.userId}`,
    );
  }

  /** PATCH /dossiers/:id — corrections de la famille. */
  @Patch('dossiers/:id')
  majDossier(
    @Request() req: AuthRequest,
    @Param('id') id: string,
    @Body() dto: MettreAJourDossierDto,
  ) {
    const acteur = `Famille — ${req.user.email ?? req.user.userId}`;
    return this.dossiers.majParFamille(req.user.userId, id, dto, acteur);
  }

  /** POST /dossiers/:id/justificatif-versement — preuve de paiement famille. */
  @Post('dossiers/:id/justificatif-versement')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('fichier', OPTIONS_UPLOAD_PIECE))
  @HttpCode(HttpStatus.OK)
  ajouterJustificatif(
    @Request() req: AuthRequest,
    @Param('id') id: string,
    @UploadedFile() fichier: Express.Multer.File,
  ) {
    return this.dossiers.ajouterJustificatifVersement(
      req.user.userId,
      id,
      fichier,
    );
  }
}
