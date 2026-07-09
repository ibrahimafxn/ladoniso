import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';

export const authGuard: CanActivateFn = (route) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (auth.isAuthenticated()) {
    return true;
  }

  // Visite non authentifiée d'une URL d'établissement (/:schoolSlug/logiciel/**)
  // → renvoyée vers le portail de connexion dédié à cette école plutôt que
  // le portail générique, pour préserver le contexte visuel.
  const slug = route?.paramMap?.get?.('schoolSlug');
  return router.createUrlTree(slug ? ['/login', slug] : ['/login']);
};
