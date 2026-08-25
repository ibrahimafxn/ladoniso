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
import { OPTIONS_UPLOAD_PIECE } from './pieces.controller';
import { RattacherDossierDto } from './dto/rattacher-dossier.dto';
import { DeposerDossierDto } from './dto/deposer-dossier.dto';
import { DeposerFratrieDto } from './dto/deposer-fratrie.dto';
import { MettreAJourDossierDto } from './dto/mettre-a-jour-dossier.dto';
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
 *
 * Aucune de ces routes ne touche à l'élève : tant que la direction n'a pas
 * inscrit l'enfant, il n'y a pas d'élève et le compte n'est rattaché à
 * personne.
 */
@Controller('api/v1/portail-famille')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.PARENT)
export class PortailFamilleController {
  constructor(private readonly dossiers: DossiersService) {}

  /** GET /dossiers — les dossiers rattachés à ce compte. */
  @Get('dossiers')
  mesDossiers(@Request() req: AuthRequest) {
    return this.dossiers.mesDossiers(req.user.userId, req.user.ecoleId ?? '');
  }

  /**
   * POST /dossiers/:slug — dépôt depuis une session parent.
   *
   * Double de la route publique, à une différence près : le dossier créé est
   * rattaché au compte d'emblée. Sans elle, un parent connecté déposait un
   * dossier anonyme qu'il devait ensuite rattacher à la main, avec un numéro
   * qu'il n'avait pas encore reçu.
   */
  /**
   * Dépôt familial : le body contient les enfants, jamais l'identifiant de
   * fratrie. Celui-ci est construit par DossiersService.
   */
  @Post('dossiers/:slug/fratrie')
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @HttpCode(HttpStatus.CREATED)
  deposerFratrie(
    @Request() req: AuthRequest,
    @Param('slug') slug: string,
    @Body() dto: DeposerFratrieDto,
  ) {
    return this.dossiers.deposerFratrie(slug, dto, {
      userId: req.user.userId,
      ecoleId: req.user.ecoleId,
    });
  }

  @Post('dossiers/:slug')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.CREATED)
  deposer(
    @Request() req: AuthRequest,
    @Param('slug') slug: string,
    @Body() dto: DeposerDossierDto,
  ) {
    return this.dossiers.deposer(slug, dto, {
      userId: req.user.userId,
      ecoleId: req.user.ecoleId,
    });
  }

  /** GET /dossiers/:id — le dossier tel que la famille peut le voir. */
  @Get('dossiers/:id')
  detail(@Request() req: AuthRequest, @Param('id') id: string) {
    return this.dossiers.detailFamille(req.user.userId, id);
  }

  /**
   * GET /dossiers/:id/completude — le MÊME score que voit la direction.
   *
   * C'est ce partage qui rend le dossier lisible par la famille : elle voit
   * ce qui manque, dans le même ordre, et ce qui bloque.
   */
  @Get('dossiers/:id/completude')
  completude(@Request() req: AuthRequest, @Param('id') id: string) {
    return this.dossiers.completudeFamille(req.user.userId, id);
  }

  /**
   * POST /dossiers/rattacher — « j'ai déjà déposé un dossier ».
   *
   * Preuve exigée : numéro de dossier + date de naissance de l'enfant, le
   * même couple que le suivi public. La limite basse rend le balayage de
   * numéros impraticable — c'est elle qui protège les dossiers d'autrui.
   */
  @Post('dossiers/rattacher')
  /*
   * Limite basse et volontairement plus stricte que le suivi public : ce
   * geste ne se contente pas de lire un avancement, il ouvre durablement le
   * dossier — coordonnées comprises — au compte qui le réussit. Les échecs
   * sont journalisés par l'intercepteur d'audit, un balayage se voit donc.
   */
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

  /**
   * PATCH /dossiers/:id — corrections de la famille.
   *
   * Le service filtre par liste blanche : niveau demandé, formule horaire,
   * décision, entretien et versement ne sont pas amendables ici, quoi que le
   * client envoie.
   */
  @Patch('dossiers/:id')
  majDossier(
    @Request() req: AuthRequest,
    @Param('id') id: string,
    @Body() dto: MettreAJourDossierDto,
  ) {
    const acteur = `Famille — ${req.user.email ?? req.user.userId}`;
    return this.dossiers.majParFamille(req.user.userId, id, dto, acteur);
  }

  /**
   * POST /dossiers/:id/justificatif-versement — dépôt d'une preuve de paiement.
   *
   * Reçoit le fichier en multipart/form-data (champ `fichier`).
   * Limité à 5 tentatives par minute pour décourager le bourrage de boîtes
   * MinIO. Le service fait la vérification d'accès et le plafond de 5 fichiers.
   */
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
