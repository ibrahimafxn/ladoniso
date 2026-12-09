import type { Route } from '@angular/router';
import { routes } from './app.routes';
import { authGuard } from './core/guards/auth.guard';
import { rolesGuard } from './core/guards/roles.guard';
import { schoolOnlyGuard } from './core/guards/school-only.guard';
import { schoolContextGuard } from './core/guards/school-context.guard';
import { redirectIfAuthenticatedGuard } from './core/guards/redirect-if-authenticated.guard';
import { legacyRedirectGuard } from './core/guards/legacy-redirect.guard';
import { mfaGuard } from './core/guards/mfa.guard';
import { schoolPortalGuard } from './core/guards/school-portal.guard';
import { UserJourneyService } from './core/services/user-journey.service';

/**
 * Rôles dont l'accueil doit rester accessible.
 *
 * Ceux que `homeRouteFor` sait router : les autres retombent sur `/login`,
 * cas déjà couvert par les gardes d'authentification.
 */
const ROLES_A_VERIFIER = [
  'SUPER_ADMIN',
  'DIRECTEUR',
  'ADMIN',
  'ENSEIGNANT',
  'ATSEM',
  'SURVEILLANT',
  'PARENT',
  'GESTIONNAIRE_CANTINE',
  'RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE',
];

/**
 * COMPLÉTUDE DES GARDES DE ROUTES — « aucune page atteignable sans autorisation ».
 *
 * Ce test parcourt l'ARBRE DE ROUTES RÉEL (le tableau `routes` importé, pas une
 * copie) et vérifie, pour chaque page :
 *
 *   1. toute route qui charge un composant est soit sur la liste blanche
 *      PUBLIQUE (revue explicitement), soit protégée par `authGuard` dans sa
 *      chaîne EFFECTIVE (gardes du parent hérités compris) ;
 *   2. l'espace établissement (`:schoolSlug/logiciel`) impose `schoolContextGuard`
 *      (cloisonnement d'école au niveau URL) ;
 *   3. toute route déclarant `data.roles` porte `rolesGuard`, et inversement —
 *      un `rolesGuard` sans rôles, ou des rôles sans `rolesGuard`, est un trou.
 *
 * Il échoue dès qu'une nouvelle route est ajoutée sans être classée : soit on
 * la protège, soit on l'inscrit sciemment sur la liste blanche publique.
 */

/** Pages volontairement PUBLIQUES (connexion, dépôt de dossier, pages légales). */
const PUBLIC_PATHS = new Set<string>([
  '', // redirection vers /login
  'login',
  'login/ministere',
  'super-admin/login',
  'login/ecole/:schoolId',
  'login/:slug',
  'partage-album/:token',
  'confidentialite',
  // Invitation parent pour création de compte et inscription
  'invitation/:schoolSlug',
  // Suivi d'un dossier par la famille, sans compte : l'accès exige le
  // COUPLE numéro de dossier + date de naissance de l'enfant, et la
  // réponse ne contient que l'avancement — jamais de donnée de santé ni
  // de coordonnées. Route serveur limitée à 20 requêtes/min.
  'suivi-dossier/:slug',
  'introuvable',
  'service-indisponible', // Message public sans données d’établissement, accessible avant connexion.
  '**', // filet legacy — géré par legacyRedirectGuard (redirige, ne rend rien de sensible)
]);

interface FlatRoute {
  fullPath: string;
  ownPath: string;
  guards: Function[]; // chaîne effective (parents + enfant)
  ownGuards: Function[]; // gardes déclarés sur la route elle-même
  roles: string[] | undefined;
  loadsComponent: boolean;
  redirectsOnly: boolean;
  /** Code source du chargeur : dit QUEL écran la route ouvre réellement. */
  componentPath: string;
}

function flatten(routeList: Route[], parentPath = '', parentGuards: Function[] = []): FlatRoute[] {
  const out: FlatRoute[] = [];
  for (const r of routeList) {
    const ownPath = r.path ?? '';
    const fullPath = [parentPath, ownPath].filter((s) => s !== '').join('/');
    const ownGuards = (r.canActivate as Function[] | undefined) ?? [];
    const guards = [...parentGuards, ...ownGuards];
    const roles = (r.data as { roles?: string[] } | undefined)?.roles;

    out.push({
      fullPath,
      ownPath,
      guards,
      ownGuards,
      roles,
      loadsComponent: typeof r.loadComponent === 'function',
      redirectsOnly: typeof r.redirectTo === 'string',
      componentPath: typeof r.loadComponent === 'function' ? r.loadComponent.toString() : '',
    });

    if (r.children?.length) {
      out.push(...flatten(r.children, fullPath, guards));
    }
  }
  return out;
}

