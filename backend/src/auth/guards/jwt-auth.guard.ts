import { ExecutionContext, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  assertSessionComplete,
  PENDING_AUTH_STEP,
  PendingAuthStep,
  SessionState,
} from '../session-policy';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  handleRequest<TUser = SessionState>(
    err: unknown,
    user: TUser,
    info: unknown,
    context: ExecutionContext,
  ): TUser {
    const authenticated = super.handleRequest<TUser>(err, user, info, context);
    const step = Reflect.getMetadata(
      PENDING_AUTH_STEP,
      context.getHandler(),
    ) as PendingAuthStep | undefined;
    assertSessionComplete(authenticated as SessionState, step);
    return authenticated;
  }
}
