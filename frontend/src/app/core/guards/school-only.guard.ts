import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { UserJourneyService } from '../services/user-journey.service';

/**
 * Empêche les rôles transversaux (concepteur SaaS et autorités de tutelle)
 * d'atterrir sur une route école qui leur renverrait un 403 disgracieux.
 *
 * Au lieu d'attendre que le backend refuse, on redirige le visiteur vers
 * son atterrissage canonique :
 *   SUPER_ADMIN        → /supervision
 *   SUPERVISEUR_MENA   → /pilotage-national
 *   SUPERVISEUR_IEPP   → /pilotage-territorial
 *   SUPERVISEUR_DRENA  → /pilotage-territorial
 *
 * À appliquer sur les routes "intérieur école" : /eleves, /sections,
 * /presences, /acquis, /pointage, /bulletins, etc.
 */
export const schoolOnlyGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const journey = inject(UserJourneyService);

  const user = auth.currentUser();
  const route = journey.homeRouteFor(user?.roles ?? []);
  const institutionRoutes = [
    '/supervision',
    '/pilotage-national',
    '/pilotage-territorial',
    '/institutionnel',
  ];

  if (institutionRoutes.includes(route)) return router.createUrlTree([route]);
  if (user?.ecoleId) return true;
  if (route !== '/login') return router.createUrlTree([route]);

  return true;
};
