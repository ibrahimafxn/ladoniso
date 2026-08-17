import { Route, Routes } from '@angular/router';
import { routes } from './app.routes';
import { authGuard } from './core/guards/auth.guard';
import { rolesGuard } from './core/guards/roles.guard';
import { schoolOnlyGuard } from './core/guards/school-only.guard';
import { schoolContextGuard } from './core/guards/school-context.guard';
import { legacyRedirectGuard } from './core/guards/legacy-redirect.guard';
import { ministereIndexGuard } from './core/guards/ministere-index.guard';
import { redirectIfAuthenticatedGuard } from './core/guards/redirect-if-authenticated.guard';

function flattenRoutes(items: Routes): Route[] {
  return items.flatMap((route) => [
    route,
    ...(route.children ? flattenRoutes(route.children) : []),
  ]);
}

const allRoutes = flattenRoutes(routes);
const centralDirectionRoles = [
  'DRH',
  'DAFP',
  'DESPS',
  'DPFC',
  'DECO',
  'DELC',
  'DOB',
  'DMOSS',
  'DVS',
  'DTSI',
];

function findRoute(path: string): Route {
  const found = allRoutes.find((route) => route.path === path);
  if (!found) throw new Error(`Route introuvable: ${path}`);
  return found;
}

function guardList(path: string) {
  return findRoute(path).canActivate ?? [];
}

function expectGuards(path: string, expected: unknown[]) {
  for (const guard of expected) {
    expect(guardList(path)).toContain(guard);
  }
}

function roles(path: string): string[] {
  return (findRoute(path).data?.['roles'] ?? []) as string[];
}