describe('Complétude des gardes de routes (SEC — accès aux pages)', () => {
  const flat = flatten(routes);
  const pages = flat.filter((r) => r.loadsComponent);

  it('a bien découvert un arbre de routes non trivial', () => {
    // Garde-fou : si l'import cassait, le test ne doit pas passer à vide.
    expect(pages.length).toBeGreaterThan(30);
  });

  it("aucune page n'est atteignable sans authGuard (hors liste blanche publique)", () => {
    const nues = pages.filter((p) => !PUBLIC_PATHS.has(p.ownPath) && !p.guards.includes(authGuard));
    // Message lisible : liste les chemins fautifs s'il y en a.
    expect(nues.map((p) => p.fullPath)).toEqual([]);
  });

  it("l'espace établissement impose le cloisonnement d'école (schoolContextGuard)", () => {
    const shell = flat.find((r) => r.ownPath === ':schoolSlug/logiciel');
    expect(shell).toBeDefined();
    expect(shell!.guards).toContain(authGuard);
    expect(shell!.guards).toContain(schoolContextGuard);

    // Toute page SOUS cet espace hérite donc du cloisonnement d'école.
    const sousEcole = pages.filter((p) => p.fullPath.startsWith(':schoolSlug/logiciel/'));
    expect(sousEcole.length).toBeGreaterThan(10);
    for (const p of sousEcole) {
      expect(p.guards).toContain(schoolContextGuard);
    }
  });

  it('cohérence rolesGuard ⇔ data.roles (pas de rôles sans garde, ni garde sans rôles)', () => {
    const rolesSansGarde = pages.filter(
      (p) => p.roles !== undefined && !p.guards.includes(rolesGuard),
    );
    expect(rolesSansGarde.map((p) => p.fullPath)).toEqual([]);

    // Un rolesGuard porté par la route elle-même exige des rôles déclarés
    // (sur la route ou un ancêtre). On tolère l'héritage : on vérifie qu'une
    // route AVEC rolesGuard finit par voir des rôles quelque part sur sa chaîne.
    const gardeSansRoles = pages.filter(
      (p) =>
        p.ownGuards.includes(rolesGuard) &&
        p.roles === undefined &&
        !hasAncestorRoles(flat, p.fullPath),
    );
    expect(gardeSansRoles.map((p) => p.fullPath)).toEqual([]);
  });

  /*
   * Boucle de redirection.
   *
   * `rolesGuard` renvoie l'utilisateur non autorisé vers SON accueil, calculé
   * par `homeRouteFor`. Si cet accueil est lui-même fermé à son rôle, le
   * garde le redirige à nouveau — indéfiniment, jusqu'à ce que le navigateur
   * coupe. L'écran reste alors blanc, sans message et sans erreur en console.
   *
   * Ce test relie les deux moitiés du mécanisme, qui vivent dans des fichiers
   * différents et n'avaient jamais été confrontées.
   */
  it('l’accueil de chaque rôle lui est ouvert — pas de redirection sans fin', () => {
    const journey = new UserJourneyService();
    const parRoute = new Map(flat.map((r) => [`/${r.fullPath}`, r]));

    const inaccessibles: string[] = [];
    for (const role of ROLES_A_VERIFIER) {
      const accueil = journey.homeRouteFor([role as never]);
      if (accueil === '/login') continue;

      // Les routes sont déclarées à plat (`/dashboard`) ou sous l'espace
      // établissement (`:schoolSlug/logiciel/dashboard`) : les deux formes
      // mènent au même écran, on cherche donc les deux.
      const page =
        parRoute.get(accueil) ??
        flat.find((r) => `/${r.ownPath}` === accueil) ??
        flat.find((r) => r.fullPath.endsWith(accueil.slice(1)));

      if (!page) {
        inaccessibles.push(`${role} → ${accueil} (route introuvable)`);
        continue;
      }
      const roles = page.roles ?? rolesHerites(flat, page.fullPath);
      if (roles && !roles.includes(role)) {
        inaccessibles.push(`${role} → ${accueil} (réservé à ${roles.join(', ')})`);
      }
    }

    expect(inaccessibles).toEqual([]);
  });

  it('les pages sensibles à rôle strict portent bien rolesGuard + rôles (échantillon critique)', () => {
    const parRoute = new Map(flat.map((r) => [r.fullPath, r]));
    const attendus: Array<[string, string[]]> = [
      ['utilisateurs', ['DIRECTEUR', 'ADMIN', 'SUPER_ADMIN']],
      ['registre-ia', ['DIRECTEUR', 'ADMIN', 'SUPER_ADMIN', 'SUPERVISEUR_MENA']],
    ];
    for (const [path, roles] of attendus) {
      const r = parRoute.get(path);
      expect(r).toBeDefined();
      expect(r!.guards).toContain(authGuard);
      expect(r!.guards).toContain(rolesGuard);
      expect(r!.roles).toEqual(expect.arrayContaining(roles));
    }
  });

  it('les surfaces sensibles réutilisent mfaGuard au lieu de laisser le garde dormant', () => {
    const parRoute = new Map(flat.map((r) => [r.fullPath, r]));
    const supervision = flat.find((r) => r.componentPath.includes('supervision-layout'));
    const attendus = [
      parRoute.get('utilisateurs'),
      parRoute.get('registre-ia'),
      parRoute.get('residence-donnees'),
      parRoute.get('ministere'),
      supervision,
    ];

    expect(attendus.every(Boolean)).toBe(true);
    for (const route of attendus) {
      expect(route!.guards).toContain(mfaGuard);
    }
  });

  /*
   * Deux écrans qui se renvoient l'un à l'autre.
   *
   * `inscriptions/:id` avait été remplacé par une redirection vers la fiche
   * élève ; or la fiche renvoie au dossier tant que l'enfant n'est pas
   * inscrit. Sur un enfant créé mais non affecté, les deux se relançaient
   * sans fin, et l'écran d'instruction devenait inatteignable.
   */
  it('la route du dossier ouvre bien l’écran d’instruction, pas une redirection', () => {
    const dossier = flat.find((r) => r.fullPath.endsWith('inscriptions/:id'));

    expect(dossier).toBeDefined();
    expect(dossier!.loadsComponent).toBe(true);
    expect(dossier!.componentPath).toContain('dossier-detail');
  });

  it('les gardes de portail (login) redirigent un utilisateur déjà connecté', () => {
    const login = flat.find((r) => r.ownPath === 'login');
    expect(login?.guards).toContain(redirectIfAuthenticatedGuard);

    const portailSlug = flat.find((r) => r.ownPath === 'login/:slug');
    // Le portail par slug vérifie AUSSI que l'école existe (pas de portail fantôme).
    expect(portailSlug?.guards).toContain(schoolPortalGuard);
  });

  it('le filet `**` est bien la dernière route et porte legacyRedirectGuard', () => {
    const last = routes[routes.length - 1];
    expect(last.path).toBe('**');
    expect((last.canActivate as Function[]).includes(legacyRedirectGuard)).toBe(true);
  });

  // Non utilisé directement mais importé pour garantir que le garde existe et
  // que le graphe compile (détecte un renommage/suppression accidentels).
  it('les gardes référencés existent', () => {
    expect(typeof schoolOnlyGuard).toBe('function');
    expect(typeof mfaGuard).toBe('function');
  });
});

/** Rôles hérités d'un ancêtre, quand la route elle-même n'en déclare pas. */
function rolesHerites(flat: FlatRoute[], fullPath: string): string[] | undefined {
  const ancetre = flat.find(
    (r) =>
      r.roles !== undefined && r.fullPath !== fullPath && fullPath.startsWith(`${r.fullPath}/`),
  );
  return ancetre?.roles;
}

/** Vrai si une route ancêtre de `fullPath` déclare des rôles. */
function hasAncestorRoles(flat: FlatRoute[], fullPath: string): boolean {
  return flat.some(
    (r) =>
      r.roles !== undefined && r.fullPath !== fullPath && fullPath.startsWith(`${r.fullPath}/`),
  );
}
