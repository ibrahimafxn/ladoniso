import { inject } from '@angular/core';
import { CanActivateFn, Router, RouterStateSnapshot } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { INSTITUTION_ROLES } from '../services/user-journey.service';
import type { User } from '../auth/auth.models';

/**
 * Calcule le préfixe canonique d'un utilisateur pour le module de
 * redirection multi-tenant :
 *   SUPER_ADMIN            → /supervision
 *   Comptes ministère/DREN → /ministere
 *   Comptes école          → /{slug}/logiciel
 */
export function canonicalPrefixFor(user: User): string | null {
  if (user.roles.includes('SUPER_ADMIN')) return '/supervision';
  if (INSTITUTION_ROLES.some((role) => user.roles.includes(role))) return '/ministere';
  if (user.ecoleSlug) return `/${user.ecoleSlug}/logiciel`;
  return null;
}

/**
 * Filet de compatibilité : toute ancienne URL à plat (favoris, icônes PWA
 * déjà installées, liens internes non modifiés) est transparemment
 * réécrite vers son équivalent canonique préfixé, calculé selon le rôle de
 * l'utilisateur connecté. Placée en tout dernier dans la table de routes
 * (`**`), elle ne s'active que pour les chemins non résolus par ailleurs.
 */
export const legacyRedirectGuard: CanActivateFn = (_route, state: RouterStateSnapshot) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  const user = auth.currentUser();
  if (!user) return router.createUrlTree(['/login']);

  const prefix = canonicalPrefixFor(user);
  if (!prefix) return router.createUrlTree(['/login']);

  const rest = state.url.startsWith('/') ? state.url.slice(1) : state.url;
  return router.parseUrl(`${prefix}/${rest}`);
};
