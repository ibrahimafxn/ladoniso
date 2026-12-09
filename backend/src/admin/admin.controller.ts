import { RecordOperationDto } from './dto-record-operation';
import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  UnauthorizedException,
  BadRequestException,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { Throttle } from '@nestjs/throttler';
import {
  AdminService,
  SNPE_OPERATION_ACTIONS,
  SNPE_OPERATION_LABELS,
  SnpeOperationCode,
} from './admin.service';
import { AdminAuditService } from './admin-audit.service';
import { auditContext } from './audit-context';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { MfaGuard } from '../auth/guards/mfa.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums/roles.enum';

// SEC-FIX : la console super-admin exposait le tableau de bord plateforme,
// la liste des écoles et le journal d'audit sans exiger le MFA, alors que
// SUPER_ADMIN figure dans MFA_REQUIRED_ROLES (cf. mfa.guard.ts).
@Controller('api/v1/admin')
@UseGuards(JwtAuthGuard, RolesGuard, MfaGuard)
@Roles(Role.SUPER_ADMIN)
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly auditService: AdminAuditService,
  ) {}

  /**
   * GET /admin/dashboard — vue d'ensemble de la plateforme.
   * Nombre d'écoles par statut, trials expirant, élèves totaux, inscriptions récentes.
   */
  @Get('ecoles-page')
  directory(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('q') q?: string,
    @Query('statut') statut?: string,
    @Query('includeDemo') includeDemo?: string,
  ) {
    return this.adminService.getSchoolDirectory({
      page: Number(page),
      limit: Number(limit),
      q,
      statut,
      includeDemo: includeDemo === 'true',
    });
  }

  @Get('dashboard')
  getDashboard() {
    return this.adminService.getDashboard();
  }

  /**
   * GET /admin/snpe-readiness — préfiguration SNPE : conformité par école et
   * santé technique plateforme, sans aucune donnée nominative.
   */
  @Get('snpe-readiness')
  getSnpeReadiness() {
    return this.adminService.getSnpeReadiness();
  }

  /**
   * POST /admin/snpe-readiness/operations — ajoute une preuve d'exploitation
   * SNPE dans l'audit append-only. Utilisé quand une opération externe
   * (backup, restauration, purge PAI, test tenant) vient d'être exécutée.
   */
  @Post('snpe-readiness/operations')
  @HttpCode(HttpStatus.CREATED)
  async recordSnpeOperation(
    @Req() req: Request,
    @Body()
    body: RecordOperationDto,
  ) {
    const operation = body.operation;
    if (!operation || !(operation in SNPE_OPERATION_ACTIONS)) {
      throw new BadRequestException('Opération SNPE inconnue.');
    }

    const executedAt = body.executedAt ? new Date(body.executedAt) : new Date();
    if (
      Number.isNaN(executedAt.getTime()) ||
      executedAt.getTime() > Date.now()
    ) {
      throw new BadRequestException("Date d'exécution invalide.");
    }

    await this.auditService.log({
      ...auditContext(req),
      action: `OPERATIONS.DECLARED.${operation.toUpperCase()}`,
      targetLabel: SNPE_OPERATION_LABELS[operation],
      metadata: {
        source: 'supervision.sante_technique',
        note: body.note?.trim() || null,
        executedAt: executedAt.toISOString(),
        count: typeof body.count === 'number' ? body.count : null,
      },
    });

    return this.adminService.getSnpeReadiness();
  }

  /**
   * GET /admin/ecoles?statut= — liste des écoles avec indicateurs.
   * @param statut filtre optionnel : 'trial' | 'active' | 'suspended'
   */
  @Get('ecoles')
  getEcoles(@Query('statut') statut?: string) {
    return this.adminService.getEcoles(statut);
  }

  /**
   * GET /admin/ecoles/:id/kpis — KPI détaillés d'un établissement.
   */
  @Get('ecoles/:id/kpis')
  getSchoolKpis(
    @Param('id') id: string,
    @Query('anneeScol') anneeScol?: string,
  ) {
    return this.adminService.getSchoolKpis(id, anneeScol);
  }

  /**
   * POST /admin/console/verify-password — vérifie côté serveur le mot de
   * passe d'accès à la console supervision (barrière d'affichage
   * secondaire ; la sécurité réelle reste le JWT + Role.SUPER_ADMIN déjà
   * exigés par ce contrôleur). Throttlé comme /auth/login.
   */
  @Post('console/verify-password')
  @Throttle({ login: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  verifyConsolePassword(@Body('password') password?: string) {
    if (!this.adminService.verifyConsolePassword(password ?? '')) {
      throw new UnauthorizedException('Mot de passe incorrect.');
    }
    return { unlocked: true };
  }

  /**
   * GET /admin/audit — journal d'audit des actions sensibles.
   * Filtres : action (préfixe), actorEmail, targetId, pagination.
   */
  @Get('audit')
  getAudit(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('action') action?: string,
    @Query('actorEmail') actorEmail?: string,
    @Query('targetId') targetId?: string,
  ) {
    return this.auditService.list({
      page: page ? parseInt(page, 10) : undefined,
      pageSize: pageSize ? parseInt(pageSize, 10) : undefined,
      action,
      actorEmail,
      targetId,
    });
  }
}
