import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ConsentsService } from './consentements.service';
import { RegistreConsentementsService } from './registre-consentements.service';
import {
  DefinirDocumentEcoleDto,
  EnregistrerConsentementDto,
  RetirerConsentementDto,
} from './dto/enregistrer-consentement.dto';
import {
  TYPES_CONSENTEMENT,
  type TypeConsentement,
} from './consentement.schema';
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

/**
 * Registre des sept consentements et documents versionnés de l'école.
 *
 * Contrôleur distinct de `ConsentsController` — qui ne porte que le droit à
 * l'image — pour que `GET /documents` n'entre pas en collision avec le
 * `GET /:eleveId` historique : Nest résout dans l'ordre de déclaration, et
 * « documents » aurait été lu comme un identifiant d'élève.
 *
 * L'école vient du JWT ; le périmètre par élève (parent → son enfant,
 * enseignant → ses sections) est réappliqué à chaque route.
 */
@Controller(['api/v1/registre-consentements', 'api/v2/registre-consentements'])
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class RegistreConsentementsController {
  constructor(
    private readonly registre: RegistreConsentementsService,
    private readonly consents: ConsentsService,
    private readonly logs: LogsService,
  ) {}

  /** GET /documents — versions des documents opposables de l'école. */
  @Get('documents')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  listerDocuments(@CurrentEcole() ecoleId: string) {
    return this.registre.listerDocuments(ecoleId);
  }

  /**
   * POST /documents — publie une version. L'ancienne est désactivée mais
   * conservée : des consentements passés la référencent.
   */
  @Post('documents')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  definirDocument(
    @CurrentEcole() ecoleId: string,
    @Body() dto: DefinirDocumentEcoleDto,
  ) {
    return this.registre.definirDocument(ecoleId, dto.code, dto.version, {
      minioPath: dto.minioPath ?? null,
    });
  }

  /**
   * GET /:eleveId — les sept consentements, y compris ceux jamais
   * renseignés : leur absence est une information, pas un vide.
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
  async lister(
    @Param('eleveId', ParseObjectIdPipe) eleveId: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    await this.consents.assertAcces(eleveId, ecoleId, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
    const resultat = await this.registre.lister(ecoleId, eleveId);
    this.journaliser(ActionLog.ACCESS_CONSENTEMENT, `eleve:${eleveId}`, req);

    // L'historique porte l'identité de l'agent ayant agi. Une famille n'a
    // pas à connaître les adresses professionnelles du personnel : elle voit
    // quoi et quand, pas qui.
    const estPersonnel = (req.user.roles ?? []).some(
      (role) => role !== 'PARENT',
    );
    if (estPersonnel) return resultat;
    return resultat.map((consentement) => ({
      ...consentement,
      historique: consentement.historique.map((evenement) => ({
        ...evenement,
        par: null,
      })),
    }));
  }

  /** POST / — enregistre un accord OU un refus explicite. */
  @Post()
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  async enregistrer(
    @CurrentEcole() ecoleId: string,
    @Body() dto: EnregistrerConsentementDto,
    @Request() req: AuthRequest,
  ) {
    await this.consents.assertAcces(dto.eleveId, ecoleId, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
    const resultat = await this.registre.enregistrer({
      ecoleId,
      eleveId: dto.eleveId,
      type: dto.type,
      accord: dto.accord,
      par: req.user.email ?? req.user.userId,
      signataireNom: dto.signataireNom ?? null,
      preuve: dto.preuve ?? null,
      motif: dto.motif ?? null,
      parametres:
        dto.type === 'ADMINISTRATION_DOLIPRANE' && dto.seuilTemperature
          ? { seuilTemperature: dto.seuilTemperature }
          : undefined,
    });
    this.journaliser(
      ActionLog.CREATE_CONSENTEMENT,
      `eleve:${dto.eleveId}:${dto.type}`,
      req,
    );
    return resultat;
  }

  /**
   * DELETE /:eleveId/:type — retrait indépendant. Retirer le droit à
   * l'image ne touche pas l'autorisation de sorties.
   */
  @Delete(':eleveId/:type')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  async retirer(
    @Param('eleveId', ParseObjectIdPipe) eleveId: string,
    @Param('type') type: string,
    @CurrentEcole() ecoleId: string,
    @Body() dto: RetirerConsentementDto,
    @Request() req: AuthRequest,
  ) {
    await this.consents.assertAcces(eleveId, ecoleId, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
    // `:type` vient de l'URL : sans ce contrôle, un code inconnu produisait
    // un message parlant d'un consentement « undefined ».
    if (!(TYPES_CONSENTEMENT as readonly string[]).includes(type)) {
      throw new BadRequestException(`Type de consentement inconnu : ${type}`);
    }
    const resultat = await this.registre.retirer(
      ecoleId,
      eleveId,
      type as TypeConsentement,
      {
        motif: dto?.motif,
        par: req.user.email ?? req.user.userId,
      },
    );
    this.journaliser(
      ActionLog.REVOKE_CONSENTEMENT,
      `eleve:${eleveId}:${type}`,
      req,
    );
    return resultat;
  }

  /** Journalisation non bloquante : elle ne doit jamais faire échouer l'acte. */
  private journaliser(action: ActionLog, cible: string, req: AuthRequest) {
    this.logs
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
}
