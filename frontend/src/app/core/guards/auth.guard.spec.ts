import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, convertToParamMap } from '@angular/router';
import { provideRouter } from '@angular/router';
import { authGuard } from './auth.guard';
import { AuthService } from '../auth/auth.service';

describe('authGuard', () => {
  let authService: { isAuthenticated: jest.Mock; currentUser: jest.Mock };
  let router: Router;

  beforeEach(() => {
    authService = { isAuthenticated: jest.fn(), currentUser: jest.fn() };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: authService }],
    });
    router = TestBed.inject(Router);
  });

  it('retourne true si authentifié', () => {
    authService.isAuthenticated.mockReturnValue(true);
    const result = TestBed.runInInjectionContext(() => authGuard({} as never, {} as never));
    expect(result).toBe(true);
  });

  it.each([
    [{ mfaRequired: true, mfaVerified: false }, '/securite/mfa'],
    [{ mfaRequired: true, mfaVerified: false, mustChangePassword: true }, '/securite/mot-de-passe'],
  ])('termine l’authentification avant les gardes métier (%j)', (user, target) => {
    authService.isAuthenticated.mockReturnValue(true);
    authService.currentUser.mockReturnValue(user);
    const url = '/ecole-a/logiciel/messages?onglet=recus';
    const result = TestBed.runInInjectionContext(() => authGuard({} as never, { url } as never));
    expect(result).toEqual(router.createUrlTree([target], { queryParams: { returnUrl: url } }));
  });

  it.each([
    [{ mfaRequired: true, mfaVerified: false }, '/securite/mfa'],
    [{ mustChangePassword: true }, '/securite/mot-de-passe'],
  ])('permet l’étape d’authentification elle-même (%s)', (user, url) => {
    authService.isAuthenticated.mockReturnValue(true);
    authService.currentUser.mockReturnValue(user);
    expect(TestBed.runInInjectionContext(() => authGuard({} as never, { url } as never))).toBe(
      true,
    );
  });

  it('redirige vers /login si non authentifié', () => {
    authService.isAuthenticated.mockReturnValue(false);
    const result = TestBed.runInInjectionContext(() => authGuard({} as never, {} as never));
    expect(result).toEqual(router.createUrlTree(['/login']));
  });

  it("redirige vers /login/:slug pour une visite non authentifiée d'une URL d'établissement", () => {
    authService.isAuthenticated.mockReturnValue(false);
    const route = {
      paramMap: convertToParamMap({ schoolSlug: 'ecole-a' }),
    } as unknown as ActivatedRouteSnapshot;
    const result = TestBed.runInInjectionContext(() => authGuard(route, {} as never));
    expect(result).toEqual(router.createUrlTree(['/login', 'ecole-a']));
  });

  /**
   * Fidélisation des liens profonds : un parent qui ouvre une notification push
   * hors session doit retrouver LA page visée après connexion, pas un tableau
   * de bord générique.
   */
  it('conserve la cible demandée dans returnUrl', () => {
    authService.isAuthenticated.mockReturnValue(false);
    const route = {
      paramMap: convertToParamMap({ schoolSlug: 'ecole-a' }),
    } as unknown as ActivatedRouteSnapshot;
    const state = { url: '/ecole-a/logiciel/messages/42' } as never;

    const result = TestBed.runInInjectionContext(() => authGuard(route, state));

    expect(result).toEqual(
      router.createUrlTree(['/login', 'ecole-a'], {
        queryParams: { returnUrl: '/ecole-a/logiciel/messages/42' },
      }),
    );
  });

  it("conserve l'audience famille pour un retour hors session vers le dossier parent", () => {
    authService.isAuthenticated.mockReturnValue(false);
    const route = {
      paramMap: convertToParamMap({ schoolSlug: 'ladoniso' }),
    } as unknown as ActivatedRouteSnapshot;
    const state = { url: '/ladoniso/logiciel/mon-dossier' } as never;

    const result = TestBed.runInInjectionContext(() => authGuard(route, state));

    expect(result).toEqual(
      router.createUrlTree(['/login', 'ladoniso'], {
        queryParams: {
          returnUrl: '/ladoniso/logiciel/mon-dossier',
          audience: 'family',
        },
      }),
    );
  });

  it("conserve l'audience famille pour un retour hors session vers l'inscription", () => {
    authService.isAuthenticated.mockReturnValue(false);
    const route = {
      paramMap: convertToParamMap({ schoolSlug: 'ladoniso' }),
    } as unknown as ActivatedRouteSnapshot;
    const state = { url: '/ladoniso/logiciel/inscription' } as never;

    const result = TestBed.runInInjectionContext(() => authGuard(route, state));

    expect(result).toEqual(
      router.createUrlTree(['/login', 'ladoniso'], {
        queryParams: {
          returnUrl: '/ladoniso/logiciel/inscription',
          audience: 'family',
        },
      }),
    );
  });
});
