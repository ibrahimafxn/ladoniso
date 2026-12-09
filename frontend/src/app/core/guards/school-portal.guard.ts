import { HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { SchoolsApiService } from '../services/schools-api.service';
import { PwaBrandingService } from '../services/pwa-branding.service';

/**
 * Garde le portail de connexion d'établissement (`/login/:slug`).
 *
 * Le paramètre `:slug` acceptait N'IMPORTE QUELLE valeur : `/login/nimporte-quoi`
 * affichait un « Portail école » complet (branding par défaut) pour un
 * établissement inexistant. Pire, toute URL bidon sous un slug inventé
 * (`/foo/logiciel/dashboard`) était déroutée par l'authGuard vers `/login/foo`
 * et aboutissait au même écran : la page de connexion servait de fourre-tout à
 * toutes les URL erronées.
 *
 * On n'affiche donc le portail que si le slug correspond à un établissement
 * réel ; sinon c'est une URL erronée → page 404.
 */
export const schoolPortalGuard: CanActivateFn = (route) => {
  const schools = inject(SchoolsApiService);
  const pwaBranding = inject(PwaBrandingService);
  const router = inject(Router);

  const slug = route.paramMap.get('slug');
  if (!slug) return router.parseUrl('/introuvable');

  return schools.getPublicLoginBrandingBySlug(slug).pipe(
    map((branding) => {
      if (!branding) return router.parseUrl('/introuvable');

      pwaBranding.cacheLoginBranding(slug, branding);
      if (branding._id?.trim()) {
        pwaBranding.cacheLoginBranding(branding._id, branding);
      }
      return true;
    }),
    // Une panne réseau ou serveur ne signifie pas que l'établissement n'existe pas.
    catchError((error: unknown) =>
      of(
        error instanceof HttpErrorResponse && error.status === 404
          ? router.parseUrl('/introuvable')
          : router.createUrlTree(['/service-indisponible'], { queryParams: { ecole: slug } }),
      ),
    ),
  );
};
