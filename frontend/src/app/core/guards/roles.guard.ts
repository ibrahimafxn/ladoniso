import { inject } from '@angular/core';
import { CanActivateFn, Router, ActivatedRouteSnapshot } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { UserJourneyService } from '../services/user-journey.service';

/**
 * Vérifie qu'un utilisateur a au moins un des rôles requis par la route.
 * En cas d'échec, redirige vers l'atterrissage canonique du rôle de
 * l'utilisateur (et non vers /eleves systématiquement, qui renvoyait
 * 403 pour les rôles transversaux comme SUPER_ADMIN).
 */
export const rolesGuard: CanActivateFn = (route: ActivatedRouteSnapshot) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const journey = inject(UserJourneyService);

  const requiredRoles: string[] = route.data['roles'] ?? [];
  if (requiredRoles.length === 0) return true;

  const hasRole = requiredRoles.some((r) => auth.hasRole(r));
  if (!hasRole) {
    return router.createUrlTree([journey.homeRouteFor(auth.currentUser()?.roles ?? [])]);
  }

  return true;
};
