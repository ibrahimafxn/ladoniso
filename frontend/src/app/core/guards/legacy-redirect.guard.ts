import { inject } from '@angular/core';
import { CanActivateFn, Router, RouterStateSnapshot } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { canonicalPrefixFor } from '../services/user-journey.service';
import { isKnownAppPath } from './known-paths';

/** Segment de la page « page introuvable », relatif à chaque espace canonique. */
export const NOT_FOUND_SEGMENT = 'introuvable';

// Réexport : `canonicalPrefixFor` vit désormais dans UserJourneyService (source
// unique partagée par les gardes, le login et la page 404).
export { canonicalPrefixFor };

/**
 * Filet de compatibilité : toute ancienne URL à plat (favoris, icônes PWA
 * déjà installées, liens internes non modifiés) est transparemment
 * réécrite vers son équivalent canonique préfixé, calculé selon le rôle de
 * l'utilisateur connecté. Placée en tout dernier dans la table de routes
 * (`**`), elle ne s'active que pour les chemins non résolus par ailleurs.
 *
 * Deux cas bien distincts arrivent ici :
 *
 *  1. URL héritée à plat (`/dashboard`) → on la réécrit sous le préfixe.
 *
 *  2. URL DÉJÀ canonique mais non résolue (`/{slug}/logiciel/typo`) : aucune
 *     route enfant ne l'a acceptée, Angular a rétrogradé jusqu'ici. La
 *     re-préfixer produirait `/{slug}/logiciel/{slug}/logiciel/typo`, tout
 *     aussi irrésolvable — donc `**` à nouveau, et ainsi de suite : boucle de
 *     redirection infinie dont l'URL grossit à chaque tour. C'est une vraie
 *     404 : on l'envoie sur la page « introuvable » de son espace.
 */
export const legacyRedirectGuard: CanActivateFn = (_route, state: RouterStateSnapshot) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  const user = auth.currentUser();

  // Chemin nu, sans query string ni fragment — c'est lui qu'on compare au
  // préfixe (sinon `?onglet=x` fausserait la détection).
  const path = state.url.split(/[?#]/)[0];

  // ── Visiteur NON authentifié ────────────────────────────────────────────
  // La page de connexion ne doit plus servir de fourre-tout : une URL erronée
  // tapée dans la barre d'adresse renvoie une 404, pas le portail école.
  // Seul un lien HÉRITÉ mais réel (icône PWA déjà installée, favori pointant
  // sur une ancienne URL à plat) mène encore au login, avec sa cible mémorisée.
  if (!user) {
    // `router.config` = la table de routes réelle (pas d'import de app.routes,
    // qui créerait un cycle : app.routes importe déjà ce garde).
    if (isKnownAppPath(router.config, path)) {
      return router.createUrlTree(['/login'], {
        queryParams: { returnUrl: state.url },
      });
    }
    return router.parseUrl(`/${NOT_FOUND_SEGMENT}`);
  }

  const prefix = canonicalPrefixFor(user);
  if (!prefix) return router.parseUrl(`/${NOT_FOUND_SEGMENT}`);

  const dejaCanonique = path === prefix || path.startsWith(`${prefix}/`);
  if (dejaCanonique) {
    return router.parseUrl(`${prefix}/${NOT_FOUND_SEGMENT}`);
  }

  const rest = state.url.startsWith('/') ? state.url.slice(1) : state.url;
  return router.parseUrl(`${prefix}/${rest}`);
};
