import {
  Controller,
  Get,
  Delete,
  Post,
  Param,
  Body,
  UseGuards,
  Request,
  Res,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import { RgpdService } from './rgpd.service';
import { OppositionDto } from './dto/opposition.dto';
import { RectificationDto } from './dto/rectification.dto';
import { DsarService } from '../dsar/dsar.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums/roles.enum';
import { LogsService } from '../logs/logs.service';
import { ActionLog } from '../logs/journal-acces.schema';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

@Controller(['api/v1/rgpd', 'api/v2/rgpd'])
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class RgpdController {
  constructor(
    private readonly rgpdService: RgpdService,
    private readonly logsService: LogsService,
    private readonly dsar: DsarService,
  ) {}

  /**
   * GET /api/v1/rgpd/export/:eleve_id — Art.20 portabilité
   * Accès : PARENT (son enfant), DIRECTEUR, ADMIN
   */
  @Get('export/:eleveId')
  @Roles(Role.PARENT, Role.DIRECTEUR, Role.ADMIN)
  async exportPortabilite(
    @Param('eleveId') eleveId: string,
    @Request() req: AuthRequest,
  ) {
    const data = await this.rgpdService.exportPortabilite(eleveId, req.user);
    this.logsService
      .log(ActionLog.EXPORT, `rgpd-export:${eleveId}`, {
        userId: req.user.userId,
        userEmail: req.user.email,
        ecoleId: req.user.ecoleId ?? '',
        impersonated: req.user.impersonated ?? false,
        impersonationSessionId: req.user.impersonationSessionId ?? null,
        impersonatedByUserId: req.user.impersonatedByUserId ?? null,
        impersonatedByEmail: req.user.impersonatedByEmail ?? null,
        impersonatedByRoles: req.user.impersonatedByRoles ?? [],
      })
      .catch(() => {});
    return data;
  }

  /**
   * GET /api/v1/rgpd/export/:eleveId/pdf — Art.20 portabilité PDF
   * Accès : PARENT (son enfant), DIRECTEUR, ADMIN
   */
  @Get('export/:eleveId/pdf')
  @Roles(Role.PARENT, Role.DIRECTEUR, Role.ADMIN)
  async exportPortabilitePdf(
    @Param('eleveId') eleveId: string,
    @Request() req: AuthRequest,
    @Res() res: Response,
  ) {
    const buffer = await this.rgpdService.exportPortabilitePdf(
      eleveId,
      req.user,
    );
    this.logsService
      .log(ActionLog.EXPORT, `rgpd-export-pdf:${eleveId}`, {
        userId: req.user.userId,
        userEmail: req.user.email,
        ecoleId: req.user.ecoleId ?? '',
        impersonated: req.user.impersonated ?? false,
        impersonationSessionId: req.user.impersonationSessionId ?? null,
        impersonatedByUserId: req.user.impersonatedByUserId ?? null,
        impersonatedByEmail: req.user.impersonatedByEmail ?? null,
        impersonatedByRoles: req.user.impersonatedByRoles ?? [],
      })
      .catch(() => {});
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="rgpd-${eleveId}.pdf"`,
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }

  /**
   * DELETE /api/v1/rgpd/effacement/:eleve_id — Art.17 oubli
   * Accès : DIRECTEUR, ADMIN
   */
  @Delete('effacement/:eleveId')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  async effacer(
    @Param('eleveId') eleveId: string,
    @Request() req: AuthRequest,
  ) {
    const result = await this.rgpdService.effacer(eleveId, req.user);
    this.logsService
      .log(ActionLog.DELETE, `rgpd-effacement:${eleveId}`, {
        userId: req.user.userId,
        userEmail: req.user.email,
        ecoleId: req.user.ecoleId ?? '',
        impersonated: req.user.impersonated ?? false,
        impersonationSessionId: req.user.impersonationSessionId ?? null,
        impersonatedByUserId: req.user.impersonatedByUserId ?? null,
        impersonatedByEmail: req.user.impersonatedByEmail ?? null,
        impersonatedByRoles: req.user.impersonatedByRoles ?? [],
      })
      .catch(() => {});
    return result;
  }

  /**
   * POST /api/v1/rgpd/opposition — Art.21
   * Accès : PARENT
   */
  @Post('opposition')
  @Roles(Role.PARENT)
  @HttpCode(HttpStatus.OK)
  async opposition(@Body() dto: OppositionDto, @Request() req: AuthRequest) {
    const result = await this.rgpdService.opposition(dto, req.user);
    if (req.user.ecoleId) {
      await this.dsar.creer({
        ecoleId: req.user.ecoleId,
        type: 'OPPOSITION',
        eleveId: dto.eleveId,
        demandeurUserId: req.user.userId,
        objet: dto.module,
        motif: dto.motif,
      });
    }
    return result;
  }

  /**
   * POST /api/v1/rgpd/rectification — Art.16 rectification
   * Accès : PARENT
   */
  @Post('rectification')
  @Roles(Role.PARENT)
  @HttpCode(HttpStatus.OK)
  async rectification(
    @Body() dto: RectificationDto,
    @Request() req: AuthRequest,
  ) {
    const result = await this.rgpdService.rectification(dto, req.user);
    this.logsService
      .log(ActionLog.UPDATE_ELEVE, `rgpd-rectification:${dto.eleveId}`, {
        userId: req.user.userId,
        userEmail: req.user.email,
        ecoleId: req.user.ecoleId ?? '',
        impersonated: req.user.impersonated ?? false,
        impersonationSessionId: req.user.impersonationSessionId ?? null,
        impersonatedByUserId: req.user.impersonatedByUserId ?? null,
        impersonatedByEmail: req.user.impersonatedByEmail ?? null,
        impersonatedByRoles: req.user.impersonatedByRoles ?? [],
      })
      .catch(() => {});
    if (req.user.ecoleId) {
      await this.dsar.creer({
        ecoleId: req.user.ecoleId,
        type: 'RECTIFICATION',
        eleveId: dto.eleveId,
        demandeurUserId: req.user.userId,
        objet: dto.champ,
        detail: dto.valeurSouhaitee,
        motif: dto.motif,
      });
    }
    return result;
  }

  /**
   * GET /api/v1/rgpd/registre — Art.30
   * Accès : ADMIN uniquement
   */
  @Get('registre')
  @Roles(Role.ADMIN)
  getRegistre() {
    return this.rgpdService.getRegistre();
  }
}
