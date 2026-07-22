import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  Request,
} from '@nestjs/common';
import { ConsentsService } from './consentements.service';
import { CreateConsentementDto } from './dto/create-consentement.dto';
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

@Controller(['api/v1/consentements', 'api/v2/consentements'])
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class ConsentsController {
  constructor(
    private readonly consentsService: ConsentsService,
    private readonly logsService: LogsService,
  ) {}

  /**
   * GET — Parent (son enfant), personnel de terrain (ENSEIGNANT/ATSEM/
   * SURVEILLANT, élèves de ses sections), Directeur/Admin. Lecture seule :
   * savoir si le droit à l'image est accordé conditionne la prise de photo
   * en classe, y compris pour la fiche enfant allégée.
   */
  @Get(':eleveId')
  @Roles(
    Role.PARENT,
    Role.ENSEIGNANT,
    Role.ATSEM,
    Role.SURVEILLANT,
    Role.DIRECTEUR,
    Role.ADMIN,
  )
  async getConsentement(
    @Param('eleveId', ParseObjectIdPipe) eleveId: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    const result = await this.consentsService.getConsentement(
      eleveId,
      ecoleId,
      {
        userId: req.user.userId,
        roles: req.user.roles,
      },
    );
    this.logsService
      .log(ActionLog.ACCESS_CONSENTEMENT, `eleve:${eleveId}`, {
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
   * POST — Enseignant, Directeur (saisie du consentement)
   */
  @Post()
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  async createConsentement(
    @Body() dto: CreateConsentementDto,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    const result = await this.consentsService.createConsentement(dto, ecoleId, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
    this.logsService
      .log(ActionLog.CREATE_CONSENTEMENT, `eleve:${dto.eleveId}`, {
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
   * DELETE — Directeur uniquement (retrait immédiat + suppression photo)
   */
  @Delete(':eleveId')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  async revoquerConsentement(
    @Param('eleveId', ParseObjectIdPipe) eleveId: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    const result = await this.consentsService.revoquerConsentement(
      eleveId,
      ecoleId,
      {
        userId: req.user.userId,
        roles: req.user.roles,
      },
    );
    this.logsService
      .log(ActionLog.REVOKE_CONSENTEMENT, `eleve:${eleveId}`, {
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
}
