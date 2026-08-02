import { inject } from '@angular/core';
import { CanActivateFn, Router, RouterStateSnapshot } from '@angular/router';
import { AuthService } from '../auth/auth.service';

/**
 * Bloque l'usage du compte tant qu'un mot de passe imposé par un tiers
 * (création, import, réinitialisation admin) n'a pas été remplacé par le
 * titulaire — même principe que `policiesGuard` pour l'acceptation des
 * politiques de confidentialité/sécurité, mais lu directement dans le JWT
 * (`mustChangePassword`), sans appel réseau.
 */
export const passwordChangeGuard: CanActivateFn = (
  _route,
  state: RouterStateSnapshot,
) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (auth.currentUser()?.mustChangePassword !== true) {
    return true;
  }

  return router.createUrlTree(['/securite/mot-de-passe'], {
    queryParams: { returnUrl: state.url },
  });
};
