import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, catchError, finalize, throwError } from 'rxjs';
import { MetricsService } from './metrics.service';

interface HttpRequestLike {
  method?: string;
}

interface HttpResponseLike {
  statusCode?: number;
}

interface HttpErrorLike {
  status?: number;
  statusCode?: number;
  getStatus?: () => number;
}

@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  constructor(private readonly metrics: MetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const http = context.switchToHttp();
    const req = http.getRequest<HttpRequestLike>();
    const res = http.getResponse<HttpResponseLike>();
    const startedAt = process.hrtime.bigint();
    const method = req.method ?? 'UNKNOWN';
    const route = `${context.getClass().name}.${String(context.getHandler().name)}`;
    let errorStatus: number | null = null;

    return next.handle().pipe(
      catchError((error: unknown) => {
        errorStatus = this.statusFromError(error);
        return throwError(() => error);
      }),
      finalize(() => {
        const elapsedSeconds =
          Number(process.hrtime.bigint() - startedAt) / 1_000_000_000;
        const status = errorStatus ?? res.statusCode ?? 200;

        try {
          this.metrics.incRequests(method, route, status);
          this.metrics.observeDuration(method, route, elapsedSeconds);
        } catch {
          // Une panne de métriques ne doit jamais bloquer une réponse métier.
        }
      }),
    );
  }

  private statusFromError(error: unknown): number {
    const candidate = error as HttpErrorLike;
    if (typeof candidate?.getStatus === 'function')
      return candidate.getStatus();
    return candidate?.status ?? candidate?.statusCode ?? 500;
  }
}
