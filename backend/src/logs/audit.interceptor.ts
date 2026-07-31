import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { LogsService } from './logs.service';
import { ActionLog } from './journal-acces.schema';

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly logsService: LogsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest();
    const { method, url, user, ip, headers } = req;

    if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
      return next.handle();
    }

    return next.handle().pipe(
      tap(() => {
        if (!user) return;
        const action = this.resolveAction(method, url);
        if (!action) return;

        const ecoleId = user.ecole_id ?? user.ecoleId;
        if (!ecoleId) return;

        const resourceId = this.extractResourceId(url);

        this.logsService
          .logAudit(action, url, {
            userId: user.userId ?? user.sub,
            userEmail: user.email,
            ecoleId,
            resourceId: resourceId ?? undefined,
            ipAddress: ip ?? undefined,
            userAgent: headers['user-agent'] ?? undefined,
            impersonated: user.impersonated ?? false,
            impersonationSessionId: user.impersonationSessionId ?? null,
            impersonatedByUserId: user.impersonatedByUserId ?? null,
            impersonatedByEmail: user.impersonatedByEmail ?? null,
            impersonatedByRoles: user.impersonatedByRoles ?? [],
          })
          .catch(() => {
            /* ne pas bloquer la réponse */
          });
      }),
    );
  }

  private resolveAction(method: string, url: string): ActionLog | null {
    const path = url.split('?')[0].replace(/\/api\/v[12]/, '');

    const rules: Array<{ pattern: RegExp; method: string; action: ActionLog }> =
      [
        // Auth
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
