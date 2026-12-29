import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { AuthService } from './core/auth/auth.service';
import { UserJourneyService } from './core/services/user-journey.service';
import { SchoolsApiService } from './core/services/schools-api.service';
import { PoliciesApiService } from './core/services/policies-api.service';
import { of } from 'rxjs';
import type { User } from './core/auth/auth.models';

/**
 * SEC — NAVIGATION RÉELLE : « aucun utilisateur non autorisé n'atterrit sur une
 * page non autorisée ».
 *
 * Les specs de gardes vérifient chaque garde ISOLÉMENT ; celui-ci exerce la
 * TABLE DE ROUTES RÉELLE et la chaîne de gardes telle qu'Angular l'applique.
 * Il attrape les cas où un garde est bien présent mais mal câblé (mauvais
 * `data.roles`, ordre de gardes, héritage manquant).
 *
 * On ne teste QUE des navigations qui doivent être REFUSÉES : les gardes
 * s'exécutent avant le chargement du composant, donc aucun composant lourd
 * n'est instancié.
 */
function makeUser(over: Partial<User> = {}): User {
  return {
    userId: 'u1',
    email: 'test@doniso.ci',
    prenom: null,
    nom: null,
    roles: [],
    mfaVerified: true,
    ecoleId: 'ecole-a',
    ecoleSlug: 'ecole-a',
    ...over,
  } as User;
}

describe('Navigation — refus d’accès aux pages non autorisées (SEC)', () => {
  let router: Router;
  let auth: {
    isAuthenticated: jest.Mock;
    currentUser: jest.Mock;
    hasRole: jest.Mock;
  };

  function setUser(user: User | null) {
    auth.isAuthenticated.mockReturnValue(user !== null);
    auth.currentUser.mockReturnValue(user);
    auth.hasRole.mockImplementation((r: string) =>
      (user?.roles ?? []).includes(r as User['roles'][number]),
    );
  }

  beforeEach(() => {
    auth = {
      isAuthenticated: jest.fn(),
      currentUser: jest.fn(),
      hasRole: jest.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: AuthService, useValue: auth },
        UserJourneyService,
        {
          // Écoles connues : sans cela le portail slug renverrait une 404 et
          // masquerait le garde qu'on veut réellement éprouver.
          provide: SchoolsApiService,
          useValue: {
            getMonEcoleProfil: jest.fn().mockReturnValue(of({ nom: 'École' })),
            getPublicLoginBrandingBySlug: jest.fn().mockReturnValue(of({ nom: 'École' })),
          },
        },
        {
          // Politiques déjà acceptées : le policiesGuard ne doit pas intercepter
          // avant le garde testé.
          provide: PoliciesApiService,
          useValue: {
            requiredForMe: jest.fn().mockReturnValue(of({ allAccepted: true })),
          },
        },
      ],
    });
    router = TestBed.inject(Router);
  });

  // ── Visiteur NON authentifié ────────────────────────────────────────────
  it('un visiteur non connecté n’atteint pas le tableau de bord école', async () => {
    setUser(null);
    await router.navigateByUrl('/ecole-a/logiciel/dashboard');
    // Propriété de sécurité : la page n'est jamais atteinte.
    expect(router.url).not.toContain('/dashboard');
  });

  it('un visiteur non connecté n’atteint pas la console de supervision', async () => {
    setUser(null);
    await router.navigateByUrl('/supervision');
    expect(router.url).not.toBe('/supervision');
  });

  // ── Mauvais rôle ────────────────────────────────────────────────────────
  it('un PARENT n’atteint pas la console super-admin', async () => {
    setUser(makeUser({ roles: ['PARENT'] as User['roles'] }));
    await router.navigateByUrl('/supervision');
    expect(router.url).not.toBe('/supervision');
  });

  it('un PARENT n’atteint pas la gestion des utilisateurs', async () => {
    setUser(makeUser({ roles: ['PARENT'] as User['roles'] }));
    await router.navigateByUrl('/utilisateurs');
    expect(router.url).not.toBe('/utilisateurs');
  });

  it('un ENSEIGNANT n’atteint pas la gestion des utilisateurs', async () => {
    setUser(makeUser({ roles: ['ENSEIGNANT'] as User['roles'] }));
    await router.navigateByUrl('/utilisateurs');
    expect(router.url).not.toBe('/utilisateurs');
  });

  it('un DIRECTEUR n’atteint pas le pilotage national (réservé tutelle)', async () => {
    setUser(makeUser({ roles: ['DIRECTEUR'] as User['roles'] }));
    await router.navigateByUrl('/ministere/pilotage-national');
    expect(router.url).not.toContain('pilotage-national');
  });

  it('un PARENT n’atteint pas le registre IA (direction/tutelle)', async () => {
    setUser(makeUser({ roles: ['PARENT'] as User['roles'] }));
    await router.navigateByUrl('/registre-ia');
    expect(router.url).not.toBe('/registre-ia');
  });

  // ── Cloisonnement d'école au niveau URL ─────────────────────────────────
  it('un accès direct avant MFA mène au challenge sans appeler les API métier', async () => {
    setUser(makeUser({ roles: ['DIRECTEUR'], mfaRequired: true, mfaVerified: false }));
    await router.navigateByUrl('/ecole-a/logiciel/dashboard');
    expect(router.url).toContain('/securite/mfa?');
    expect(TestBed.inject(PoliciesApiService).requiredForMe).not.toHaveBeenCalled();
  });

  it('un DIRECTEUR de l’école A n’atteint pas l’espace de l’école B', async () => {
    setUser(makeUser({ roles: ['DIRECTEUR'] as User['roles'], ecoleSlug: 'ecole-a' }));
    await router.navigateByUrl('/ecole-b/logiciel/dashboard');
    // Renvoyé vers SON espace, jamais celui de l'école B.
    expect(router.url).not.toContain('/ecole-b/');
    expect(router.url).toContain('/ecole-a/');
    expect(router.url).toBe('/ecole-a/logiciel/dashboard');
  });

  it('un PARENT de l’école A n’atteint pas l’espace de l’école B', async () => {
    setUser(makeUser({ roles: ['PARENT'] as User['roles'], ecoleSlug: 'ecole-a' }));
    await router.navigateByUrl('/ecole-b/logiciel/parent/dashboard');
    expect(router.url).not.toContain('/ecole-b/');
    expect(router.url).toBe('/ecole-a/logiciel/parent/dashboard');
  });

  // ── URL erronée ─────────────────────────────────────────────────────────
  it('une URL inconnue hors session mène à la page 404, pas au portail', async () => {
    setUser(null);
    await router.navigateByUrl('/nimporte/quoi/ici');
    expect(router.url).toContain('introuvable');
  });

  it('une URL inconnue SOUS l’espace école ne boucle pas et mène à la 404', async () => {
    setUser(makeUser({ roles: ['DIRECTEUR'] as User['roles'], ecoleSlug: 'ecole-a' }));
    await router.navigateByUrl('/ecole-a/logiciel/page-qui-nexiste-pas');
    expect(router.url).toContain('introuvable');
    // Pas de re-préfixage en cascade.
    expect(router.url).not.toContain('/ecole-a/logiciel/ecole-a/');
  });
});
