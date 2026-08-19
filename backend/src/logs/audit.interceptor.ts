import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { LogsService } from './logs.service';
import { AdminAuditService } from '../admin/admin-audit.service';
import { ActionLog } from './journal-acces.schema';

/** Méthodes considérées comme mutantes (journalisation chaînée). */
const MUTATING_METHODS = ['POST', 'PATCH', 'PUT', 'DELETE'];

/**
 * Lectures exclues de la journalisation des consultations. Ce sont des
 * appels de sonde ou de polling qui n'expriment aucune intention métier :
 * les tracer noierait le journal (le bandeau de navigation interroge
 * `/notifications/non-lues` toutes les 60 s, soit ~1 400 entrées par
 * utilisateur et par jour) sans rien apporter à l'analyse d'usage.
 */
const CONSULTATION_IGNORE: RegExp[] = [
  /^\/api\/health/,
  /^\/metrics/,
  /^\/notifications\/non-lues$/,
];

/**
 * Sous-ensemble de la requête HTTP réellement consommé par l'audit. Typé
 * explicitement plutôt qu'en `any` : les champs lus ici viennent du JWT et
 * des en-têtes, une faute de frappe y passerait sinon inaperçue.
 */
interface RequeteAudit {
  method: string;
  url: string;
  ip?: string;
  headers?: Record<string, string | string[] | undefined>;
  user?: {
    userId?: string;
    sub?: string;
    email?: string;
    roles?: string[];
    realm_access?: { roles?: string[] };
    ecole_id?: string;
    ecoleId?: string;
    impersonated?: boolean;
    impersonationSessionId?: string | null;
    impersonatedByUserId?: string | null;
    impersonatedByEmail?: string | null;
    impersonatedByRoles?: string[];
  };
}

interface ReponseAudit {
  statusCode?: number;
}

