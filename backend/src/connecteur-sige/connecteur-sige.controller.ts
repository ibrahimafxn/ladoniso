import { Controller, Get, Query, Res, UseGuards, Req } from '@nestjs/common';
import type { Response, Request } from 'express';
import { ConnecteurSigeService } from './connecteur-sige.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums/roles.enum';
import { AdminAuditService } from '../admin/admin-audit.service';
import { auditContext } from '../admin/audit-context';

/**
 * Connecteur SIGE — exports nationaux pour la DSPS / SIGE.
 * Accessible aux SUPER_ADMIN (concepteur SaaS) et SUPERVISEUR_MENA
 * (Cabinet ministériel). Pas de TenantGuard : par construction
 * multi-école.
 */
@Controller(['api/v1/connecteur-sige', 'api/v2/connecteur-sige'])
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(
  Role.SUPER_ADMIN,
  Role.SUPERVISEUR_MENA,
  Role.MINISTRE,
  Role.DGPE,
  Role.DPS,
  Role.DISI,
)
export class ConnecteurSigeController {
  constructor(
    private readonly service: ConnecteurSigeService,
    private readonly audit: AdminAuditService,
  ) {}

  /** GET /apercu — aperçu JSON pour la page UI. */
  @Get('apercu')
  apercu(@Query('anneeScol') anneeScol: string) {
    return this.service.getApercu(anneeScol);
  }

  /** GET /schema — contrat pilote de données SIGE/STATMEN exposé à la DISI. */
  @Get('schema')
  schema() {
    return this.service.getSchema();
  }

  /**
   * GET /schema/validate — compare le schéma courant au schéma de référence
   * cible et renvoie les écarts (V2-S1-06). Tant que le statut reste un
   * document de travail, aucun export de production ne doit être livré.
   */
  @Get('schema/validate')
  validateSchema() {
    return this.service.validateSchema();
  }

  /**
   * GET /qualite?anneeScol=&region= — indice de qualité de la donnée
   * remontée au SIGE (US-SIGE-08) : score par établissement + consolidation
   * nationale/DRENA et classement des établissements à relancer.
   */
  @Get('qualite')
  qualite(
    @Query('anneeScol') anneeScol: string,
    @Query('region') region?: string,
  ) {
    return this.service.getQualiteDonnee(anneeScol, region || undefined);
  }

  /** GET /delta?since=2026-05-01T00:00:00Z — synchronisation incrémentale pilote. */
  @Get('delta')
  delta(@Query('since') since?: string) {
    return this.service.getDelta(since ? new Date(since) : undefined);
  }

  /** GET /export?format=csv|xml|json — téléchargement effectif. */
  @Get('export')
  async export(
    @Query('anneeScol') anneeScol: string,
    @Query('format') format: 'csv' | 'xml' | 'json' = 'csv',
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    await this.audit.log({
      ...auditContext(req),
      action: 'SIGE.EXPORT',
      metadata: { anneeScol, format },
    });

    const filenameBase = `export-sige-${anneeScol.replace('/', '-')}`;

    if (format === 'csv') {
      const csv = await this.service.toCsv(anneeScol);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${filenameBase}.csv"`,
      );
      res.send(csv);
      return;
    }
    if (format === 'xml') {
      const xml = await this.service.toXml(anneeScol);
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${filenameBase}.xml"`,
      );
      res.send(xml);
      return;
    }
    const json = await this.service.getApercu(anneeScol);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${filenameBase}.json"`,
    );
    res.send(JSON.stringify(json, null, 2));
  }
}
