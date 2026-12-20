import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { Role } from '../../common/enums/roles.enum';
import type { AuthRequest } from '../interfaces/auth-request.interface';

@Injectable()
export class TenantGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<
      AuthRequest & {
        query: Record<string, string>;
        body: Record<string, unknown>;
      }
    >();
    const user = req.user;

    if (!user) return false;
    if (user.planningActif === false &&
        Reflect.getMetadata(PATH_METADATA, context.getClass()) === 'api/v1/emploi-du-temps') {
      throw new ForbiddenException('Emploi du temps désactivé pour cet établissement.');
    }

    // Seul le SUPER_ADMIN (concepteur SaaS) traverse les écoles librement.
    // Un Role.ADMIN n'est que l'administrateur d'UNE école et reste contraint
    // au TenantGuard comme tous les autres rôles non-tutelle.
    if (user.roles?.includes(Role.SUPER_ADMIN)) return true;

    const jwtEcoleId = user.ecoleId?.toString();
    if (!jwtEcoleId) {
      throw new ForbiddenException('Aucune école associée à ce compte');
    }

    const queryEcoleId = req.query?.ecoleId;
    if (queryEcoleId && queryEcoleId !== jwtEcoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }

    const bodyEcoleId = req.body?.ecoleId;
    if (bodyEcoleId && bodyEcoleId.toString() !== jwtEcoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }

    // Path params : /api/v1/logs/:ecoleId, /api/v1/eleves/by-ecole/:ecoleId, …
    // Sans cette vérification, un DIRECTEUR de l'école A pouvait
    // interroger /logs/<ecoleId_B> et lire les journaux d'audit d'une école tierce.
    const params = (req as unknown as { params?: Record<string, string> })
      .params;
    const paramEcoleId = params?.ecoleId;
    if (paramEcoleId && paramEcoleId !== jwtEcoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }

    return true;
  }
}
