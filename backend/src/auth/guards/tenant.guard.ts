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
        params?: Record<string, unknown>;
        query: Record<string, unknown>;
        body: Record<string, unknown>;
      }
    >();
    const user = req.user;

    if (!user) return false;
    if (user.planningActif === false || user.pointageActif === false) {
      const path: string | string[] = Reflect.getMetadata(PATH_METADATA, context.getClass());
      const routes = Array.isArray(path) ? path : [path];
      if (user.planningActif === false && routes.includes('api/v1/emploi-du-temps')) {
        throw new ForbiddenException('Emploi du temps désactivé pour cet établissement.');
      }
      if (user.pointageActif === false && routes.includes('api/v1/pointage')) {
        throw new ForbiddenException('Pointage désactivé pour cet établissement.');
      }
    }

    // Seul le SUPER_ADMIN (concepteur SaaS) traverse les écoles librement.
    // Un Role.ADMIN n'est que l'administrateur d'UNE école et reste contraint
    // au TenantGuard comme tous les autres rôles non-tutelle.
    if (user.roles?.includes(Role.SUPER_ADMIN)) return true;

    const jwtEcoleId = user.ecoleId?.toString();
    if (!jwtEcoleId) {
      throw new ForbiddenException('Aucune école associée à ce compte');
    }

    // Les identifiants HTTP sont des chaînes scalaires. Aucun transtypage
    // implicite de tableaux ou d'objets provenant du corps de la requête.
    for (const source of [req.params, req.query, req.body]) {
      const requested = source?.ecoleId;
      if (requested !== undefined && requested !== jwtEcoleId) {
        throw new ForbiddenException('Accès refusé : école non autorisée');
      }
    }

    return true;
  }
}
