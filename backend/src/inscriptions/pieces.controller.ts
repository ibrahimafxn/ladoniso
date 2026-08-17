import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Request,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  MIMES_PIECE_ACCEPTES,
  PiecesService,
  TAILLE_MAX_PIECE_OCTETS,
} from './pieces.service';
import { RefuserPieceDto } from './dto/refuser-piece.dto';
import { RelancerDossiersDto } from './dto/relancer-dossiers.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

/**
 * Filtre de format appliqué AVANT la mise en mémoire du fichier.
 *
 * Le service revérifie de son côté : ce filtre protège le processus, la
 * vérification du service protège la donnée. Un contrôle qui ne vit que
 * dans le décorateur disparaît dès qu'un appelant interne court-circuite le
 * contrôleur.
 */
export const pieceFileFilter = (
  _: unknown,
  file: { mimetype: string },
  cb: (err: Error | null, accept: boolean) => void,
) => {
  if (!MIMES_PIECE_ACCEPTES.includes(file.mimetype)) {
    return cb(
      new BadRequestException(
        'Format accepté : photo (JPEG, PNG, WebP, HEIC) ou PDF.',
      ),
      false,
    );
  }
  cb(null, true);
};

export const OPTIONS_UPLOAD_PIECE = {
  fileFilter: pieceFileFilter,
  limits: { fileSize: TAILLE_MAX_PIECE_OCTETS, files: 1 },
};

/**
 * Pièces justificatives — instruction par la direction.
 *
 * Comme pour les dossiers, l'école vient TOUJOURS du JWT : ces routes sont
 * clés par identifiant de ressource, donc invisibles du `TenantGuard`, et
 * c'est le service qui refait l'assertion à chaque chargement.
 */
@Controller('api/v1/pieces')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class PiecesController {
  constructor(private readonly pieces: PiecesService) {}

  /**
   * GET /relances — dossiers incomplets, du plus ancien au plus récent.
   * C'est l'écran de travail quotidien : qui relancer, sur quelle pièce.
   */
  @Get('relances')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  relances(
    @CurrentEcole() ecoleId: string,
    @Query('anneeScol') anneeScol?: string,
  ) {
    return this.pieces.listeRelance(ecoleId, anneeScol);
  }

  /** POST /relances — trace une relance groupée sur les dossiers désignés. */
  @Post('relances')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  @HttpCode(HttpStatus.OK)
  marquerRelance(
    @CurrentEcole() ecoleId: string,
    @Body() dto: RelancerDossiersDto,
  ) {
    return this.pieces.marquerRelance(ecoleId, dto.dossierIds);
  }

  /** GET /dossier/:dossierId — pièces d'un dossier et verdict de complétude. */
  @Get('dossier/:dossierId')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  listerPourDossier(
    @CurrentEcole() ecoleId: string,
    @Param('dossierId') dossierId: string,
  ) {
    return this.pieces.listerPourDossier(ecoleId, dossierId);
  }

  /**
   * POST /dossier/:dossierId/generer — (re)génère le référentiel.
   *
   * Rattrape les dossiers antérieurs à cette fonctionnalité, ceux dont la
   * génération avait échoué, et l'ajout d'une personne habilitée après le
   * dépôt. Sans doublon : l'index unique tranche.
   */
  @Post('dossier/:dossierId/generer')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  @HttpCode(HttpStatus.OK)
  regenerer(
    @CurrentEcole() ecoleId: string,
    @Param('dossierId') dossierId: string,
  ) {
    return this.pieces.regenerer(ecoleId, dossierId);
  }

  /**
   * GET /:pieceId/fichier/:index/url — lien de consultation signé, valable
   * quelques minutes. Régénéré à chaque demande, jamais stocké.
   */
  @Get(':pieceId/fichier/:index/url')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  urlFichier(
    @CurrentEcole() ecoleId: string,
    @Param('pieceId') pieceId: string,
    @Param('index', ParseIntPipe) index: number,
  ) {
    return this.pieces.urlFichier(ecoleId, pieceId, index);
  }

  /** POST /:pieceId/fichier — dépôt au guichet (pièce apportée puis scannée). */
  @Post(':pieceId/fichier')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  @UseInterceptors(FileInterceptor('fichier', OPTIONS_UPLOAD_PIECE))
  @HttpCode(HttpStatus.OK)
  deposer(
    @CurrentEcole() ecoleId: string,
    @Param('pieceId') pieceId: string,
    @UploadedFile() fichier: Express.Multer.File,
    @Request() req: AuthRequest,
  ) {
    const acteur = req.user.email ?? req.user.userId;
    return this.pieces.deposerParDirection(ecoleId, pieceId, fichier, acteur);
  }

  /** POST /:pieceId/valider */
  @Post(':pieceId/valider')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  @HttpCode(HttpStatus.OK)
  valider(
    @CurrentEcole() ecoleId: string,
    @Param('pieceId') pieceId: string,
    @Request() req: AuthRequest,
  ) {
    const acteur = req.user.email ?? req.user.userId;
    return this.pieces.valider(ecoleId, pieceId, acteur);
  }

  /** POST /:pieceId/refuser — motif obligatoire, lu par la famille. */
  @Post(':pieceId/refuser')
  @Roles(Role.ADMIN, Role.DIRECTEUR)
  @HttpCode(HttpStatus.OK)
  refuser(
    @CurrentEcole() ecoleId: string,
    @Param('pieceId') pieceId: string,
    @Body() dto: RefuserPieceDto,
    @Request() req: AuthRequest,
  ) {
    const acteur = req.user.email ?? req.user.userId;
    return this.pieces.refuser(ecoleId, pieceId, dto.motif, acteur);
  }
}
