import { TestBed } from '@angular/core/testing';
import { Router, RouterStateSnapshot, provideRouter } from '@angular/router';
import { legacyRedirectGuard, canonicalPrefixFor } from './legacy-redirect.guard';
import { AuthService } from '../auth/auth.service';
import type { User } from '../auth/auth.models';

function makeState(url: string): RouterStateSnapshot {
  return { url } as RouterStateSnapshot;
}

function makeUser(overrides: Partial<User> = {}): User {
  return {
    userId: 'u1',
    email: 'test@test.com',
    prenom: null,
    nom: null,
    roles: [],
    mfaVerified: true,
    ecoleId: '',
    ecoleSlug: null,
    ...overrides,
  } as User;
}

describe('canonicalPrefixFor', () => {
  it('renvoie /supervision pour un SUPER_ADMIN', () => {
    expect(canonicalPrefixFor(makeUser({ roles: ['SUPER_ADMIN'] }))).toBe('/supervision');
  });

  it('renvoie /ministere pour un compte tutelle', () => {
    expect(canonicalPrefixFor(makeUser({ roles: ['SUPERVISEUR_MENA'] }))).toBe('/ministere');
  });

  it('renvoie /{slug}/logiciel pour un compte école', () => {
    expect(canonicalPrefixFor(makeUser({ roles: ['DIRECTEUR'], ecoleSlug: 'ecole-a' }))).toBe(
      '/ecole-a/logiciel',
    );
  });

  it('renvoie null si aucun contexte exploitable', () => {
    expect(canonicalPrefixFor(makeUser({ roles: ['PARENT'], ecoleSlug: null }))).toBeNull();
  });
});

describe('legacyRedirectGuard', () => {
  let authService: { currentUser: jest.Mock };
  let router: Router;

  beforeEach(() => {
    authService = { currentUser: jest.fn() };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: authService }],
    });
    router = TestBed.inject(Router);
  });

  it('réécrit une ancienne URL école vers son équivalent préfixé', () => {
    authService.currentUser.mockReturnValue(
      makeUser({ roles: ['DIRECTEUR'], ecoleSlug: 'ecole-a' }),
    );
    const result = TestBed.runInInjectionContext(() =>
      legacyRedirectGuard({} as never, makeState('/dashboard')),
    );
    expect(result).toEqual(router.parseUrl('/ecole-a/logiciel/dashboard'));
  });

  it('préserve les paramètres de requête lors de la réécriture', () => {
    authService.currentUser.mockReturnValue(makeUser({ roles: ['SUPER_ADMIN'] }));
    const result = TestBed.runInInjectionContext(() =>
      legacyRedirectGuard({} as never, makeState('/utilisateurs?onglet=ecoles')),
    );
    expect(result).toEqual(router.parseUrl('/supervision/utilisateurs?onglet=ecoles'));
  });

  it('renvoie vers /login si aucun utilisateur connecté', () => {
    authService.currentUser.mockReturnValue(null);
    const result = TestBed.runInInjectionContext(() =>
      legacyRedirectGuard({} as never, makeState('/dashboard')),
    );
    expect(result).toEqual(router.createUrlTree(['/login']));
  });

  it('renvoie vers /login si aucun préfixe canonique ne peut être déterminé', () => {
    authService.currentUser.mockReturnValue(makeUser({ roles: ['PARENT'], ecoleSlug: null }));
    const result = TestBed.runInInjectionContext(() =>
      legacyRedirectGuard({} as never, makeState('/parent/dashboard')),
    );
    expect(result).toEqual(router.createUrlTree(['/login']));
  });
});
