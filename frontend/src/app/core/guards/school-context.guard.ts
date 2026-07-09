import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { UserJourneyService } from '../services/user-journey.service';

/**
 * Garde le segment `/:schoolSlug/logiciel` — module de redirection
 * multi-tenant. Vérifie que le slug présent dans l'URL correspond bien à
 * l'école de l'utilisateur connecté (isolation au niveau URL, en plus du
 * cloisonnement déjà strict côté backend via `TenantGuard`).
 *
 * - Aucune école rattachée (rôle transversal égaré ici) → renvoyé vers son
 *   atterrissage canonique (`UserJourneyService.homeRouteFor`).
 * - Slug ne correspondant pas à sa propre école → renvoyé vers son propre
 *   espace (jamais d'accès, même en lecture, à l'URL d'un autre établissement).
 */
export const schoolContextGuard: CanActivateFn = (route) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const journey = inject(UserJourneyService);

  const user = auth.currentUser();
  const slug = route.paramMap.get('schoolSlug');

  if (!user?.ecoleSlug) {
    return router.createUrlTree([journey.homeRouteFor(user?.roles ?? [])]);
  }
  if (user.ecoleSlug !== slug) {
    return router.createUrlTree([`/${user.ecoleSlug}/logiciel`]);
  }

  return true;
};
