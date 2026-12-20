import {
  ExecutionContext,
  Injectable,
  ForbiddenException,
} from '@nestjs/common';
import { schoolSpaceRoles } from '../school-space';
import { AuthGuard } from '@nestjs/passport';
import {
  RECENT_AUTH,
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
    if (Reflect.getMetadata(RECENT_AUTH, context.getHandler())) {
      const authTime = (authenticated as { authTime?: number }).authTime ?? 0;
      if (
        !authTime ||
        Date.now() / 1000 - authTime > 900 ||
        authTime > Date.now() / 1000 + 30
      )
        throw new ForbiddenException(
          'Reconnectez-vous et validez la MFA avant cette opération sensible (authentification de moins de 15 minutes requise).',
        );
    }
    const support = authenticated as { impersonationReadOnly?: boolean };
    if (
      support.impersonationReadOnly &&
      !['GET', 'HEAD', 'OPTIONS'].includes(
        context.switchToHttp().getRequest().method,
      ) &&
      step !== 'logout'
    ) {
      throw new ForbiddenException(
        'Session d’assistance en lecture seule. Revenez en supervision pour demander un accès en modification.',
      );
    }
    const session = authenticated as { roles?: string[]; ecoleId?: string };
    if (!session.ecoleId || !session.roles?.includes('PARENT')) return authenticated;
    const request = context.switchToHttp().getRequest();
    const roles = schoolSpaceRoles(session.roles, request.headers?.['x-doniso-space']);
    return { ...authenticated, roles };
  }
}
