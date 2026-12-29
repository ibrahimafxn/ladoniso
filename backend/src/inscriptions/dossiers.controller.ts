import { RelancesPaiementDto } from './dto/relances-paiement.dto';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Request,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import type { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { Types } from 'mongoose';
import { DossiersService } from './dossiers.service';
import { RelancesInscriptionService } from './relances-inscription.service';
import { PiecesService } from './pieces.service';
import { OPTIONS_UPLOAD_PIECE } from './pieces.controller';
import { DeposerDossierDto } from './dto/deposer-dossier.dto';
import { ChangerStatutDossierDto } from './dto/changer-statut-dossier.dto';
import { InscrireDossierDto } from './dto/inscrire-dossier.dto';
import { EnregistrerEntretienDto } from './dto/enregistrer-entretien.dto';
import {
  EnregistrerVersementDto,
  RefuserJustificatifDto,
} from './dto/enregistrer-versement.dto';
import { EnvoyerIdentifiantsDto } from './dto/envoyer-identifiants.dto';
import { MettreAJourDossierDto } from './dto/mettre-a-jour-dossier.dto';
import { DefinirCampagneDto } from './dto/definir-campagne.dto';
import { ConfirmerSuppressionDossierDto } from './dto/confirmer-suppression-dossier.dto';
import type { StatutDossier, TypeDemande } from './dossier-scolarite.schema';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

/**
 * Instruction des dossiers par la direction.
 *
 * L'école provient TOUJOURS du JWT via `@CurrentEcole`, jamais du client :
 * les routes indexées par identifiant de ressource sont invisibles du
 * `TenantGuard`, et c'est le service qui refait l'assertion à chaque
 * chargement de dossier.
 */
@Controller('api/v1/dossiers')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class DossiersController {
  constructor(
    private readonly dossiers: DossiersService,
    private readonly relances: RelancesInscriptionService,
  ) {}

  @Post('rentree/:annee')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  @HttpCode(HttpStatus.OK)
  rentree(
    @CurrentEcole() ecoleId: string,
    @Param('annee') annee: string,
    @Request() req: AuthRequest,
  ) {
    return this.dossiers.rentree(ecoleId, annee, req.user.userId);
  }

  /** GET / — dossiers de l'école, résumés seuls (aucun déchiffrement). */
  @Get()
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  lister(
    @CurrentEcole() ecoleId: string,
    @Query('statut') statut?: StatutDossier,
    @Query('anneeScol') anneeScol?: string,
    @Query('typeDemande') typeDemande?: TypeDemande,
  ) {
    return this.dossiers.lister(ecoleId, { statut, anneeScol, typeDemande });
  }

  /**
   * GET /campagne — campagnes de l'école, y compris aucune.
   *
   * L'écran de direction doit partir de l'état RÉEL du portail : sans cette
   * lecture, il affichait un état par défaut (fermé) qu'un simple
   * enregistrement suffisait à rendre vrai.
   *
   * DÉCLARÉE AVANT `GET /:id` : Nest résout dans l'ordre, et le
   * paramètre avalerait sinon le littéral « campagne ».
   */
  @Get('campagne')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  listerCampagnes(@CurrentEcole() ecoleId: string) {
    return this.dossiers.campagnes(ecoleId);
  }

  /**
   * GET /par-eleve/:eleveId — le dossier d'un élève, ou `null`.
   *
   * DÉCLARÉE AVANT `GET /:id` : Nest résout dans l'ordre, et le paramètre
   * avalerait sinon le littéral « par-eleve ».
   */
  @Get('par-eleve/:eleveId')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  dossierDeLEleve(
    @CurrentEcole() ecoleId: string,
    @Param('eleveId') eleveId: string,
  ) {
    return this.dossiers.dossierDeLEleve(ecoleId, eleveId);
  }

  /** GET /:id — dossier complet, déchiffré pour instruction. */
  @Get(':id')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  detail(@CurrentEcole() ecoleId: string, @Param('id') id: string) {
    return this.dossiers.detail(ecoleId, id);
  }

  /**
   * DELETE /:id — suppression définitive après ressaisie du mot de passe.
   */
  @Delete(':id')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  @HttpCode(HttpStatus.OK)
  supprimerDefinitivement(
    @CurrentEcole() ecoleId: string,
    @Param('id') id: string,
    @Body() dto: ConfirmerSuppressionDossierDto,
    @Request() req: AuthRequest,
  ) {
    const acteur = req.user.email ?? req.user.userId;
    return this.dossiers.supprimerDefinitivement(
      ecoleId,
      id,
      acteur,
      req.user.userId,
      dto.password,
    );
  }

  /**
   * PATCH /:id/fiche — correction du dossier par la direction.
   *
   * Le dépôt en ligne arrive avec les fautes d'une saisie faite au téléphone.
   * Sans cette route, la direction instruisait ce qu'elle voyait sans pouvoir
   * y toucher, et l'erreur se propageait jusqu'à la fiche élève.
   */
  @Patch(':id/fiche')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  mettreAJourFiche(
    @CurrentEcole() ecoleId: string,
    @Param('id') id: string,
    @Body() dto: MettreAJourDossierDto,
    @Request() req: AuthRequest,
  ) {
    const acteur = req.user.email ?? req.user.userId;
    return this.dossiers.mettreAJourFiche(ecoleId, id, acteur, dto);
  }

  /** POST /:id/statut — transition d'état contrôlée par la table. */
  @Post(':id/statut')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  @HttpCode(HttpStatus.OK)
  changerStatut(
    @CurrentEcole() ecoleId: string,
    @Param('id') id: string,
    @Body() dto: ChangerStatutDossierDto,
    @Request() req: AuthRequest,
  ) {
    const acteur = req.user.email ?? req.user.userId;
    return this.dossiers.changerStatut(
      ecoleId,
      id,
      dto.statut,
      acteur,
      dto.motif,
    );
  }

  /**
   * POST /:id/entretien — consentements, santé et engagement recueillis en
   * présence de la famille.
   *
   * Seule porte d'entrée de ces données depuis qu'elles ont quitté la fiche
   * en ligne, et prérequis bloquant de l'inscription.
   */
  @Post(':id/entretien')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  @HttpCode(HttpStatus.OK)
  enregistrerEntretien(
    @CurrentEcole() ecoleId: string,
    @Param('id') id: string,
    @Body() dto: EnregistrerEntretienDto,
    @Request() req: AuthRequest,
  ) {
    const acteur = req.user.email ?? req.user.userId;
    return this.dossiers.enregistrerEntretien(ecoleId, id, acteur, dto);
  }

  /**
   * POST /:id/versement — encaissement du premier versement des frais.
   *
   * Réservé à la direction : la famille ne déclare pas son propre paiement.
   * Un premier versement validé, même partiel, autorise l’admission.
   */
  @Post(':id/versement')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  @HttpCode(HttpStatus.OK)
  enregistrerVersement(
    @CurrentEcole() ecoleId: string,
    @Param('id') id: string,
    @Body() dto: EnregistrerVersementDto,
    @Request() req: AuthRequest,
  ) {
    const acteur = req.user.email ?? req.user.userId;
    return this.dossiers.enregistrerVersement(ecoleId, id, dto, acteur);
  }

  @Post(':id/justificatifs/:index/refus')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  @HttpCode(HttpStatus.OK)
  refuserJustificatif(
    @CurrentEcole() ecoleId: string,
    @Param('id') id: string,
    @Param('index', ParseIntPipe) index: number,
    @Body() dto: RefuserJustificatifDto,
    @Request() req: AuthRequest,
  ) {
    return this.dossiers.refuserJustificatif(
      ecoleId,
      id,
      index,
      dto.motif,
      req.user.email ?? req.user.userId,
    );
  }

  /**
   * GET /:id/justificatifs/:index/url — lien de consultation d'une preuve de
   * paiement déposée par la famille.
   *
   * Rendu signé et court : le chemin de stockage ne quitte jamais le serveur.
   */
  @Get(':id/justificatifs/:index/url')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  urlJustificatif(
    @CurrentEcole() ecoleId: string,
    @Param('id') id: string,
    @Param('index', ParseIntPipe) index: number,
  ) {
    return this.dossiers.urlJustificatif(ecoleId, id, index);
  }

  /**
   * GET /:id/justificatifs/:index — proxy : stream le fichier à travers
   * l'API pour éviter les problèmes d'URL signée / bucket public.
   */
  @Get(':id/justificatifs/:index')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  async streamJustificatif(
    @CurrentEcole() ecoleId: string,
    @Param('id') id: string,
    @Param('index', ParseIntPipe) index: number,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { stream, mimeType, nom } = await this.dossiers.streamJustificatif(
      ecoleId,
      id,
      index,
    );
    const nomEncode = encodeURIComponent(nom);
    res.set({
      'Content-Type': mimeType,
      'Content-Disposition': `inline; filename="${nomEncode}"; filename*=UTF-8''${nomEncode}`,
      'Cache-Control': 'private, max-age=300',
    });
    return new StreamableFile(stream);
  }

  /**
   * POST /:id/comptes-parents/identifiants — envoie leurs accès aux parents.
   *
   * Le mot de passe provisoire n'est stocké nulle part : l'écran le renvoie
   * pour l'expédier. Le service vérifie que chaque adresse appartient bien à
   * un parent de cet enfant.
   */
  @Post(':id/comptes-parents/identifiants')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  @HttpCode(HttpStatus.OK)
  envoyerIdentifiants(
    @CurrentEcole() ecoleId: string,
    @Param('id') id: string,
    @Body() dto: EnvoyerIdentifiantsDto,
  ) {
    return this.dossiers.envoyerIdentifiantsParents(
      ecoleId,
      id,
      dto.destinataires,
    );
  }

  /** POST /:id/inscrire — crée/rattache l'élève, l'affecte, passe à INSCRIT. */
  @Post(':id/inscrire')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  @HttpCode(HttpStatus.OK)
  inscrire(
    @CurrentEcole() ecoleId: string,
    @Param('id') id: string,
    @Body() dto: InscrireDossierDto,
    @Request() req: AuthRequest,
  ) {
    const acteur = req.user.userId;
    return this.dossiers.inscrireDepuisDossier(
      ecoleId,
      id,
      acteur,
      dto.sectionId,
      dto.niveauDemande,
      dto.forcerDossierIncomplet,
    );
  }

  /** POST /campagne — ouvre, ferme ou reconfigure la campagne d'une année. */
  /**
   * POST /relances-paiement — relance immédiate, sans attendre le lundi.
   *
   * Le cron hebdomadaire fait le travail de fond ; ce bouton existe pour la
   * direction qui vient d'ouvrir sa liste et veut agir tout de suite — et
   * pour rejouer une passe qu'un incident aurait interrompue. Un cron qu'on
   * ne peut pas déclencher à la main est un cron qu'on ne peut pas déboguer.
   */
  @Post('relances-paiement')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  @HttpCode(HttpStatus.OK)
  relancerPaiements(
    @CurrentEcole() ecoleId: string,
    @Body() dto: RelancesPaiementDto = {},
  ) {
    return this.relances.relancerEcole(new Types.ObjectId(ecoleId), dto);
  }

  @Post('campagne')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  @HttpCode(HttpStatus.OK)
  definirCampagne(
    @CurrentEcole() ecoleId: string,
    @Body() dto: DefinirCampagneDto,
  ) {
    const { anneeScol, ...patch } = dto;
    return this.dossiers.definirCampagne(ecoleId, anneeScol, patch);
  }
}

/**
 * Portail public : dépôt et suivi, sans authentification.
 *
 * Le throttler global est dimensionné pour une SPA authentifiée
 * (600 req/min/IP) : bien trop permissif pour des routes anonymes dont
 * l'une CRÉE des documents. Chaque route porte donc sa propre limite,
 * gardée par `dossiers.throttle.spec.ts`.
 */
@Controller('api/v1/dossiers-public')
export class DossiersPublicController {
  constructor(
    private readonly dossiers: DossiersService,
    private readonly pieces: PiecesService,
  ) {}

  /**
   * GET /:slug/campagne — année et périmètre de la campagne en cours.
   * Le formulaire l'interroge avant toute saisie : sans l'année, aucune
   * règle de niveau n'est évaluable. Lecture non sensible, mais bornée.
   */
  @Get(':slug/campagne')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  campagne(@Param('slug') slug: string) {
    return this.dossiers.campagnePublique(slug);
  }

  /**
   * POST /:slug — dépôt d'un dossier d'inscription ou de réinscription.
   *
   * Une famille remplit un dossier, pas cent : 5 par minute laisse la
   * place aux reprises légitimes sur réseau instable tout en fermant le
   * remplissage massif de la base.
   */
  @Post(':slug')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.CREATED)
  deposer(@Param('slug') slug: string, @Body() dto: DeposerDossierDto) {
    return this.dossiers.deposer(slug, dto);
  }

  /**
   * GET /:slug/suivi — avancement d'un dossier. Le numéro seul ne suffit
   * pas : la date de naissance de l'enfant est exigée, ce qui interdit
   * l'énumération des dossiers d'autrui. La limite basse rend en outre le
   * balayage de dates de naissance impraticable.
   */
  @Get(':slug/suivi')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  suivre(
    @Param('slug') slug: string,
    @Query('numeroDossier') numeroDossier: string,
    @Query('dateNaissance') dateNaissance: string,
  ) {
    return this.dossiers.suivre(slug, numeroDossier, dateNaissance);
  }

  /**
   * POST /:slug/pieces/:pieceId — dépôt d'une pièce par la famille, sans
   * compte.
   *
   * L'autorisation repose sur le MÊME couple que le suivi (numéro de dossier
   * + date de naissance), et la pièce doit appartenir à ce dossier :
   * connaître un identifiant de pièce ne donne donc aucun accès. La limite
   * est plus haute qu'au dépôt du dossier — un dossier complet représente
   * une dizaine de fichiers, souvent repris plusieurs fois depuis un
   * téléphone.
   */
  @Post(':slug/pieces/:pieceId')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('fichier', OPTIONS_UPLOAD_PIECE))
  @HttpCode(HttpStatus.OK)
  deposerPiece(
    @Param('slug') slug: string,
    @Param('pieceId') pieceId: string,
    @Body() body: { numeroDossier?: string; dateNaissance?: string },
    @UploadedFile() fichier: Express.Multer.File,
  ) {
    return this.pieces.deposerParParent(
      slug,
      pieceId,
      {
        numeroDossier: body?.numeroDossier,
        dateNaissance: body?.dateNaissance,
      },
      fichier,
    );
  }
}
