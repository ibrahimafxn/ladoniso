import {
  HttpContext,
  HttpContextToken,
  HttpEvent,
  HttpResponse,
  HttpInterceptorFn,
} from '@angular/common/http';
import { InjectionToken, inject } from '@angular/core';
import { Observable, finalize, share, tap } from 'rxjs';
import { SKIP_GLOBAL_LOADING } from './loading.interceptor';

const SHARE_READ = new HttpContextToken(() => false);
const pendingReads = new InjectionToken<Map<string, Observable<HttpEvent<unknown>>>>(
  'pendingReads',
  {
    providedIn: 'root',
    factory: () => new Map(),
  },
);

export function sharedRead(background = false) {
  return new HttpContext().set(SHARE_READ, true).set(SKIP_GLOBAL_LOADING, background);
}

// Après jwtInterceptor. Aucune réponse conservée après livraison ou annulation.
export const sharedReadInterceptor: HttpInterceptorFn = (req, next) => {
  const pending = inject(pendingReads);
  if (req.method !== 'GET') {
    pending.clear();
    return next(req);
  }
  if (!req.context.get(SHARE_READ)) return next(req);
  const key = JSON.stringify([req.headers.get('Authorization'), req.headers.get('X-Doniso-Space'), req.urlWithParams]);
  const existing = pending.get(key);
  if (existing) return existing;
  const remove = () => {
    if (pending.get(key) === request) pending.delete(key);
  };
  const request = next(req).pipe(
    tap({
      next: (event) => {
        if (event instanceof HttpResponse) remove();
      },
      complete: remove,
      error: remove,
    }),
    finalize(remove),
    share(),
  );
  pending.set(key, request);
  return request;
};
