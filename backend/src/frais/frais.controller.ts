import { DashboardFraisDto } from './dto/dashboard-frais.dto';
import { GrilleEcoleDto } from './dto/grille-ecole.dto';
import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
  Res,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums/roles.enum';
import { FraisService } from './frais.service';
import { RappelsService } from './rappels.service';
import { CreateFraisDto } from './dto/create-frais.dto';
import { CreatePaiementDto } from './dto/create-paiement.dto';
import { CreerGrilleLadonisoDto } from './dto/creer-grille-ladoniso.dto';
import { CreateFoyerDto } from './dto/create-foyer.dto';
import { GenererEngagementFinancierDto } from './dto/generer-engagement-financier.dto';

interface JwtUser {
  userId: string;
  ecoleId: string;
}

@Controller('api/v1/frais')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class FraisController {
  constructor(
    private fraisService: FraisService,
    private rappelsService: RappelsService,
  ) {}

  // ── Grille tarifaire / foyers / engagements ───────────────────────────

  @Get('grilles/edition')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  editionGrille(
    @Request() req: { user: JwtUser },
    @Query('anneeScol') anneeScol: string,
    @Query('version') version?: string,
  ) {
    return this.fraisService.editionGrille(
      req.user.ecoleId,
      anneeScol,
      version,
    );
  }

  @Post('grilles')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  enregistrerGrille(
    @Request() req: { user: JwtUser },
    @Body() dto: GrilleEcoleDto,
  ) {
    return this.fraisService.enregistrerGrille(
      req.user.ecoleId,
      req.user.userId,
      dto,
    );
  }

  @Post('grilles/ladoniso-maj-juin-2026')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  creerGrilleLadoniso(
    @Request() req: { user: JwtUser },
    @Body() dto: CreerGrilleLadonisoDto,
  ) {
    return this.fraisService.creerGrilleLadoniso(
      req.user.ecoleId,
      req.user.userId,
      dto,
    );
  }

  @Get('grilles')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  listerGrilles(
    @Request() req: { user: JwtUser },
    @Query('anneeScol') anneeScol?: string,
  ) {
    return this.fraisService.listerGrillesTarifaires(
      req.user.ecoleId,
      anneeScol,
    );
  }

  @Get('grilles/publiee')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  grillePubliee(
    @Request() req: { user: JwtUser },
    @Query('anneeScol') anneeScol: string,
  ) {
    return this.fraisService.getGrillePubliee(req.user.ecoleId, anneeScol);
  }

  @Post('foyers')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  creerFoyer(@Request() req: { user: JwtUser }, @Body() dto: CreateFoyerDto) {
    return this.fraisService.creerFoyer(req.user.ecoleId, req.user.userId, dto);
  }

  @Get('foyers')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  listerFoyers(@Request() req: { user: JwtUser }) {
    return this.fraisService.listerFoyers(req.user.ecoleId);
  }

  @Post('engagements')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  genererEngagement(
    @Request() req: { user: JwtUser },
    @Body() dto: GenererEngagementFinancierDto,
  ) {
    return this.fraisService.genererEngagementFinancier(
      req.user.ecoleId,
      req.user.userId,
      dto,
    );
  }

  // ── Frais ──────────────────────────────────────────────────────────────

  @Post()
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  createFrais(@Request() req: { user: JwtUser }, @Body() dto: CreateFraisDto) {
    return this.fraisService.createFrais(req.user.ecoleId, dto);
  }

  @Get('eleves')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  listElevesPourFrais(@Request() req: { user: JwtUser }) {
    return this.fraisService.listElevesPourFrais(req.user.ecoleId);
  }

  @Get('ecole')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  listEcole(
    @Request() req: { user: JwtUser },
    @Query('anneeScol') anneeScol: string,
    @Query('statut') statut?: string,
  ) {
    return this.fraisService.listFraisEcole(
      req.user.ecoleId,
      anneeScol,
      statut,
    );
  }

  @Get('eleve/:eleveId')
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.PARENT)
  listEleve(
    @Request() req: { user: JwtUser & { roles: string[] } },
    @Param('eleveId') eleveId: string,
  ) {
    const isParent = req.user.roles?.includes(Role.PARENT);
    return this.fraisService.listFraisEleve(
      req.user.ecoleId,
      eleveId,
      isParent ? req.user.userId : undefined,
    );
  }

  @Delete(':id')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  deleteFrais(@Request() req: { user: JwtUser }, @Param('id') id: string) {
    return this.fraisService.deleteFrais(req.user.ecoleId, id);
  }

  @Get('eleve/:eleveId/paiements')
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.PARENT)
  listPaiementsEleve(
    @Request() req: { user: JwtUser & { roles: string[] } },
    @Param('eleveId') eleveId: string,
  ) {
    const isParent = req.user.roles?.includes(Role.PARENT);
    return this.fraisService.listPaiementsEleve(
      req.user.ecoleId,
      eleveId,
      isParent ? req.user.userId : undefined,
    );
  }

  // ── Paiements ──────────────────────────────────────────────────────────

  @Post('paiement')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  enregistrerPaiement(
    @Request() req: { user: JwtUser },
    @Body() dto: CreatePaiementDto,
  ) {
    return this.fraisService.enregistrerPaiement(
      req.user.ecoleId,
      req.user.userId,
      dto,
    );
  }

  @Get('paiement/:fraisId')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  listPaiements(
    @Request() req: { user: JwtUser },
    @Param('fraisId') fraisId: string,
  ) {
    return this.fraisService.listPaiementsFrais(req.user.ecoleId, fraisId);
  }

  @Get('paiement/:paiementId/recu')
  @Roles(Role.DIRECTEUR, Role.ADMIN, Role.PARENT)
  async downloadRecu(
    @Request() req: { user: JwtUser & { roles: string[] } },
    @Param('paiementId') paiementId: string,
    @Res() res: Response,
  ) {
    const isParent = req.user.roles?.includes(Role.PARENT);
    const buffer = await this.fraisService.generateRecu(
      req.user.ecoleId,
      paiementId,
      isParent ? req.user.userId : undefined,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="recu-${paiementId}.pdf"`,
    );
    res.send(buffer);
  }

  // ── Dashboard ──────────────────────────────────────────────────────────

  @Get('dashboard')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  getDashboard(
    @Request() req: { user: JwtUser },
    @Query() query: DashboardFraisDto,
  ) {
    const { anneeScol, ...filtres } = query;
    return this.fraisService.getDashboard(req.user.ecoleId, anneeScol, filtres);
  }

  @Get('integrite')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  getIntegrite(
    @Request() req: { user: JwtUser },
    @Query('anneeScol') anneeScol?: string,
  ) {
    return this.fraisService.verifyFraisIntegrity(req.user.ecoleId, anneeScol);
  }

  @Get('impayes')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  getImpayes(
    @Request() req: { user: JwtUser },
    @Query('anneeScol') anneeScol: string,
  ) {
    return this.fraisService.getImpayesParFamille(req.user.ecoleId, anneeScol);
  }

  @Post('rappels')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  sendRappels(
    @Request() req: { user: JwtUser },
    @Body('anneeScol') anneeScol: string,
  ) {
    return this.rappelsService.envoyerRappelsEcole(req.user.ecoleId, anneeScol);
  }
}
