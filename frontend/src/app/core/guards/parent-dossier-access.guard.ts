import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { ParentDossierAccessService } from '../services/parent-dossier-access.service';

export const parentDossierAccessGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const access = inject(ParentDossierAccessService);
  const router = inject(Router);
  const user = auth.currentUser();

  if (!user?.roles.includes('PARENT')) return true;
  if (/\/logiciel\/mon-dossier(\/|$)/.test(state.url.split('?')[0])) return true;

  return access
    .refresh()
    .pipe(map((bloquee) => (bloquee ? router.parseUrl(access.urlMonDossier()) : true)));
};
