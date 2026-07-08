import { HttpHandlerFn, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { finalize } from 'rxjs';
import { environment } from '../../../environments/environment';
import { PageLoadingService } from '../services/page-loading.service';

const SILENT_URL_PARTS = ['/auth/refresh'];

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
  if (!isApiRequest(req) || SILENT_URL_PARTS.some((part) => req.url.includes(part))) {
    return next(req);
  }

  const stop = inject(PageLoadingService).start();
  return next(req).pipe(finalize(stop));
};
