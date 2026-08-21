import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { TenantContext } from '../../common/tenant-context';
import type { AuthRequest } from '../interfaces/auth-request.interface';

export function extractCurrentEcole(
  _data: unknown,
  ctx: ExecutionContext,
): string {
  const req = ctx.switchToHttp().getRequest<AuthRequest>();
  return new TenantContext(req.user).requireEcoleId();
}

export const CurrentEcole = createParamDecorator(extractCurrentEcole);
