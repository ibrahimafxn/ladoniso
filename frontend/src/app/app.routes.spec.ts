import { Route, Routes } from '@angular/router';
import { routes } from './app.routes';
import { authGuard } from './core/guards/auth.guard';
import { rolesGuard } from './core/guards/roles.guard';
import { schoolOnlyGuard } from './core/guards/school-only.guard';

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
      '**',
    ]);

    const privateRoutes = routes.filter((route) => route.path && !publicPaths.has(route.path));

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

  it("réserve la fiche bulletin détaillée au parent concerné et au personnel autorisé", () => {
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
      'cantine',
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
      ['pointage', ['ENSEIGNANT', 'ATSEM', 'DIRECTEUR', 'ADMIN']],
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
});