describe('app routes access rules', () => {
  it('protège toutes les routes privées par authGuard', () => {
    const publicPaths = new Set([
      '',
      'login',
      'login/ministere',
      'super-admin/login',
      'login/ecole/:schoolId',
      'login/:slug',
      'partage-album/:token',
      'confidentialite',
      // Dépôt d'un dossier d'inscription : publique par nécessité, la
      // famille n'ayant pas encore de compte. Rien n'y est lu, seulement
      // déposé, et la route serveur est limitée à 5 requêtes/min.
      'inscription/:slug',
      // Suivi de dossier : publique par nécessité (la famille n'a pas de
      // compte), mais l'accès exige numéro + date de naissance et la
      // réponse se limite à l'avancement.
      'suivi-dossier/:slug',
      // Page 404 : délibérément publique. C'est l'atterrissage de toute URL
      // erronée saisie hors session — la protéger par authGuard renverrait vers
      // le portail de connexion, exactement ce qu'on veut éviter.
      'introuvable',
      '**',
    ]);

    // Une redirection pure n'affiche rien : elle n'a rien à protéger, et
    // c'est la route CIBLE qui porte la garde. La whitelister laisserait
    // croire à une page publique de plus.
    const estRedirectionPure = (route: (typeof routes)[number]) =>
      !!route.redirectTo && !route.component && !route.loadComponent && !route.children;

    const privateRoutes = routes.filter(
      (route) => route.path && !publicPaths.has(route.path) && !estRedirectionPure(route),
    );

    for (const route of privateRoutes) {
      expect(route.canActivate ?? []).toContain(authGuard);
    }
  });

  it('applique rolesGuard sur toutes les routes déclarant data.roles', () => {
    for (const route of allRoutes.filter((item) => item.data?.['roles'])) {
      expect(route.canActivate ?? []).toContain(rolesGuard);
    }
  });

  it('réserve les pages parent aux comptes PARENT attachés à une école', () => {
    for (const path of [
      'parent/dashboard',
      'parent-dashboard',
      'parent/cantine',
      'parent/extra-scolaire',
      'mes-paiements',
      'bulletins',
      'journal-de-vie',
      'annee-en-chiffres',
      'mes-droits',
    ]) {
      expectGuards(path, [authGuard, schoolOnlyGuard, rolesGuard]);
      expect(roles(path)).toEqual(['PARENT']);
    }
  });

  it('réserve la fiche bulletin détaillée au parent concerné et au personnel autorisé', () => {
    expectGuards('bulletin/:eleveId', [authGuard, schoolOnlyGuard, rolesGuard]);
    expect(roles('bulletin/:eleveId')).toEqual(['PARENT', 'DIRECTEUR', 'ADMIN', 'ENSEIGNANT']);
  });

  it('réserve les pages d’administration école aux rôles DIRECTEUR/ADMIN', () => {
    for (const path of [
      'dashboard',
      'pilotage',
      'locaux-infrastructures',
      'sections',
      'inscriptions',
      'config-ecole',
      'parametres-ecole',
      'sms-settings',
      'paiement-mobile-settings',
      'frais',
      'journal',
      'abonnement',
      'abonnement/confirmation',
      'import-eleves',
      'import-enseignants',
    ]) {
      expectGuards(path, [authGuard, schoolOnlyGuard, rolesGuard]);
      expect(roles(path)).toEqual(['DIRECTEUR', 'ADMIN']);
    }

    expectGuards('cantine', [authGuard, schoolOnlyGuard, rolesGuard]);
    expect(roles('cantine')).toEqual(['DIRECTEUR', 'ADMIN', 'GESTIONNAIRE_CANTINE']);
  });

  it('réserve les pages de cantine à DIRECTEUR/ADMIN et au gestionnaire cantine', () => {
    for (const path of ['cantine', 'cantine-repas']) {
      expectGuards(path, [authGuard, schoolOnlyGuard, rolesGuard]);
      expect(roles(path)).toEqual(['DIRECTEUR', 'ADMIN', 'GESTIONNAIRE_CANTINE']);
    }
  });

  it('autorise Résidence des données depuis le menu école et les profils conformité', () => {
    expectGuards('residence-donnees', [authGuard, rolesGuard]);
    expect(roles('residence-donnees')).toEqual([
      'DIRECTEUR',
      'ADMIN',
      'SUPER_ADMIN',
      'DISI',
      'SUPERVISEUR_MENA',
    ]);
  });

  it('réserve les pages opérationnelles classe au personnel autorisé', () => {
    const staffRoutes: Array<[string, string[]]> = [
      ['tableau-de-bord-enseignant', ['ENSEIGNANT', 'ATSEM']],
      ['presences', ['ENSEIGNANT', 'ATSEM', 'DIRECTEUR', 'ADMIN']],
      ['aide-maison', ['ENSEIGNANT', 'ATSEM', 'DIRECTEUR', 'ADMIN']],
      ['evaluations', ['ENSEIGNANT', 'DIRECTEUR', 'ADMIN']],
      ['sante', ['ENSEIGNANT', 'DIRECTEUR', 'ADMIN']],
      ['suivi-journalier', ['ENSEIGNANT', 'ATSEM', 'DIRECTEUR', 'ADMIN']],
      ['gestion-sorties', ['ENSEIGNANT', 'ATSEM', 'DIRECTEUR', 'ADMIN']],
      ['surveillance', ['SURVEILLANT']],
      ['pointage', ['ENSEIGNANT', 'ATSEM', 'SURVEILLANT', 'DIRECTEUR', 'ADMIN']],
      ['sante-classe', ['ENSEIGNANT', 'ATSEM', 'DIRECTEUR', 'ADMIN']],
      ['bulletins-section', ['ENSEIGNANT', 'DIRECTEUR', 'ADMIN']],
    ];

    for (const [path, expectedRoles] of staffRoutes) {
      expectGuards(path, [authGuard, schoolOnlyGuard, rolesGuard]);
      expect(roles(path)).toEqual(expectedRoles);
    }
  });

  it('aligne les pages ministérielles sur les rôles MENET-FP nationaux', () => {
    const nationalRoles = ['SUPER_ADMIN', 'SUPERVISEUR_MENA', 'MINISTRE', 'DGPE', 'DPS', 'DISI'];

    for (const path of ['pilotage-national', 'connecteur-sige']) {
      expectGuards(path, [authGuard, rolesGuard]);
      expect(guardList(path)).not.toContain(schoolOnlyGuard);
      expect(roles(path)).not.toEqual(expect.arrayContaining(['DREN', 'PARENT', 'ENSEIGNANT']));
    }
    expect(roles('pilotage-national')).toEqual([...nationalRoles, 'DESPS']);
    expect(roles('connecteur-sige')).toEqual([...nationalRoles, 'DTSI']);
  });

  it('réserve le portail institutionnel aux profils tutelle et directions centrales', () => {
    expectGuards('institutionnel', [authGuard, rolesGuard]);
    expect(guardList('institutionnel')).not.toContain(schoolOnlyGuard);
    expect(roles('institutionnel')).toEqual([
      'SUPER_ADMIN',
      'SUPERVISEUR_MENA',
      'MINISTRE',
      'DGPE',
      'DPS',
      'DISI',
      'DREN',
      ...centralDirectionRoles,
    ]);
    expect(roles('institutionnel')).not.toEqual(expect.arrayContaining(['PARENT', 'ENSEIGNANT']));
  });

  it('aligne le pilotage territorial sur les rôles DREN/DRENA/IEPP', () => {
    expectGuards('pilotage-territorial', [authGuard, rolesGuard]);
    expect(guardList('pilotage-territorial')).not.toContain(schoolOnlyGuard);
    expect(roles('pilotage-territorial')).toEqual([
      'SUPER_ADMIN',
      'SUPERVISEUR_IEPP',
      'SUPERVISEUR_DRENA',
      'DREN',
    ]);
    expect(roles('pilotage-territorial')).not.toContain('MINISTRE');
  });

  it('ne donne pas la page utilisateurs au personnel non administrateur', () => {
    expectGuards('utilisateurs', [authGuard, rolesGuard]);
    expect(roles('utilisateurs')).toEqual(['DIRECTEUR', 'ADMIN', 'SUPER_ADMIN']);
    expect(roles('utilisateurs')).not.toEqual(
      expect.arrayContaining(['ENSEIGNANT', 'ATSEM', 'PARENT']),
    );
  });

  // ── Module de redirection multi-tenant ────────────────────────────────────

  it('protège le préfixe /:schoolSlug/logiciel par authGuard + schoolContextGuard', () => {
    const schoolRoot = routes.find((route) => route.path === ':schoolSlug/logiciel');
    expect(schoolRoot).toBeDefined();
    expect(schoolRoot?.canActivate).toContain(authGuard);
    expect(schoolRoot?.canActivate).toContain(schoolContextGuard);
    expect(schoolRoot?.children?.length ?? 0).toBeGreaterThan(50);
  });

  it('protège le préfixe /ministere par authGuard + rolesGuard, avec un index redirigeant selon le rôle', () => {
    const ministereRoot = routes.find((route) => route.path === 'ministere');
    expect(ministereRoot).toBeDefined();
    expect(ministereRoot?.canActivate).toContain(authGuard);
    expect(ministereRoot?.canActivate).toContain(rolesGuard);

    const index = ministereRoot?.children?.find((route) => route.path === '');
    expect(index?.canActivate).toContain(ministereIndexGuard);
    expect(index?.redirectTo).toBeUndefined();

    for (const leaf of [
      'alertes',
      'institutionnel',
      'pilotage-territorial',
      'pilotage-national',
      'connecteur-sige',
    ]) {
      const child = ministereRoot?.children?.find((route) => route.path === leaf);
      expect(child?.canActivate).toContain(authGuard);
      expect(child?.canActivate).toContain(rolesGuard);
    }
  });

  it('place le filet legacyRedirectGuard en toute dernière position (**)', () => {
    const last = routes[routes.length - 1];
    expect(last.path).toBe('**');
    expect(last.canActivate).toContain(legacyRedirectGuard);
    expect(last.redirectTo).toBeUndefined();
  });

  /**
   * L'ancienne URL par parcours vit dans des liens et des QR codes déjà
   * distribués aux familles. Sa redirection n'était vérifiée par rien — et
   * le mode d'échec typique est silencieux : un paramètre mal orthographié
   * dans `redirectTo` (`:schoolSlug` au lieu de `:slug`) laisse la route en
   * place et mène à une URL cassée, pas à une erreur.
   */
  it('redirige l’ancienne URL de réinscription vers la fiche unique', () => {
    const ancienne = findRoute('reinscription/:slug/:parcours');
    expect(ancienne.redirectTo).toBe('inscription/:slug');
    expect(ancienne.loadComponent).toBeUndefined();

    // Tout paramètre visé par la cible doit exister dans le chemin source,
    // sinon Angular redirige vers une URL contenant « :slug » littéral.
    const parametresSource = (ancienne.path ?? '').split('/').filter((s) => s.startsWith(':'));
    const parametresCible = (ancienne.redirectTo ?? '').split('/').filter((s) => s.startsWith(':'));
    for (const parametre of parametresCible) {
      expect(parametresSource).toContain(parametre);
    }

    // Et la cible doit être une route réellement déclarée.
    expect(findRoute('inscription/:slug').loadComponent).toBeDefined();
  });

  it("empêche un utilisateur déjà connecté de voir l'écran de connexion d'un autre portail", () => {
    for (const path of [
      'login',
      'login/ministere',
      'super-admin/login',
      'login/ecole/:schoolId',
      'login/:slug',
    ]) {
      expect(guardList(path)).toContain(redirectIfAuthenticatedGuard);
    }
  });
});
