import {
  HttpInterceptorFn,
  HttpRequest,
  HttpHandlerFn,
  HttpErrorResponse,
  HttpEvent,
  HttpResponse,
} from '@angular/common/http';
import { inject } from '@angular/core';
import { jwtDecode } from 'jwt-decode';
import { Observable, catchError, switchMap, tap, throwError } from 'rxjs';
import { accessContext, TokenStorageService } from '../auth/token-storage.service';
import { AuthService } from '../auth/auth.service';
import { environment } from '../../../environments/environment';
import { OFFLINE_REQUEST_SCOPE, offlineSessionScope } from '../services/offline-request-context';

const apiOrigin = new URL(environment.apiUrl).origin;

// Les médias signés et les services tiers ne reçoivent jamais le jeton de l’école.
function isSchoolApi(url: string): boolean {
  try {
    const target = new URL(url, window.location.origin);
    return (
      (target.origin === apiOrigin || target.origin === window.location.origin) &&
      /^\/api\/(?:v[12]|health)(?:\/|$)/.test(target.pathname) &&
      !/^\/api\/v[12]\/auth\/(?:login|refresh)\/?$/.test(target.pathname)
    );
  } catch {
    return false;
  }
}

// Le serveur reste seul juge de la validité du jeton. Cette lecture évite
// d’envoyer une vidéo entière avec une session sur le point d’expirer.
function expiresSoon(token: string): boolean {
  try {
    const { exp } = jwtDecode(token);
    return typeof exp === 'number' && exp * 1000 <= Date.now() + 15_000;
  } catch {
    return false;
  }
}

export const jwtInterceptor: HttpInterceptorFn = (
  req: HttpRequest<unknown>,
  next: HttpHandlerFn,
) => {
  const tokenStorage = inject(TokenStorageService);
  const authService = inject(AuthService);

  // Ne pas intercepter les endpoints d'auth eux-mêmes
  if (!isSchoolApi(req.url)) {
    return next(req);
  }

  const token = tokenStorage.getAccessToken();
  const space = authService.currentUser?.()?.schoolSpace;
  if (space) {
    req = req.clone({ setHeaders: { 'X-Doniso-Space': space } });
  }
  const upload = req.body instanceof FormData;
  const replayScope = req.context.get(OFFLINE_REQUEST_SCOPE) ?? offlineSessionScope(token);
  const sessionChanged = () => {
    const current = tokenStorage.getAccessToken();
    if (replayScope !== null && offlineSessionScope(current) !== replayScope) return true;
    if (token === current) return false;
    const initial = accessContext(token);
    return !initial || initial !== accessContext(current);
  };
  const sessionConflict = () =>
    new HttpErrorResponse({ status: 409, statusText: 'La session a changé' });
  const changedSessionError = () => throwError(sessionConflict);

  // Contrôler également les lectures réussies, y compris après un renouvellement.
  const send = (request: HttpRequest<unknown>) =>
    next(request).pipe(
      tap({
        next: (event) => {
          if (request.method === 'GET' && event instanceof HttpResponse && sessionChanged()) {
            throw sessionConflict();
          }
        },
        error: () => {
          if (sessionChanged()) throw sessionConflict();
        },
      }),
    );
  if (sessionChanged()) return changedSessionError();
  const authReq = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

  const retryWithFreshToken = (): Observable<HttpEvent<unknown>> => {
    if (sessionChanged()) return changedSessionError();
    const fresh = tokenStorage.getAccessToken();
    const retryReq = fresh ? req.clone({ setHeaders: { Authorization: `Bearer ${fresh}` } }) : req;
    return send(retryReq);
  };

  if (upload && token && tokenStorage.getRefreshToken() && expiresSoon(token)) {
    return authService.refreshToken().pipe(switchMap(() => retryWithFreshToken()));
  }

  return send(authReq).pipe(
    catchError((error: HttpErrorResponse) => {
      if (error.status !== 401) {
        return throwError(() => error);
      }

      // AuthService partage le renouvellement uniquement entre requêtes de la même session.
      return authService.refreshToken().pipe(switchMap(() => retryWithFreshToken()));
    }),
  );
};
