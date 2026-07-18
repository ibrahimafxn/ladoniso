import {
  Controller,
  Get,
  Param,
  Query,
  Request,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { ExportService } from './export.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums/roles.enum';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

@Controller('api/v1/eleves')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class ExportController {
  constructor(private readonly exportService: ExportService) {}

  /**
   * GET /:id/export — Export PDF dossier élève (Art.15 RGPD)
   * Accès : PARENT (son enfant), DIRECTEUR, ADMIN
   */
  @Get(':id/export')
  @Roles(Role.PARENT, Role.DIRECTEUR, Role.ADMIN)
  async exportPdf(
    @Param('id') id: string,
    @Request() req: AuthRequest,
    @Res() res: Response,
  ) {
    const buffer = await this.exportService.exportDossierPdf(
      id,
      { userId: req.user.userId, roles: req.user.roles ?? [] },
      req.user.ecoleId,
    );
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="dossier-${id}.pdf"`,
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }

  /**
   * GET /:id/export-acquis?periode=2025-2026 — Export PDF des acquis d'un élève
   * Accès : PARENT (son enfant), ENSEIGNANT, DIRECTEUR, ADMIN
   */
  @Get(':id/export-acquis')
  @Roles(Role.PARENT, Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  async exportAcquisPdf(
    @Param('id') id: string,
    @Query('periode') periode: string | undefined,
    @Query('appreciation') appreciation: string | undefined,
    @Query('periodeLabel') periodeLabel: string | undefined,
    @Request() req: AuthRequest,
    @Res() res: Response,
  ) {
    const buffer = await this.exportService.exportAcquisPdf(
      id,
      { userId: req.user.userId, roles: req.user.roles ?? [] },
      req.user.ecoleId,
      periode,
      appreciation,
      periodeLabel,
    );
    const suffix = periode ? `-${periode}` : '';
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="acquis-${id}${suffix}.pdf"`,
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }
}
