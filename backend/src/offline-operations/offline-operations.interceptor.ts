import {
  BadRequestException,
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { from, lastValueFrom, Observable } from 'rxjs';
import { OfflineOperationsService } from './offline-operations.service';

function canonical(value: unknown): string {
  if (value === undefined) return 'null';
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object')
    return `{${Object.keys(value)
      .sort()
      .map(
        (key) =>
          `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`,
      )
      .join(',')}}`;
  return JSON.stringify(value);
}

@Injectable()
export class OfflineOperationsInterceptor implements NestInterceptor {
  protected multipart = false;
  constructor(private operations: OfflineOperationsService) {}
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest();
    const key = request.headers['idempotency-key'];
    if (
      !key ||
      !['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method) ||
      !/^\/api\/v[12]\/(presences|pointage|acquis|appreciations)(\/|\?|$)/.test(
        request.originalUrl ?? request.url,
      )
    )
      return next.handle();
    if (typeof key !== 'string' || !/^[a-zA-Z0-9-]{16,100}$/.test(key))
      throw new BadRequestException('Identifiant de synchronisation invalide.');
    const user = request.user;
    if (!user?.userId || !user.ecoleId)
      throw new BadRequestException('Session école requise.');
    const scope = JSON.stringify([
      user.userId,
      String(user.ecoleId),
      user.impersonationSessionId ?? null,
    ]);
    const file = request.file;
    const isMultipart = request.headers['content-type']?.startsWith(
      'multipart/form-data',
    );
    if (isMultipart && !this.multipart) return next.handle();
    const fingerprint = createHash('sha256')
      .update(
        canonical({
          method: request.method,
          url: request.originalUrl ?? request.url,
          body: request.body,
          file: file
            ? {
                sha256: createHash('sha256').update(file.buffer).digest('hex'),
                filename: file.originalname,
                mimetype: file.mimetype,
              }
            : undefined,
        }),
      )
      .digest('hex');
    const response = context.switchToHttp().getResponse();
    return from(
      this.operations
        .execute(scope, key, fingerprint, async () => ({
          status: response.statusCode,
          body: await lastValueFrom(next.handle()),
        }))
        .then((result) => {
          response.status(result.status);
          return result.body;
        }),
    );
  }
}

/** Must run after FileInterceptor, before the controller / object storage. */
@Injectable()
export class OfflineMultipartOperationsInterceptor extends OfflineOperationsInterceptor {
  protected override multipart = true;
}
