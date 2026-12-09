import { inject } from '@angular/core';
import { CanActivateFn, Router, RouterStateSnapshot } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { needsMfaChallenge } from '../auth/mfa-policy';

export const authGuard: CanActivateFn = (route, state: RouterStateSnapshot) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (auth.isAuthenticated()) {
    const user = auth.currentUser();
    const path = state?.url?.split(/[?#]/)[0] ?? '';
    // Le parcours d'authentification doit précéder les appels métier des
    // autres gardes, notamment la consultation des politiques à accepter.
    if (path === '/securite/mot-de-passe') return true;
    if (user?.mustChangePassword) {
      return router.createUrlTree(['/securite/mot-de-passe'], {
        queryParams: { returnUrl: state.url },
      });
    }
    if (needsMfaChallenge(user) && path !== '/securite/mfa') {
      return router.createUrlTree(['/securite/mfa'], { queryParams: { returnUrl: state.url } });
    }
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

  const queryParams: Record<string, string> = { returnUrl: cible };
  if (isFamilyRoute(cible)) {
    queryParams['audience'] = 'family';
  }

  return router.createUrlTree(commands, { queryParams });
};

function isFamilyRoute(url: string): boolean {
  const path = url.split('?')[0] ?? url;
  return (
    /\/logiciel\/(?:inscription|mon-dossier)(?:\/|$)/.test(path) ||
    /\/logiciel\/parent(?:\/|$)/.test(path) ||
    /\/logiciel\/mes-(?:dossiers|paiements)(?:\/|$)/.test(path)
  );
}
