import { inject } from '@angular/core';
import { CanActivateFn, Router, RouterStateSnapshot } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { PoliciesApiService } from '../services/policies-api.service';

export const policiesGuard: CanActivateFn = (_route, state: RouterStateSnapshot) => {
  const policiesApi = inject(PoliciesApiService);
  const router = inject(Router);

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