interface ActeurAudit {
  userId: string;
  userEmail?: string;
  roles: string[];
  ecoleId: string | null;
  impersonated: boolean;
  impersonationSessionId: string | null;
  impersonatedByUserId: string | null;
  impersonatedByEmail: string | null;
  impersonatedByRoles: string[];
}

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly logsService: LogsService,
    private readonly adminAudit?: AdminAuditService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const http = context.switchToHttp();
    const req = http.getRequest<RequeteAudit>();
    const res =
      typeof http.getResponse === 'function'
        ? http.getResponse<ReponseAudit>()
        : undefined;
    const method = req.method;
    const startedAt = Date.now();

    if (method === 'GET') {
      return next.handle().pipe(
        tap({
          next: () => this.trackConsultation(req, res, startedAt, null),
          error: (err) => this.trackConsultation(req, res, startedAt, err),
        }),
      );
    }

    if (!MUTATING_METHODS.includes(method)) {
      return next.handle();
    }

    return next.handle().pipe(
      tap({
        next: (body) => this.trackMutation(req, res, startedAt, body, null),
        error: (err) => this.trackMutation(req, res, startedAt, null, err),
      }),
    );
  }

  // ── Consultations (GET) ────────────────────────────────────────────────
  private trackConsultation(
    req: RequeteAudit,
    res: ReponseAudit | undefined,
    startedAt: number,
    error: unknown,
  ): void {
    const acteur = this.resolveActeur(req);
    if (!acteur) return;
    const path = this.normalizePath(req.url);
    if (CONSULTATION_IGNORE.some((rx) => rx.test(path))) return;

    this.logsService.logConsultation({
      userId: acteur.userId,
      userEmail: acteur.userEmail ?? null,
      roles: acteur.roles,
      ecoleId: acteur.ecoleId,
      // Chemin SANS la query string : une recherche (`?q=Diallo`) ou un
      // filtre par e-mail y déposerait des données personnelles en clair,
      // sur toutes les lectures et pour 90 jours. L'identifiant de ressource
      // utile est conservé à part dans `resourceId`.
      ressource: path,
      resourceId: this.extractResourceId(req.url) ?? null,
      module: this.extractModule(path),
      method: 'GET',
      statusCode: this.resolveStatus(res, error, 200),
      success: !error,
      durationMs: Date.now() - startedAt,
      ipAddress: this.resolveIp(req),
      userAgent: this.userAgent(req),
      impersonated: acteur.impersonated,
      impersonationSessionId: acteur.impersonationSessionId,
      impersonatedByUserId: acteur.impersonatedByUserId,
      impersonatedByEmail: acteur.impersonatedByEmail,
      impersonatedByRoles: acteur.impersonatedByRoles,
    });
  }

  // ── Mutations (POST/PATCH/PUT/DELETE) ──────────────────────────────────
  private trackMutation(
    req: RequeteAudit,
    res: ReponseAudit | undefined,
    startedAt: number,
    body: unknown,
    error: unknown,
  ): void {
    const acteur = this.resolveActeur(req);
    if (!acteur) return;
    const { method, url } = req;
    const action = this.resolveAction(method, url);
    if (!action) return;

    const path = this.normalizePath(url);
    const statusCode = this.resolveStatus(
      res,
      error,
      method === 'POST' ? 201 : 200,
    );
    const resourceId =
      this.extractResourceId(url) ?? this.extractCreatedId(body) ?? undefined;

    // Acteur hors établissement (SUPER_ADMIN, profils institutionnels) :
    // aucune chaîne tenant ne peut l'accueillir — on bascule sur la chaîne
    // plateforme `admin_audit`, déjà agrégée par l'export DISI.
    if (!acteur.ecoleId) {
      void this.adminAudit
        ?.log({
          actorId: acteur.userId,
          actorEmail: acteur.userEmail ?? 'inconnu',
          actorRoles: acteur.roles,
          action: `JOURNAL.${action}`,
          targetId: resourceId ?? null,
          targetLabel: url,
          metadata: {
            method,
            statusCode,
            success: !error,
            durationMs: Date.now() - startedAt,
            module: this.extractModule(path),
          },
          ip: this.resolveIp(req),
          userAgent: this.userAgent(req),
        })
        .catch(() => {
          /* ne pas bloquer la réponse */
        });
      return;
    }

    this.logsService
      .logAudit(action, url, {
        userId: acteur.userId,
        userEmail: acteur.userEmail,
        roles: acteur.roles,
        ecoleId: acteur.ecoleId,
        resourceId,
        method,
        statusCode,
        success: !error,
        durationMs: Date.now() - startedAt,
        module: this.extractModule(path),
        ipAddress: this.resolveIp(req) ?? undefined,
        userAgent: this.userAgent(req) ?? undefined,
        impersonated: acteur.impersonated,
        impersonationSessionId: acteur.impersonationSessionId,
        impersonatedByUserId: acteur.impersonatedByUserId,
        impersonatedByEmail: acteur.impersonatedByEmail,
        impersonatedByRoles: acteur.impersonatedByRoles,
      })
      .catch(() => {
        /* ne pas bloquer la réponse */
      });
  }

  // ── Extraction du contexte acteur ──────────────────────────────────────
  private resolveActeur(req: RequeteAudit): ActeurAudit | null {
    const user = req?.user;
    if (!user) return null;
    const userId = user.userId ?? user.sub;
    if (!userId) return null;
    return {
      userId,
      userEmail: user.email,
      roles: user.roles ?? user.realm_access?.roles ?? [],
      ecoleId: user.ecole_id ?? user.ecoleId ?? null,
      impersonated: user.impersonated ?? false,
      impersonationSessionId: user.impersonationSessionId ?? null,
      impersonatedByUserId: user.impersonatedByUserId ?? null,
      impersonatedByEmail: user.impersonatedByEmail ?? null,
      impersonatedByRoles: user.impersonatedByRoles ?? [],
    };
  }

  private userAgent(req: RequeteAudit): string | null {
    const ua = req.headers?.['user-agent'];
    return typeof ua === 'string' ? ua : null;
  }

  private resolveIp(req: RequeteAudit): string | null {
    const xff = req?.headers?.['x-forwarded-for'];
    const first = Array.isArray(xff)
      ? xff[0]
      : typeof xff === 'string'
        ? xff.split(',')[0]?.trim()
        : null;
    return first ?? req?.ip ?? null;
  }

  private resolveStatus(
    res: ReponseAudit | undefined,
    error: unknown,
    fallback: number,
  ): number {
    if (error) {
      const err = error as { status?: number; statusCode?: number };
      return err?.status ?? err?.statusCode ?? 500;
    }
    return res?.statusCode ?? fallback;
  }

  /** Retire le préfixe de version pour appliquer les règles sur un chemin stable. */
  private normalizePath(url: string): string {
    return url.split('?')[0].replace(/\/api\/v[12]/, '');
  }

  /**
   * Module métier = premier segment du chemin normalisé. Alimente les
   * statistiques « quels modules sont réellement utilisés ».
   */
  private extractModule(path: string): string | null {
    const first = path.split('/').filter(Boolean)[0];
    if (!first) return null;
    return first === 'api'
      ? (path.split('/').filter(Boolean)[1] ?? null)
      : first;
  }

  /**
   * Identifiant de la ressource créée, lu dans le corps de réponse d'un POST.
   * Sans cela un `POST /eleves` ne dirait jamais QUEL élève a été créé.
   */
  private extractCreatedId(body: unknown): string | null {
    if (!body || typeof body !== 'object') return null;
    const b = body as Record<string, unknown>;
    const candidate = b._id ?? b.id;
    if (typeof candidate === 'string') {
      return /^[a-f0-9]{24}$/.test(candidate) ? candidate : null;
    }
    // ObjectId Mongo : on passe par `toHexString()` plutôt que par une
    // stringification générique, qui rendrait « [object Object] » sur tout
    // autre objet renvoyé par un contrôleur.
    const hex = (candidate as { toHexString?: () => string } | null)
      ?.toHexString;
    if (typeof hex === 'function') {
      const asString = hex.call(candidate);
      return /^[a-f0-9]{24}$/.test(asString) ? asString : null;
    }
    return null;
  }

  private resolveAction(method: string, url: string): ActionLog | null {
    const path = this.normalizePath(url);

    const rules: Array<{ pattern: RegExp; method: string; action: ActionLog }> =
      [
        // Auth — RÈGLE JAMAIS ATTEINTE, conservée pour la lisibilité du
        // tableau : `/auth/login` est une route publique, `req.user` est donc
        // absent et `resolveActeur()` sort avant d'arriver ici. La source de
        // vérité des évènements d'authentification est
        // `AuthService.journaliserAuth()` (LOGIN / LOGIN_FAILED / LOGOUT).
        { pattern: /^\/auth\/login$/, method: 'POST', action: ActionLog.LOGIN },
        // Élèves
        {
          pattern: /^\/eleves$/,
          method: 'POST',
          action: ActionLog.CREATE_ELEVE,
        },
        {
          pattern: /^\/eleves\/[^/]+$/,
          method: 'PATCH',
          action: ActionLog.UPDATE_ELEVE,
        },
        {
          pattern: /^\/eleves\/[^/]+$/,
          method: 'DELETE',
          action: ActionLog.DELETE_ELEVE,
        },
        // Sections
        {
          pattern: /^\/sections$/,
          method: 'POST',
          action: ActionLog.CREATE_SECTION,
        },
        {
          pattern: /^\/sections\/[^/]+$/,
          method: 'PATCH',
          action: ActionLog.UPDATE_SECTION,
        },
        {
          pattern: /^\/sections\/[^/]+$/,
          method: 'DELETE',
          action: ActionLog.DELETE_SECTION,
        },
        // Présences
        {
          pattern: /^\/presences$/,
          method: 'POST',
          action: ActionLog.CREATE_PRESENCE,
        },
        {
          pattern: /^\/presences\/bulk$/,
          method: 'POST',
          action: ActionLog.CREATE_PRESENCE,
        },
        {
          pattern: /^\/presences\/qr\/scan$/,
          method: 'POST',
          action: ActionLog.CREATE_PRESENCE,
        },
        {
          pattern: /^\/presences/,
          method: 'PATCH',
          action: ActionLog.UPDATE_PRESENCE,
        },
        // Infrastructures
        {
          pattern: /^\/facilities$/,
          method: 'POST',
          action: ActionLog.CREATE_INFRASTRUCTURE,
        },
        {
          pattern: /^\/facilities\/[^/]+$/,
          method: 'PATCH',
          action: ActionLog.UPDATE_INFRASTRUCTURE,
        },
        {
          pattern: /^\/facilities\/[^/]+$/,
          method: 'DELETE',
          action: ActionLog.DELETE_INFRASTRUCTURE,
        },
        {
          pattern: /^\/infrastructures$/,
          method: 'POST',
          action: ActionLog.CREATE_INFRASTRUCTURE,
        },
        {
          pattern: /^\/infrastructures\/[^/]+$/,
          method: 'PATCH',
          action: ActionLog.UPDATE_INFRASTRUCTURE,
        },
        {
          pattern: /^\/infrastructures\/[^/]+$/,
          method: 'DELETE',
          action: ActionLog.DELETE_INFRASTRUCTURE,
        },
        // Utilisateurs
        {
          pattern: /^\/utilisateurs$/,
          method: 'POST',
          action: ActionLog.CREATE_UTILISATEUR,
        },
        {
          pattern: /^\/utilisateurs\/[^/]+$/,
          method: 'PATCH',
          action: ActionLog.UPDATE_UTILISATEUR,
        },
        {
          pattern: /^\/utilisateurs\/[^/]+$/,
          method: 'DELETE',
          action: ActionLog.DELETE_UTILISATEUR,
        },
        // Inscriptions
        {
          pattern: /^\/inscriptions$/,
          method: 'POST',
          action: ActionLog.CREATE_INSCRIPTION,
        },
        {
          pattern: /^\/inscriptions\/[^/]+$/,
          method: 'DELETE',
          action: ActionLog.DELETE_INSCRIPTION,
        },
        // Invitations
        {
          pattern: /^\/invitations\/create$/,
          method: 'POST',
          action: ActionLog.CREATE_UTILISATEUR,
        },
        {
          pattern: /^\/invitations\/revoke\/[^/]+$/,
          method: 'POST',
          action: ActionLog.DELETE_UTILISATEUR,
        },
        // Messages
        {
          pattern: /^\/messages$/,
          method: 'POST',
          action: ActionLog.CREATE_MESSAGE,
        },
        {
          pattern: /^\/messages\/[^/]+$/,
          method: 'DELETE',
          action: ActionLog.DELETE_MESSAGE,
        },
        // Agenda
        {
          pattern: /^\/agenda$/,
          method: 'POST',
          action: ActionLog.CREATE_AGENDA,
        },
        {
          pattern: /^\/agenda\/[^/]+$/,
          method: 'PATCH',
          action: ActionLog.UPDATE_AGENDA,
        },
        {
          pattern: /^\/agenda\/[^/]+$/,
          method: 'DELETE',
          action: ActionLog.DELETE_AGENDA,
        },
        // Acquis
        {
          pattern: /^\/acquis$/,
          method: 'POST',
          action: ActionLog.CREATE_ACQUIS,
        },
        {
          pattern: /^\/acquis\/[^/]+$/,
          method: 'PATCH',
          action: ActionLog.UPDATE_ACQUIS,
        },
        // Portfolio
        {
          pattern: /^\/portfolio$/,
          method: 'POST',
          action: ActionLog.CREATE_PORTFOLIO,
        },
        {
          pattern: /^\/portfolio\/[^/]+$/,
          method: 'DELETE',
          action: ActionLog.DELETE_PORTFOLIO,
        },
        // Santé
        {
          pattern: /^\/sante$/,
          method: 'POST',
          action: ActionLog.CREATE_SANTE,
        },
        {
          pattern: /^\/sante/,
          method: 'PATCH',
          action: ActionLog.UPDATE_SANTE,
        },
        // Référentiel
        {
          pattern: /^\/referentiel$/,
          method: 'POST',
          action: ActionLog.CREATE_COMPETENCE,
        },
        {
          pattern: /^\/referentiel\/[^/]+$/,
          method: 'PATCH',
          action: ActionLog.UPDATE_COMPETENCE,
        },
        {
          pattern: /^\/referentiel\/[^/]+$/,
          method: 'DELETE',
          action: ActionLog.DELETE_COMPETENCE,
        },
        // Galerie
        {
          pattern: /^\/galerie$/,
          method: 'POST',
          action: ActionLog.CREATE_GALERIE,
        },
        {
          pattern: /^\/galerie\/[^/]+$/,
          method: 'DELETE',
          action: ActionLog.DELETE_GALERIE,
        },
        // Emploi du temps
        {
          pattern: /^\/emploi-du-temps$/,
          method: 'POST',
          action: ActionLog.CREATE_EMPLOI_DU_TEMPS,
        },
        {
          pattern: /^\/emploi-du-temps\/[^/]+$/,
          method: 'PATCH',
          action: ActionLog.UPDATE_EMPLOI_DU_TEMPS,
        },
        {
          pattern: /^\/emploi-du-temps\/[^/]+$/,
          method: 'DELETE',
          action: ActionLog.DELETE_EMPLOI_DU_TEMPS,
        },
        // Famille
        {
          pattern: /^\/famille/,
          method: 'POST',
          action: ActionLog.UPDATE_FAMILLE,
        },
        {
          pattern: /^\/famille/,
          method: 'PATCH',
          action: ActionLog.UPDATE_FAMILLE,
        },
        // Consentements
        {
          pattern: /^\/consentements$/,
          method: 'POST',
          action: ActionLog.CREATE_CONSENTEMENT,
        },
        {
          pattern: /^\/consentements\/[^/]+\/revoke$/,
          method: 'POST',
          action: ActionLog.REVOKE_CONSENTEMENT,
        },
        // Export
        { pattern: /^\/export/, method: 'POST', action: ActionLog.EXPORT },
        // Cantine — menus
        {
          pattern: /^\/cantine$/,
          method: 'POST',
          action: ActionLog.CREATE_CANTINE,
        },
        {
          pattern: /^\/cantine\/[^/]+$/,
          method: 'PATCH',
          action: ActionLog.UPDATE_CANTINE,
        },
        {
          pattern: /^\/cantine\/[^/]+$/,
          method: 'DELETE',
          action: ActionLog.DELETE_CANTINE,
        },
        // Cantine — saisie journalière des repas
        {
          pattern: /^\/cantine\/repas\/[^/]+$/,
          method: 'PATCH',
          action: ActionLog.SAISIE_REPAS_CANTINE,
        },
      ];

    for (const rule of rules) {
      if (rule.method === method && rule.pattern.test(path)) {
        return rule.action;
      }
    }

    return method === 'DELETE' ? ActionLog.DELETE : ActionLog.MUTATION;
  }

  private extractResourceId(url: string): string | null {
    const parts = url.split('?')[0].split('/').filter(Boolean);
    const last = parts[parts.length - 1];
    return last && /^[a-f0-9]{24}$/.test(last) ? last : null;
  }
}
