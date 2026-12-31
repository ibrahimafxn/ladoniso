import { auditRequest } from './audit-request';
import { domainAction, resolveAction } from './audit-actions';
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

    const direct = domainAction(method, req.url.split('?')[0]);
    if (direct) {
      const actor = this.resolveActeur(req);
      if (actor?.ecoleId) {
        const { ecoleId, userId } = actor;
        return new Observable((subscriber) => {
          const actions = new Set<ActionLog>();
          return auditRequest.run({ ecoleId, userId, actions }, () =>
            next
              .handle()
              .pipe(
                tap({
                  next: (body) => {
                    if (actions.has(direct)) return;
                    if (
                      direct === ActionLog.UPDATE_SANTE &&
                      actions.has(ActionLog.CREATE_SANTE)
                    )
                      return;
                    this.trackMutation(req, res, startedAt, body, null);
                  },
                  error: (err) =>
                    this.trackMutation(req, res, startedAt, null, err),
                }),
              )
              .subscribe(subscriber),
          );
        });
      }
    }
    if (
      method === 'GET' &&
      !direct &&
      resolveAction(method, req.url) === ActionLog.READ
    ) {
      return next.handle().pipe(
        tap({
          next: () => this.trackConsultation(req, res, startedAt, null),
          error: (err) => this.trackConsultation(req, res, startedAt, err),
        }),
      );
    }

    if (method !== 'GET' && !MUTATING_METHODS.includes(method)) {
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
    const resource = url.split('?')[0];
    const direct = domainAction(method, resource);
    const action = direct ?? resolveAction(method, resource, body);
    const path = this.normalizePath(resource);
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
          targetLabel: resource,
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
      .logAudit(action, resource, {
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

  private extractResourceId(url: string): string | null {
    const parts = url.split('?')[0].split('/').filter(Boolean);
    return parts.reverse().find((part) => /^[a-f0-9]{24}$/i.test(part)) ?? null;
  }
}
