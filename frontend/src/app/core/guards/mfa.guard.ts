import { inject } from '@angular/core';
import { CanActivateFn, Router, RouterStateSnapshot } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { needsMfaChallenge } from '../auth/mfa-policy';

/**
 * Exige une session MFA validée pour les surfaces sensibles (console
 * super-admin — US-ADM-07). Si la MFA n'est pas encore vérifiée (ou pas
 * configurée pour un rôle sensible), redirige vers le parcours MFA en
 * conservant l'URL cible pour y revenir après validation.
 */
export const mfaGuard: CanActivateFn = (_route, state: RouterStateSnapshot) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  const user = auth.currentUser();
  if (user && !needsMfaChallenge(user)) {
    return true;
  }

  return router.createUrlTree(['/securite/mfa'], {
    queryParams: { returnUrl: state.url, reason: 'mfa-required' },
  });
};
