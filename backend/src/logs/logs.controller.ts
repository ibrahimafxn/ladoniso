import { journalFilters, journalPeriod } from './school-journal';
import { ActionLog } from './journal-acces.schema';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';
import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Query,
  UseGuards,
  ParseIntPipe,
  DefaultValuePipe,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { LogsService } from './logs.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums/roles.enum';
import { AdminAuditService } from '../admin/admin-audit.service';
import { auditContext } from '../admin/audit-context';

@Controller(['api/v1/logs', 'api/v2/logs'])
@UseGuards(JwtAuthGuard, RolesGuard)
export class LogsController {
  constructor(
    private readonly logsService: LogsService,
    private readonly auditService: AdminAuditService,
  ) {}

  /**
   * GET /api/v2/logs/export/disi?format=json|csv&from=...&to=...
   * Export transversal pour la DISI : journal école + admin audit.
   */
  @Get('export/disi')
  @Roles(
    Role.SUPER_ADMIN,
    Role.SUPERVISEUR_MENA,
    Role.MINISTRE,
    Role.DGPE,
    Role.DPS,
    Role.DISI,
  )
  async exportDisi(
    @Req() req: Request,
    @Res() res: Response,
    @Query('format') format: 'json' | 'csv' = 'json',
    @Query('ecoleId') ecoleId?: string,
    @Query('action') action?: string,
    @Query('categorie') categorie?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
  ) {
    await this.auditService.log({
      ...auditContext(req),
      action: 'AUDIT.DISI_EXPORT',
      metadata: {
        format,
        ecoleId: ecoleId ?? null,
        action: action ?? null,
        categorie: categorie ?? null,
        from: from ?? null,
        to: to ?? null,
      },
    });
    const payload = await this.logsService.exportDisi({
      ecoleId,
      action,
      categorie,
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
    const filename = `audit-disi-${new Date().toISOString().slice(0, 10)}`;
    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${filename}.csv"`,
      );
      res.send(this.logsService.toDisiCsv(payload));
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}.json"`,
    );
    res.send(JSON.stringify(payload, null, 2));
  }

  /**
   * GET /api/v2/logs/verify-chain?ecoleId=<id>&from=<ISO>&to=<ISO>
   * Vérifie l'intégrité de la chaîne hash de l'audit (V2-S1-01). Détecte
   * toute mutation a posteriori d'une entrée. Réservé aux rôles DISI.
   */
  @Get('verify-chain')
  @Roles(
    Role.SUPER_ADMIN,
    Role.SUPERVISEUR_MENA,
    Role.MINISTRE,
    Role.DGPE,
    Role.DPS,
    Role.DISI,
  )
  verifyChain(
    @Query('ecoleId') ecoleId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.logsService.verifyChain({
      ecoleId,
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
    });
  }

  /**
   * GET /api/v2/logs/:ecoleId/stats?from=<ISO>&to=<ISO>
   * Statistiques d'usage de l'établissement : connexions (volume, répartition
   * horaire et journalière), utilisateurs actifs, répartition CRUD, modules
   * les plus sollicités et actions en échec.
   */
  @Get(':ecoleId/stats')
  @UseGuards(TenantGuard)
  @Roles(Role.ADMIN, Role.DIRECTEUR, Role.SUPER_ADMIN)
  stats(
    @Param('ecoleId') ecoleId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.logsService.stats(ecoleId, journalPeriod(from, to));
  }

  @Get(':ecoleId/export')
  @UseGuards(TenantGuard)
  @Roles(Role.ADMIN, Role.DIRECTEUR, Role.SUPER_ADMIN)
  async exportSchool(
    @Param('ecoleId') ecoleId: string,
    @Query() query: Record<string, string>,
    @Req() req: AuthRequest,
    @Res() res: Response,
  ) {
    const { csv, count } = await this.logsService.exportSchoolJournal(
      ecoleId,
      journalFilters(query),
    );
    const actor = req.user;
    await this.logsService.logAudit(ActionLog.EXPORT, 'journal-ecole', {
      ecoleId,
      userId: actor.userId,
      userEmail: actor.email,
      roles: actor.roles,
      module: 'logs',
      method: 'GET',
      statusCode: 200,
      details: `Export CSV du journal (${count} opérations)`,
      impersonated: actor.impersonated,
      impersonatedByUserId: actor.impersonatedByUserId,
      impersonationSessionId: actor.impersonationSessionId,
    });
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="journal-ecole.csv"',
    );
    res.send(csv);
  }

  /**
   * GET /api/v1/logs/:ecoleId?page=1&limit=50&action=CREATE_ELEVE&userId=xxx&from=2026-01-01&to=2026-12-31
   */
  @Get(':ecoleId')
  @UseGuards(TenantGuard)
  @Roles(Role.ADMIN, Role.DIRECTEUR, Role.SUPER_ADMIN)
  findAll(
    @Param('ecoleId') ecoleId: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number,
    @Query() query: Record<string, string>,
  ) {
    if (page < 1 || limit < 1 || limit > 500)
      throw new BadRequestException('Pagination invalide.');
    return this.logsService.findAll(ecoleId, {
      page,
      limit,
      ...journalFilters(query),
    });
  }

  /**
   * GET /api/v1/logs/:ecoleId/user/:userId
   */
  @Get(':ecoleId/user/:userId')
  @UseGuards(TenantGuard)
  @Roles(Role.ADMIN, Role.DIRECTEUR, Role.SUPER_ADMIN)
  findByUser(
    @Param('ecoleId') ecoleId: string,
    @Param('userId') userId: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number,
  ) {
    return this.logsService.findByUser(ecoleId, userId, page, limit);
  }
}
