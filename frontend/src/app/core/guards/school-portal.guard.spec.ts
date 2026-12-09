import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, convertToParamMap, provideRouter } from '@angular/router';
import type { ActivatedRouteSnapshot } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { schoolPortalGuard } from './school-portal.guard';
import { SchoolsApiService } from '../services/schools-api.service';
import { PwaBrandingService } from '../services/pwa-branding.service';

/**
 * Le portail école (`/login/:slug`) acceptait n'importe quel slug : une URL
 * fantaisiste affichait un « Portail école » complet pour un établissement
 * inexistant, et la page de connexion servait de fourre-tout à toutes les URL
 * erronées.
 */
describe('schoolPortalGuard', () => {
  let schools: { getPublicLoginBrandingBySlug: jest.Mock };
  let pwaBranding: { cacheLoginBranding: jest.Mock };
  let router: Router;

  function run(slug: string | null) {
    const route = {
      paramMap: convertToParamMap(slug ? { slug } : {}),
    } as unknown as ActivatedRouteSnapshot;
    return TestBed.runInInjectionContext(() => schoolPortalGuard(route, {} as never));
  }

  beforeEach(() => {
    schools = { getPublicLoginBrandingBySlug: jest.fn() };
    pwaBranding = { cacheLoginBranding: jest.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SchoolsApiService, useValue: schools },
        { provide: PwaBrandingService, useValue: pwaBranding },
      ],
    });
    router = TestBed.inject(Router);
  });

  it('affiche le portail si le slug désigne un établissement réel', (done) => {
    const branding = {
      _id: 'school-1',
      slug: 'les-collinettes',
      nom: 'Les Collinettes',
      ville: 'Abidjan',
      typeEtablissement: 'mixte',
      logoUrl: null,
      loginMarketingUrl: null,
    };
    schools.getPublicLoginBrandingBySlug.mockReturnValue(of(branding));

    (run('les-collinettes') as Observable<boolean>).subscribe((resultat) => {
      expect(resultat).toBe(true);
      expect(pwaBranding.cacheLoginBranding).toHaveBeenCalledWith('les-collinettes', branding);
      expect(pwaBranding.cacheLoginBranding).toHaveBeenCalledWith('school-1', branding);
      done();
    });
  });

  it('renvoie une 404 pour un slug inconnu (pas de portail fantôme)', (done) => {
    schools.getPublicLoginBrandingBySlug.mockReturnValue(of(null));

    (run('nimporte-quoi') as Observable<unknown>).subscribe((resultat) => {
      expect(resultat).toEqual(router.parseUrl('/introuvable'));
      done();
    });
  });

  it('renvoie une 404 si le backend rejette le slug (404 HTTP)', (done) => {
    schools.getPublicLoginBrandingBySlug.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 404 })),
    );

    (run('ecole-fantome') as Observable<unknown>).subscribe((resultat) => {
      expect(resultat).toEqual(router.parseUrl('/introuvable'));
      done();
    });
  });
  it.each([0, 429, 500, 503])(
    'ne présente pas une erreur API %s comme une école inconnue',
    (status, done) => {
      schools.getPublicLoginBrandingBySlug.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status })),
      );
      (run('les-collinettes') as Observable<unknown>).subscribe((result) => {
        expect(result).toEqual(
          router.createUrlTree(['/service-indisponible'], {
            queryParams: { ecole: 'les-collinettes' },
          }),
        );
        expect(pwaBranding.cacheLoginBranding).not.toHaveBeenCalled();
        done();
      });
    },
  );
});
