import { needsMfaChallenge } from '../auth/mfa-policy';
import { inject } from '@angular/core';
import { CanActivateFn, Router, RouterStateSnapshot } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { PoliciesApiService } from '../services/policies-api.service';

export const policiesGuard: CanActivateFn = (_route, state: RouterStateSnapshot) => {
  const auth = inject(AuthService);
  const user = auth.currentUser();
  // authGuard pilote la redirection, les gardes Angular démarrent en parallèle.
  if (!user || user.mustChangePassword || needsMfaChallenge(user)) return false;
  const policiesApi = inject(PoliciesApiService);
  const router = inject(Router);

  // La console plateforme n'est pas un espace école : le super-admin ne doit
  // pas être bloqué par la validation d'usage destinée aux utilisateurs métier.
  if (auth.hasRole('SUPER_ADMIN')) return true;

  return policiesApi.requiredForMe().pipe(
    map((result) => {
      if (result.allAccepted) return true;
      return router.createUrlTree(['/politiques/validation'], {
        queryParams: { returnUrl: state.url },
      });
    }),
    catchError(() => of(router.createUrlTree(['/politiques/validation']))),
  );
};
