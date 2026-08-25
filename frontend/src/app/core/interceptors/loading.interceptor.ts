import {
  HttpContextToken,
  HttpHandlerFn,
  HttpInterceptorFn,
  HttpRequest,
} from '@angular/common/http';
import { inject } from '@angular/core';
import { finalize } from 'rxjs';
import { environment } from '../../../environments/environment';
import { PageLoadingService } from '../services/page-loading.service';

const SILENT_URL_PARTS = ['/auth/refresh'];

/**
 * Une requête portant ce contexte ne doit pas maintenir le bandeau global.
 *
 * À réserver aux chargements secondaires qui possèdent déjà leur propre état
 * local (upload d'une pièce, complétude, liste des pièces, etc.).
 */
export const SKIP_GLOBAL_LOADING = new HttpContextToken<boolean>(() => false);

function isApiRequest(req: HttpRequest<unknown>): boolean {
  return (
    req.url.startsWith(environment.apiUrl) ||
    req.url.includes('/api/v1/') ||
    req.url.includes('/api/v2/')
  );
}

export const loadingInterceptor: HttpInterceptorFn = (
  req: HttpRequest<unknown>,
  next: HttpHandlerFn,
) => {
  if (
    req.context.get(SKIP_GLOBAL_LOADING) ||
    !isApiRequest(req) ||
    SILENT_URL_PARTS.some((part) => req.url.includes(part))
  ) {
    return next(req);
  }

  const stop = inject(PageLoadingService).start();
  return next(req).pipe(finalize(stop));
};
