import { AffectationDto, AnneeCoursDto } from './cours.schema';
import { CoursService } from './cours.service';
import {
  Controller,
  Get,
  Post,
  Put,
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
import { EvaluationsService } from './evaluations.service';
import { BulletinPdfService } from './bulletin-pdf.service';
import { CreateEvaluationDto } from './dto/create-evaluation.dto';
import { UpdateEvaluationDto } from './dto/update-evaluation.dto';
import { Trimestre } from './evaluation.schema';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';
import { BulletinScolaireService } from './bulletin-scolaire.service';
import { PeriodeClotureService } from './periode-cloture.service';
import { PeriodeClotureDto } from './dto/periode-cloture.dto';

@Controller([
  'api/v1/evaluations',
  'api/v2/evaluations',
  'api/v2/carnet-numerique',
])
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class EvaluationsController {
  constructor(
    private readonly evalService: EvaluationsService,
    private readonly bulletinScolaire: BulletinScolaireService,
    private readonly bulletinPdf: BulletinPdfService,
    private readonly periodeCloture: PeriodeClotureService,
    private readonly cours: CoursService,
  ) {}

  @Get('cours')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  programme(@CurrentEcole() ecoleId: string, @Query() query: AnneeCoursDto, @Request() req: AuthRequest) {
    return this.cours.programme(ecoleId, query.anneeScol, req.user);
  }

  @Put('cours')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  affecter(@CurrentEcole() ecoleId: string, @Body() dto: AffectationDto, @Request() req: AuthRequest) {
    return this.cours.affecter(ecoleId, dto, req.user);
  }

  /** GET /periode/statut — Le trimestre est-il clôturé ? */
  @Get('periode/statut')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  async statutPeriode(
    @CurrentEcole() ecoleId: string,
    @Query() { anneeScol, trimestre }: PeriodeClotureDto,
  ) {
    const cloturee = await this.periodeCloture.estCloturee(
      ecoleId,
      anneeScol,
      trimestre,
    );
    return { anneeScol, trimestre, cloturee };
  }

  /** POST /periode/cloture — Clôturer un trimestre (DIRECTEUR, ADMIN) */
  @Post('periode/cloture')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  cloturerPeriode(
    @CurrentEcole() ecoleId: string,
    @Body() { anneeScol, trimestre }: PeriodeClotureDto,
    @Request() req: AuthRequest,
  ) {
    return this.periodeCloture.cloturer(
      ecoleId,
      anneeScol,
      trimestre,
      req.user.userId,
    );
  }

  /** DELETE /periode/cloture — Rouvrir un trimestre (DIRECTEUR, ADMIN) */
  @Delete('periode/cloture')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  rouvrirPeriode(
    @CurrentEcole() ecoleId: string,
    @Query() { anneeScol, trimestre }: PeriodeClotureDto,
  ) {
    return this.periodeCloture.rouvrir(ecoleId, anneeScol, trimestre);
  }

  /** POST — Saisir une note (ENSEIGNANT, DIRECTEUR, ADMIN) */
  @Post()
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  create(
    @Body() dto: CreateEvaluationDto,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.evalService.create(
      ecoleId,
      {
        userId: req.user.userId,
        roles: req.user.roles,
      },
      dto,
    );
  }

  /** PUT /:id — Corriger une note (ENSEIGNANT, DIRECTEUR, ADMIN) */
  @Put(':id')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  update(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: UpdateEvaluationDto,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.evalService.update(
      id,
      ecoleId,
      {
        userId: req.user.userId,
        roles: req.user.roles,
      },
      dto,
    );
  }

  /** DELETE /:id (DIRECTEUR, ADMIN seulement — audit) */
  @Delete(':id')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  remove(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentEcole() ecoleId: string,
  ) {
    return this.evalService.remove(id, ecoleId);
  }

  /** GET /eleve/:eleveId — Liste des évaluations d'un élève */
  @Get('eleve/:eleveId')
  @Roles(Role.PARENT, Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  findByEleve(
    @Param('eleveId', ParseObjectIdPipe) eleveId: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Query('anneeScol') anneeScol: string,
    @Query('trimestre') trimestre?: Trimestre,
  ) {
    return this.evalService.findByEleve(
      eleveId,
      ecoleId,
      anneeScol,
      trimestre,
      {
        userId: req.user.userId,
        roles: req.user.roles,
      },
    );
  }

  /** GET /bulletin/:eleveId — Bulletin trimestriel d'un élève */
  @Get('bulletin/:eleveId')
  @Roles(Role.PARENT, Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  getBulletin(
    @Param('eleveId', ParseObjectIdPipe) eleveId: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Query('anneeScol') anneeScol: string,
    @Query('trimestre') trimestre: Trimestre,
  ) {
    return this.bulletinScolaire.getBulletinTrimestre(
      eleveId,
      ecoleId,
      anneeScol,
      trimestre,
      true,
      {
        userId: req.user.userId,
        roles: req.user.roles,
      },
    );
  }

  /**
   * GET /bulletin/:eleveId/pdf — Génère le bulletin trimestriel au format
   * PDF officiel (style République de Côte d'Ivoire, conforme DECO).
   * Accessible aux parents (uniquement pour leur enfant) et au personnel école
   * (enseignant : uniquement les élèves de ses sections).
   */
  @Get('bulletin/:eleveId/pdf')
  @Roles(Role.PARENT, Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  async getBulletinPdf(
    @Param('eleveId', ParseObjectIdPipe) eleveId: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Query('anneeScol') anneeScol: string,
    @Query('trimestre') trimestre: Trimestre,
    @Res() res: Response,
  ): Promise<void> {
    // Contrôle de périmètre (école / parent / section) avant génération.
    await this.evalService.assertAccesEleve(eleveId, ecoleId, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
    const pdf = await this.bulletinPdf.generateBulletinPdf(
      eleveId,
      ecoleId,
      anneeScol,
      trimestre,
      {
        userId: req.user.userId,
        roles: req.user.roles,
      },
    );
    const filename = `bulletin-${trimestre}-${anneeScol}-${eleveId}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.setHeader('Content-Length', pdf.length);
    res.end(pdf);
  }

  /** GET /classement/:sectionId — Classement d'une classe (réservé personnel école) */
  @Get('classement/:sectionId')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  classement(
    @Param('sectionId', ParseObjectIdPipe) sectionId: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Query('anneeScol') anneeScol: string,
    @Query('trimestre') trimestre: Trimestre,
  ) {
    return this.evalService.classementSection(
      sectionId,
      ecoleId,
      anneeScol,
      trimestre,
      {
        userId: req.user.userId,
        roles: req.user.roles,
      },
    );
  }
}
