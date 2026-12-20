import { schoolSpace } from '../auth/school-space';
import {
  HttpErrorResponse,
  HttpHandlerFn,
  HttpHeaders,
  HttpInterceptorFn,
  HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import { inject, Injector } from '@angular/core';
import { from, of, throwError } from 'rxjs';
import { catchError, map, switchMap, tap } from 'rxjs/operators';
import { TokenStorageService } from '../auth/token-storage.service';
import type { OfflineCachedResponse } from '../services/offline-db.service';
import {
  OFFLINE_REQUEST_SCOPE,
  OFFLINE_REQUEST_SUMMARY,
} from '../services/offline-request-context';

/** Méthodes mutantes qui doivent être mises en file d'attente hors-ligne */
const QUEUEABLE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Routes critiques concernées par le mode offline */
const OFFLINE_PATHS = ['/presences', '/pointage', '/acquis', '/appreciations'];

/** Durée de conservation des lectures utilisées hors-ligne. */
const READ_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function isCriticalRoute(url: string): boolean {
  return OFFLINE_PATHS.some((p) => url.includes(p));
}

function isCacheableRead(req: HttpRequest<unknown>): boolean {
  const path = new URL(req.url, window.location.origin).pathname;
  return (
    req.method === 'GET' &&
    req.responseType === 'json' &&
    // Liste explicite : aucune fiche élève, santé, famille, message ou URL de pièce.
    /\/api\/v1\/sections\/?$/.test(path)
  );
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const payload = token.split('.')[1];
  if (!payload) return null;
  try {
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    return JSON.parse(atob(padded)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function cacheScopeFromToken(token: string | null): string | null {
  if (!token) return null;
  const payload = decodeJwtPayload(token);
  if (
    !payload ||
    !payload['sub'] ||
    !payload['ecole_id'] ||
    typeof payload['exp'] !== 'number' ||
    payload['exp'] * 1000 <= Date.now() ||
    payload['must_change_password'] ||
    payload['mfa_setup_required'] ||
    (payload['mfa_required'] && !payload['mfa_verified'])
  )
    return null;
  const roles = ((payload['realm_access'] as { roles?: unknown[] } | undefined)?.roles ?? [])
    .map((role) => String(role))
    .sort()
    .join(',');
  return [
    payload['sub'],
    payload['ecole_id'],
    roles,
    payload['impersonation_session_id'] ?? '',
    ...(schoolSpace(payload) ? [schoolSpace(payload)] : []),
  ].join('|');
}

function cacheKeyFor(req: HttpRequest<unknown>, scope: string): string {
  return `${scope}::${req.method}::${req.urlWithParams}`;
}

async function readCachedResponse(
  injector: Injector,
  key: string,
): Promise<OfflineCachedResponse | null> {
  try {
    const { OfflineDbService } = await import('../services/offline-db.service');
    const cached = await injector.get(OfflineDbService).getCachedResponse(key);
    if (!cached || Date.now() - cached.savedAt > READ_CACHE_MAX_AGE_MS) return null;
    return cached;
  } catch {
    return null;
  }
}

function responseFromCache(cached: OfflineCachedResponse): HttpResponse<unknown> {
  return new HttpResponse({
    body: JSON.parse(cached.body),
    status: cached.status,
    statusText: cached.statusText,
    url: cached.url,
    headers: new HttpHeaders({ 'x-doniso-offline-cache': 'true' }),
  });
}

async function cacheHttpResponse(
  injector: Injector,
  key: string,
  scope: string,
  event: HttpResponse<unknown>,
  isCurrentSession: () => boolean,
): Promise<void> {
  if (event.status < 200 || event.status >= 300) return;
  try {
    const { OfflineDbService } = await import('../services/offline-db.service');
    if (!isCurrentSession()) return;
    const db = injector.get(OfflineDbService);
    await db.putCachedResponse({
      key,
      scope,
      url: event.url ?? '',
      body: JSON.stringify(event.body ?? null),
      status: event.status,
      statusText: event.statusText,
      savedAt: Date.now(),
    });
    // Couvre également une déconnexion survenue pendant l'écriture IndexedDB.
    if (!isCurrentSession()) await db.clearCachedResponses();
  } catch {
    // Le cache offline ne doit jamais casser la navigation en ligne.
  }
}

export const offlineInterceptor: HttpInterceptorFn = (
  req: HttpRequest<unknown>,
  next: HttpHandlerFn,
) => {
  const injector = inject(Injector);
  const storage = inject(TokenStorageService);
  const token = storage.getAccessToken();

  const scope = cacheScopeFromToken(token);
  if (isCacheableRead(req) && scope) {
    const isCurrentSession = () =>
      storage.getAccessToken() === token && cacheScopeFromToken(token) === scope;
    const key = cacheKeyFor(req, scope);

    if (!navigator.onLine) {
      return from(readCachedResponse(injector, key)).pipe(
        switchMap((cached) =>
          cached && isCurrentSession() ? of(responseFromCache(cached)) : next(req),
        ),
      );
    }

    return next(req).pipe(
      tap((event) => {
        if (event instanceof HttpResponse) {
          void cacheHttpResponse(injector, key, scope, event, isCurrentSession);
        }
      }),
      catchError((error: unknown) => {
        if (error instanceof HttpErrorResponse && error.status === 0) {
          return from(readCachedResponse(injector, key)).pipe(
            switchMap((cached) =>
              cached && isCurrentSession()
                ? of(responseFromCache(cached))
                : throwError(() => error),
            ),
          );
        }
        return throwError(() => error);
      }),
    );
  }

  if (navigator.onLine || !QUEUEABLE_METHODS.has(req.method) || !isCriticalRoute(req.url)) {
    return next(req);
  }

  // Hors-ligne + mutation critique → on met en queue
  if (req.context.get(OFFLINE_REQUEST_SCOPE)) {
    return throwError(() => new HttpErrorResponse({ status: 0, statusText: 'Hors ligne' }));
  }
  return from(import('../services/offline-sync.service')).pipe(
    switchMap(({ OfflineSyncService }) =>
      from(
        injector
          .get(OfflineSyncService)
          .enqueue(
            req.urlWithParams,
            req.method,
            req.body,
            token ?? '',
            req.context.get(OFFLINE_REQUEST_SUMMARY) ?? undefined,
          ),
      ),
    ),
    map(() => new HttpResponse({ status: 202, body: { queued: true } })),
  );
};
