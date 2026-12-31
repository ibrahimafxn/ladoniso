import {
  Controller,
  Get,
  Put,
  Post,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  Request,
} from '@nestjs/common';
import { SanteService } from './sante.service';
import {
  UpdateSanteDto,
  UpdateSanteDirectionDto,
} from './dto/update-sante.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import { LogsService } from '../logs/logs.service';
import { ActionLog } from '../logs/journal-acces.schema';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

@Controller('api/v1/eleves/:id/sante')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class SanteController {
  constructor(
    private readonly santeService: SanteService,
    private readonly logsService: LogsService,
  ) {}

  /**
   * GET — Personnel autorisé et parent rattaché (isolation par école)
   */
  @Get()
  @Roles(Role.DIRECTEUR, Role.ENSEIGNANT, Role.ADMIN, Role.PARENT)
  async getSante(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    const result = await this.santeService.getSante(id, ecoleId, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
    this.logsService
      .log(ActionLog.ACCESS_SANTE, `eleve:${id}`, {
        userId: req.user.userId,
        userEmail: req.user.email,
        ecoleId: req.user.ecoleId ?? 'unknown',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        impersonated: req.user.impersonated ?? false,
        impersonationSessionId: req.user.impersonationSessionId ?? null,
        impersonatedByUserId: req.user.impersonatedByUserId ?? null,
        impersonatedByEmail: req.user.impersonatedByEmail ?? null,
        impersonatedByRoles: req.user.impersonatedByRoles ?? [],
      })
      .catch(() => {
        /* non-bloquant */
      });
    return result;
  }

  /**
   * POST — Parent uniquement : propose une correction sans remplacer la fiche
   * officielle. La direction reste responsable de la validation médicale.
   */
  @Post('proposition-parent')
  @Roles(Role.PARENT)
  @HttpCode(HttpStatus.OK)
  async proposerCorrectionParent(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: UpdateSanteDto,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    const result = await this.santeService.proposerCorrectionParent(
      id,
      dto,
      ecoleId,
      req.user.userId,
    );
    this.logsService
      .log(ActionLog.UPDATE_SANTE, 'eleve:' + id + ':proposition-parent', {
        userId: req.user.userId,
        userEmail: req.user.email,
        ecoleId: req.user.ecoleId ?? 'unknown',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        impersonated: req.user.impersonated ?? false,
        impersonationSessionId: req.user.impersonationSessionId ?? null,
        impersonatedByUserId: req.user.impersonatedByUserId ?? null,
        impersonatedByEmail: req.user.impersonatedByEmail ?? null,
        impersonatedByRoles: req.user.impersonatedByRoles ?? [],
      })
      .catch(() => {
        /* non-bloquant */
      });
    return result;
  }

  /**
   * POST — Directeur/Admin uniquement : applique la demande du parent à la
   * fiche officielle.
   */
  @Post('demande-parent/accepter')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  async accepterDemandeParent(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    const result = await this.santeService.accepterDemandeParent(id, ecoleId);
    this.logsService
      .log(ActionLog.UPDATE_SANTE, 'eleve:' + id + ':demande-parent:acceptee', {
        userId: req.user.userId,
        userEmail: req.user.email,
        ecoleId: req.user.ecoleId ?? 'unknown',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        impersonated: req.user.impersonated ?? false,
        impersonationSessionId: req.user.impersonationSessionId ?? null,
        impersonatedByUserId: req.user.impersonatedByUserId ?? null,
        impersonatedByEmail: req.user.impersonatedByEmail ?? null,
        impersonatedByRoles: req.user.impersonatedByRoles ?? [],
      })
      .catch(() => {
        /* non-bloquant */
      });
    return result;
  }

  /**
   * POST — Directeur/Admin uniquement : écarte la demande du parent sans
   * modifier la fiche officielle.
   */
  @Post('demande-parent/rejeter')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  async rejeterDemandeParent(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    const result = await this.santeService.rejeterDemandeParent(id, ecoleId);
    this.logsService
      .log(ActionLog.UPDATE_SANTE, 'eleve:' + id + ':demande-parent:rejetee', {
        userId: req.user.userId,
        userEmail: req.user.email,
        ecoleId: req.user.ecoleId ?? 'unknown',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        impersonated: req.user.impersonated ?? false,
        impersonationSessionId: req.user.impersonationSessionId ?? null,
        impersonatedByUserId: req.user.impersonatedByUserId ?? null,
        impersonatedByEmail: req.user.impersonatedByEmail ?? null,
        impersonatedByRoles: req.user.impersonatedByRoles ?? [],
      })
      .catch(() => {
        /* non-bloquant */
      });
    return result;
  }

  /**
   * PUT — Directeur uniquement (isolation par école)
   */
  @Put()
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  async updateSante(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: UpdateSanteDirectionDto,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    const { created, ...result } = await this.santeService.updateSante(
      id,
      dto,
      ecoleId,
    );
    this.logsService
      .log(
        created ? ActionLog.CREATE_SANTE : ActionLog.UPDATE_SANTE,
        `eleve:${id}`,
        {
          userId: req.user.userId,
          userEmail: req.user.email,
          ecoleId: req.user.ecoleId ?? 'unknown',
          ipAddress: req.ip,
          userAgent: req.headers['user-agent'],
          impersonated: req.user.impersonated ?? false,
          impersonationSessionId: req.user.impersonationSessionId ?? null,
          impersonatedByUserId: req.user.impersonatedByUserId ?? null,
          impersonatedByEmail: req.user.impersonatedByEmail ?? null,
          impersonatedByRoles: req.user.impersonatedByRoles ?? [],
        },
      )
      .catch(() => {
        /* non-bloquant */
      });
    return result;
  }
}
