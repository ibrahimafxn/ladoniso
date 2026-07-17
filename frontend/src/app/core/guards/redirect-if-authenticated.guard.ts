import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { UserJourneyService } from '../services/user-journey.service';

/**
 * Empêche un utilisateur déjà authentifié de voir l'écran de connexion
 * d'un AUTRE portail (ex. un DIRECTEUR d'école qui tape /super-admin/login
 * dans la barre d'adresse pendant sa session). Sans ce garde, la page de
 * login se chargeait dans le router-outlet tout en gardant la nav/chrome
 * authentifiée de l'école active — mélange visuel entre deux espaces et
 * exposition de l'écran de connexion d'un portail auquel l'utilisateur
 * n'a pas forcément droit.
 *
 * Un utilisateur déjà connecté est immédiatement renvoyé vers son
 * atterrissage canonique ; seul un visiteur non authentifié voit
 * effectivement la page de login demandée.
 */
export const redirectIfAuthenticatedGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const journey = inject(UserJourneyService);

  if (!auth.isAuthenticated()) return true;

  const user = auth.currentUser();
  const target = journey.homeRouteFor(user?.roles ?? []);
  const schoolLandingRoutes = ['/dashboard', '/tableau-de-bord-enseignant', '/parent/dashboard'];

  // Compte école sans slug résolu : aucun espace canonique où l'envoyer.
  if (user?.ecoleId && !user.ecoleSlug && schoolLandingRoutes.includes(target)) {
    return router.createUrlTree(['/profil']);
  }

  if (!user || target === '/login') {
    return router.createUrlTree(['/profil']);
  }

  // URL canonique directe : `homeRouteFor` seul renverrait une route à plat,
  // qui repasserait par le filet `**` pour être préfixée.
  return router.parseUrl(journey.canonicalHomeRouteFor(user));
};
