import { TestBed } from '@angular/core/testing';
import { Router, RouterStateSnapshot, provideRouter } from '@angular/router';
import { legacyRedirectGuard, canonicalPrefixFor } from './legacy-redirect.guard';
import { AuthService } from '../auth/auth.service';
import { routes } from '../../app.routes';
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
      // Les VRAIES routes : le garde interroge `router.config` pour distinguer
      // un lien hérité réel (`/dashboard`) d'une typo (`/dashboarddd`).
      providers: [provideRouter(routes), { provide: AuthService, useValue: authService }],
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

  /**
   * Hors session, la page de connexion ne doit plus servir de fourre-tout :
   * une URL erronée tapée dans la barre d'adresse renvoie une 404. Seul un lien
   * HÉRITÉ mais réel (icône PWA installée, favori sur une ancienne URL à plat)
   * mène encore au login, avec sa cible mémorisée.
   */
  it('renvoie vers /login en CONSERVANT la cible pour un lien hérité RÉEL (icône PWA)', () => {
    authService.currentUser.mockReturnValue(null);
    const result = TestBed.runInInjectionContext(() =>
      legacyRedirectGuard({} as never, makeState('/dashboard')),
    );
    expect(result).toEqual(
      router.createUrlTree(['/login'], { queryParams: { returnUrl: '/dashboard' } }),
    );
  });

  it('renvoie une 404 (et NON le portail de connexion) pour une URL erronée hors session', () => {
    authService.currentUser.mockReturnValue(null);
    const result = TestBed.runInInjectionContext(() =>
      legacyRedirectGuard({} as never, makeState('/dashboarddd')),
    );
    expect(result).toEqual(router.parseUrl('/introuvable'));
  });

  it('renvoie une 404 pour une URL fantaisiste hors session', () => {
    authService.currentUser.mockReturnValue(null);
    const result = TestBed.runInInjectionContext(() =>
      legacyRedirectGuard({} as never, makeState('/nimporte/quoi/ici')),
    );
    expect(result).toEqual(router.parseUrl('/introuvable'));
  });

  it('renvoie une 404 si aucun préfixe canonique ne peut être déterminé', () => {
    // Utilisateur AUTHENTIFIÉ mais sans espace canonique (compte école dont le
    // slug n'est pas résolu) : le renvoyer sur /login le faisait rebondir via
    // redirectIfAuthenticatedGuard. La 404 est l'atterrissage honnête.
    authService.currentUser.mockReturnValue(makeUser({ roles: ['PARENT'], ecoleSlug: null }));
    const result = TestBed.runInInjectionContext(() =>
      legacyRedirectGuard({} as never, makeState('/parent/dashboard')),
    );
    expect(result).toEqual(router.parseUrl('/introuvable'));
  });

  /**
   * Une URL inconnue SOUS l'espace école (typo, lien périmé, favori mort)
   * n'est résolue par aucune route enfant : Angular rétrograde alors sur le
   * `**` global, qui rappelle ce garde. Si l'on re-préfixe une URL DÉJÀ
   * préfixée, on produit `/slug/logiciel/slug/logiciel/…` — qui n'est pas
   * résolue non plus, donc `**` à nouveau : boucle de redirection infinie,
   * l'URL grossissant à chaque tour. Il faut atterrir sur une 404.
   */
  it('ne re-préfixe PAS une URL déjà canonique (pas de boucle infinie)', () => {
    authService.currentUser.mockReturnValue(
      makeUser({ roles: ['DIRECTEUR'], ecoleSlug: 'ecole-a' }),
    );
    const result = TestBed.runInInjectionContext(() =>
      legacyRedirectGuard({} as never, makeState('/ecole-a/logiciel/page-inconnue')),
    );

    expect(result).not.toEqual(router.parseUrl('/ecole-a/logiciel/ecole-a/logiciel/page-inconnue'));
    expect(result).toEqual(router.parseUrl('/ecole-a/logiciel/introuvable'));
  });

  it('envoie un SUPER_ADMIN sur une 404 pour une URL déjà préfixée inconnue', () => {
    authService.currentUser.mockReturnValue(makeUser({ roles: ['SUPER_ADMIN'] }));
    const result = TestBed.runInInjectionContext(() =>
      legacyRedirectGuard({} as never, makeState('/supervision/page-inconnue')),
    );
    expect(result).toEqual(router.parseUrl('/supervision/introuvable'));
  });
});
