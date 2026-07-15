import { inject } from '@angular/core';
import { CanActivateFn, Router, RouterStateSnapshot } from '@angular/router';
import { AuthService } from '../auth/auth.service';

export const authGuard: CanActivateFn = (route, state: RouterStateSnapshot) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (auth.isAuthenticated()) {
    return true;
  }

  // Visite non authentifiée d'une URL d'établissement (/:schoolSlug/logiciel/**)
  // → renvoyée vers le portail de connexion dédié à cette école plutôt que
  // le portail générique, pour préserver le contexte visuel.
  const slug = route?.paramMap?.get?.('schoolSlug');
  const commands = slug ? ['/login', slug] : ['/login'];

  // On mémorise la cible demandée : sans elle, un parent qui ouvre une
  // notification push vers un message précis hors session atterrissait sur son
  // tableau de bord générique, le lien profond était perdu. Le composant de
  // login rejoue cette URL après authentification.
  const cible = state?.url;
  if (!cible) return router.createUrlTree(commands);

  return router.createUrlTree(commands, { queryParams: { returnUrl: cible } });
};
