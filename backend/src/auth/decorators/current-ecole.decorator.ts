import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthRequest } from '../interfaces/auth-request.interface';

export const CurrentEcole = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const req = ctx.switchToHttp().getRequest<AuthRequest>();
    return req.user?.ecoleId ?? '';
  },
);
