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
import { RegistreConsentementsService } from './registre-consentements.service';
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
    private readonly registre: RegistreConsentementsService,
    private readonly logsService: LogsService,
  ) {}

  /** Journalisation non bloquante, factorisée : elle ne doit jamais faire échouer l'acte. */
  private journaliser(action: ActionLog, cible: string, req: AuthRequest) {
    this.logsService
      .log(action, cible, {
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
  }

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
    this.journaliser(ActionLog.ACCESS_CONSENTEMENT, `eleve:${eleveId}`, req);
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
    await this.consentsService.assertAcces(dto.eleveId, ecoleId, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
    // Route historique : elle ne porte que le droit à l'image. Elle écrit
    // désormais dans le registre — sinon un accord donné ici resterait
    // invisible des modules qui interrogent le registre avant de publier.
    const result = await this.registre.enregistrer({
      ecoleId,
      eleveId: dto.eleveId,
      type: 'DROIT_IMAGE',
      accord: dto.accord,
      par: req.user.email ?? req.user.userId,
      preuve: dto.fichierSigneUrl ?? null,
    });
    this.journaliser(
      ActionLog.CREATE_CONSENTEMENT,
      `eleve:${dto.eleveId}`,
      req,
    );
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
    await this.consentsService.assertAcces(eleveId, ecoleId, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
    const result = await this.registre.retirer(
      ecoleId,
      eleveId,
      'DROIT_IMAGE',
      {
        par: req.user.email ?? req.user.userId,
      },
    );
    this.journaliser(ActionLog.REVOKE_CONSENTEMENT, `eleve:${eleveId}`, req);
    return result;
  }
}
