import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { TenantContext } from '../../common/tenant-context';
import type { AuthRequest } from '../interfaces/auth-request.interface';

export function extractCurrentTenant(
  _data: unknown,
  ctx: ExecutionContext,
): TenantContext {
  const req = ctx.switchToHttp().getRequest<AuthRequest>();
  return new TenantContext(req.user);
}

export const CurrentTenant = createParamDecorator(extractCurrentTenant);
