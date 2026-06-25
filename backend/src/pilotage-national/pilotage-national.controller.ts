import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums/roles.enum';
import { PilotageNationalService } from './pilotage-national.service';

/**
 * Pilotage National MENA-CI — accès en lecture seule réservé :
 *   - SUPERVISEUR_MENA : Cabinet Ministériel (audience principale)
 *   - SUPER_ADMIN      : concepteur SaaS, pour démo et supervision technique
 *
 * L'ADMIN d'établissement n'a PAS accès : cet espace n'apparaît jamais
 * dans l'interface d'un admin d'école.
 *
 * Pas de TenantGuard (multi-école par construction).
 */
@Controller(['api/v1/pilotage-national', 'api/v2/pilotage-national'])
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(
  Role.SUPERVISEUR_MENA,
  Role.MINISTRE,
  Role.DGPE,
  Role.DPS,
  Role.DISI,
  Role.SUPER_ADMIN,
)
export class PilotageNationalController {
  constructor(private readonly service: PilotageNationalService) {}

  /** GET /synthese — tous les panels en un appel (vue ministre). */
  @Get('synthese')
  getSynthese(@Query('anneeScol') anneeScol: string) {
    return this.service.getSynthese(anneeScol);
  }

  @Get('couverture')
  getCouverture() {
    return this.service.getCouverture();
  }

  @Get('demographie')
  getDemographie() {
    return this.service.getDemographie();
  }

  @Get('resultats')
  getResultats(@Query('anneeScol') anneeScol: string) {
    return this.service.getResultats(anneeScol);
  }

  @Get('financier')
  getFinancier(@Query('anneeScol') anneeScol: string) {
    return this.service.getFinancier(anneeScol);
  }

  /** Carte scolaire nationale — agrégation par DRENA pour la vue cartographique. */
  @Get('carte')
  getCarteScolaire(@Query('anneeScol') anneeScol: string) {
    return this.service.getCarteScolaire(anneeScol);
  }

  /** Cartographie écoles — géolocalisation + indicateurs infrastructures. */
  @Get('cartographie/ecoles')
  getCartographieEcoles(@Query('regionDrena') regionDrena?: string) {
    return this.service.getCartographieEcoles(regionDrena);
  }

  /** Tableau de bord national de l'inclusion et de la vulnérabilité. */
  @Get('inclusion')
  getInclusion() {
    return this.service.getInclusion();
  }

  /** Pré-audit conformité ARTCI — agrégats nationaux non nominatifs. */
  @Get('conformite-artci')
  getConformiteArtci() {
    return this.service.getConformiteArtci();
  }

  /** Bilan national sectoriel (DESPS) — JSON pour l'affichage. */
  @Get('bilan')
  getBilan(
    @Query('anneeScol') anneeScol: string,
    @Query('periode') periode?: string,
  ) {
    return this.service.getBilan(anneeScol, periode ?? 'annuel');
  }

  /** Bilan national sectoriel (DESPS) — export Excel (PND/PIP). */
  @Get('bilan.xlsx')
  async exportBilan(
    @Query('anneeScol') anneeScol: string,
    @Res() res: Response,
    @Query('periode') periode?: string,
  ) {
    const per = periode ?? 'annuel';
    const buffer = await this.service.exportBilanXlsx(anneeScol, per);
    const filename = `Bilan_national_${per}_${anneeScol}`.replace(
      /[^A-Za-z0-9_-]+/g,
      '_',
    );
    res.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}.xlsx"`,
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }
}
