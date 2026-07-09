import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { TERRITORY_ROLES, DIRECTION_CENTRALE_ROLES } from '../services/user-journey.service';

/**
 * Atterrissage par défaut sur `/ministere` (sans sous-chemin) : redirige
 * vers la vue pertinente selon le sous-rôle du compte connecté.
 */
export const ministereIndexGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const roles = auth.currentUser()?.roles ?? [];

  let leaf = 'pilotage-national';
  if (roles.some((role) => TERRITORY_ROLES.includes(role))) {
    leaf = 'pilotage-territorial';
  } else if (roles.some((role) => DIRECTION_CENTRALE_ROLES.includes(role))) {
    leaf = 'institutionnel';
  }

  return router.createUrlTree(['/ministere', leaf]);
};
