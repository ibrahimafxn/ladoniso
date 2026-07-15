import 'reflect-metadata';
import {
  PATH_METADATA,
  METHOD_METADATA,
  GUARDS_METADATA,
  MODULE_METADATA,
} from '@nestjs/common/constants';
import { RequestMethod } from '@nestjs/common';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums/roles.enum';
import { AppModule } from '../app.module';

/**
 * COMPLÉTUDE DU CLOISONNEMENT — « aucune donnée d'une autre école ».
 *
 * Ce test découvre TOUS les contrôleurs à partir du graphe de modules réel
 * (`AppModule` + ses imports, récursivement) — pas une liste codée en dur.
 * Il énumère chaque route clé par un identifiant de RESSOURCE (`:id`,
 * `:eleveId`, `:userId`, `:token`…) — celles que le `TenantGuard` traverse
 * sans rien pouvoir comparer — puis exige que CHACUNE soit classée dans
 * exactement un régime :
 *
 *   PUBLIC    : route volontairement non authentifiée (revue explicitement).
 *   REFERENCE : donnée agnostique à l'école (référentiel statique, notice de
 *               transparence) — authentifiée mais sans dimension tenant.
 *   NATIONAL  : hors périmètre école — réservée SUPER_ADMIN / tutelle, gardée
 *               par RolesGuard, aucun rôle école admis.
 *   TENANT    : cloisonnée à une école — authentifiée (JwtAuthGuard), et le
 *               cloisonnement est assuré soit par le TenantGuard, soit par le
 *               service via une primitive fail-closed (liste SERVICE_SCOPED).
 *
 * Les clés sont NORMALISÉES (préfixe `api/vN/` retiré) pour qu'une route montée
 * en v1 ET v2 ne soit listée qu'une fois. Une route non classée fait ÉCHOUER le
 * test : impossible d'ajouter une route clé par ressource sans la trianger.
 */

type Ctor = new (...args: unknown[]) => unknown;

const METHOD_NAME: Record<number, string> = {
  [RequestMethod.GET]: 'GET',
  [RequestMethod.POST]: 'POST',
  [RequestMethod.PUT]: 'PUT',
  [RequestMethod.PATCH]: 'PATCH',
  [RequestMethod.DELETE]: 'DELETE',
  [RequestMethod.ALL]: 'ALL',
  [RequestMethod.OPTIONS]: 'OPTIONS',
  [RequestMethod.HEAD]: 'HEAD',
};

/** Déréférence forwardRef / DynamicModule / Promise-less module entries. */
function resolveModule(entry: unknown): Ctor | null {
  if (!entry) return null;
  if (typeof entry === 'function') {
    // Peut être un module classe, ou un forwardRef `() => Module`.
    const asFwd = entry as { forwardRef?: () => unknown };
    if (typeof asFwd.forwardRef === 'function') {
      const inner = asFwd.forwardRef();
      return typeof inner === 'function' ? (inner as Ctor) : null;
    }
    return entry as Ctor;
  }
  if (typeof entry === 'object') {
    const dyn = entry as { module?: Ctor };
    if (dyn.module) return dyn.module;
  }
  return null;
}

/** Collecte tous les contrôleurs du graphe de modules, sans doublon. */
function collectControllers(root: Ctor): Ctor[] {
  const seenModules = new Set<Ctor>();
  const controllers = new Set<Ctor>();
  const stack: Ctor[] = [root];

  while (stack.length) {
    const mod = stack.pop()!;
    if (seenModules.has(mod)) continue;
    seenModules.add(mod);

    const ctrls =
      (Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, mod) as
        | Ctor[]
        | undefined) ?? [];
    for (const c of ctrls) controllers.add(c);

    const imports =
      (Reflect.getMetadata(MODULE_METADATA.IMPORTS, mod) as
        | unknown[]
        | undefined) ?? [];
    for (const imp of imports) {
      const resolved = resolveModule(imp);
      if (resolved) stack.push(resolved);
    }
  }
  return [...controllers];
}

interface RouteInfo {
  controller: string;
  method: string;
  fullPath: string;
  params: string[];
  guards: string[];
  roles: Role[];
}

function basePaths(controller: Ctor): string[] {
  const raw = Reflect.getMetadata(PATH_METADATA, controller) as
    | string
    | string[]
    | undefined;
  const arr = Array.isArray(raw) ? raw : raw ? [raw] : [''];
  return arr.map((p) => p.replace(/^\/+|\/+$/g, ''));
}

function guardNames(target: object | Function): string[] {
  const guards = (Reflect.getMetadata(GUARDS_METADATA, target) ?? []) as Array<{
    name: string;
  }>;
  return guards.map((g) => g.name);
}

function enumerateRoutes(controllers: Ctor[]): RouteInfo[] {
  const routes: RouteInfo[] = [];
  for (const controller of controllers) {
    const bases = basePaths(controller);
    const proto = controller.prototype as Record<string, unknown>;
    const classGuards = guardNames(controller);
    const classRoles = (Reflect.getMetadata(ROLES_KEY, controller) ??
      []) as Role[];

    for (const name of Object.getOwnPropertyNames(proto)) {
      if (name === 'constructor') continue;
      const handler = proto[name];
      if (typeof handler !== 'function') continue;
      const methodPath = Reflect.getMetadata(PATH_METADATA, handler) as
        | string
        | undefined;
      const httpMethod = Reflect.getMetadata(METHOD_METADATA, handler) as
        | number
        | undefined;
      if (methodPath === undefined || httpMethod === undefined) continue;

      const sub = methodPath.replace(/^\/+|\/+$/g, '');
      const methodGuards = guardNames(handler as Function);
      const methodRoles = (Reflect.getMetadata(ROLES_KEY, handler as Function) ??
        []) as Role[];

      for (const base of bases) {
        const fullPath = [base, sub].filter((s) => s !== '').join('/');
        const params = [...fullPath.matchAll(/:(\w+)/g)].map((m) => m[1]);
        routes.push({
          controller: controller.name,
          method: METHOD_NAME[httpMethod] ?? String(httpMethod),
          fullPath,
          params,
          guards: [...new Set([...classGuards, ...methodGuards])],
          roles: methodRoles.length ? methodRoles : classRoles,
        });
      }
    }
  }
  return routes;
}

// ── Registres de classification ──────────────────────────────────────────────

/** Rôles à portée NON-école (plateforme / tutelle). */
const NATIONAL_ROLES = new Set<Role>([
  Role.SUPER_ADMIN,
  Role.SUPERVISEUR_MENA,
  Role.SUPERVISEUR_DRENA,
  Role.SUPERVISEUR_IEPP,
  Role.MINISTRE,
  Role.DGPE,
  Role.DPS,
  Role.DISI,
  Role.DREN,
  Role.DRH,
  Role.DAFP,
  Role.DESPS,
  Role.DPFC,
  Role.DECO,
  Role.DELC,
  Role.DOB,
  Role.DMOSS,
  Role.DVS,
  Role.DTSI,
]);

/**
 * Routes PUBLIQUES (non authentifiées) — revues une par une :
 *  - partage d'album : URL-capacité, jeton signé + révocable ;
 *  - dépôt/vérification d'inscription : école résolue par slug, PII chiffrées ;
 *  - activation d'école : jeton UUID à usage unique, rôle/école forcés ;
 *  - branding/manifest public : données non sensibles d'affichage login.
 */
const PUBLIC_ROUTES = new Set<string>([
  'GET galerie-partage/:token',
  'GET reinscriptions-public/:slug/ping',
  'POST reinscriptions-public/:slug',
  // `schools` est aussi monté sous l'alias `etablissements` (v2).
  'POST schools/setup/:token',
  'POST etablissements/setup/:token',
  'GET schools/public/:id/login-branding',
  'GET etablissements/public/:id/login-branding',
  'GET schools/public/by-slug/:slug/login-branding',
  'GET etablissements/public/by-slug/:slug/login-branding',
  'GET schools/public/:id/manifest.webmanifest',
  'GET etablissements/public/:id/manifest.webmanifest',
]);

/**
 * Routes de RÉFÉRENCE : contenu identique pour toutes les écoles, sans donnée
 * personnelle ni école-spécifique. Authentifiées mais hors périmètre tenant.
 *  - registre-ia/:id : notice de transparence d'un traitement IA (contenu
 *    statique codé en dur, cadre ARTCI/RAPDP) — même fiche pour tous.
 */
const REFERENCE_ROUTES = new Set<string>(['GET registre-ia/:id']);

/**
 * Routes TENANT dont le cloisonnement est assuré par le SERVICE (le TenantGuard
 * ne voit pas le `:param`). Chacune appelle une primitive fail-closed
 * (assertCanAccessEleve / assertOwnedByEcole / filtre ecoleId) ET est éprouvée
 * par la matrice cross-tenant e2e. Voir cross-tenant-matrix.e2e-spec.ts.
 */
const SERVICE_SCOPED = new Set<string>([
  'GET eleves/:id/export',
  'GET eleves/:id/export-acquis',
  'PUT agenda/:id',
  'DELETE agenda/:id',
  'POST eleves/:id/photo',
  'GET paiements-mobile/parent/:parentId',
]);

describe('Complétude du cloisonnement tenant (SEC — données inter-écoles)', () => {
  const controllers = collectControllers(AppModule as unknown as Ctor);
  const allRoutes = enumerateRoutes(controllers);

  // Routes clés par un identifiant de RESSOURCE (hors `ecoleId`, que le
  // TenantGuard sait déjà comparer).
  const resourceRoutes = allRoutes.filter(
    (r) => r.params.length > 0 && r.params.some((p) => p !== 'ecoleId'),
  );

  // Clé normalisée : le préfixe `api/vN/` est retiré pour qu'une route montée
  // en v1 et v2 ne compte qu'une fois.
  const key = (r: RouteInfo) =>
    `${r.method} ${r.fullPath.replace(/^api\/v\d+\//, '')}`;

  function classify(
    r: RouteInfo,
  ): 'PUBLIC' | 'REFERENCE' | 'NATIONAL' | 'TENANT' {
    if (PUBLIC_ROUTES.has(key(r))) return 'PUBLIC';
    if (REFERENCE_ROUTES.has(key(r))) return 'REFERENCE';
    // NATIONAL : gardé par RolesGuard et TOUS les rôles admis sont nationaux.
    if (
      r.roles.length > 0 &&
      r.roles.every((role) => NATIONAL_ROLES.has(role))
    ) {
      return 'NATIONAL';
    }
    return 'TENANT';
  }

  it('découvre un graphe de contrôleurs complet', () => {
    expect(controllers.length).toBeGreaterThan(40);
    expect(resourceRoutes.length).toBeGreaterThan(100);
  });

  it('aucune route clé par ressource n’est anonyme hors liste PUBLIC revue', () => {
    const anonymes = resourceRoutes.filter(
      (r) => classify(r) !== 'PUBLIC' && !r.guards.includes('JwtAuthGuard'),
    );
    expect(anonymes.map(key)).toEqual([]);
  });

  it('toute route NATIONALE est gardée par RolesGuard et exclut les rôles école', () => {
    const nationales = resourceRoutes.filter((r) => classify(r) === 'NATIONAL');
    for (const r of nationales) {
      expect(r.guards).toContain('RolesGuard');
      // Aucun rôle école ne doit se glisser dans une route nationale.
      for (const ecole of [
        Role.DIRECTEUR,
        Role.ADMIN,
        Role.ENSEIGNANT,
        Role.ATSEM,
        Role.PARENT,
        Role.SURVEILLANT,
      ]) {
        expect(r.roles).not.toContain(ecole);
      }
    }
  });

  it('toute route TENANT est cloisonnée : TenantGuard OU service fail-closed', () => {
    const tenant = resourceRoutes.filter((r) => classify(r) === 'TENANT');
    const nonCloisonnees = tenant.filter(
      (r) => !r.guards.includes('TenantGuard') && !SERVICE_SCOPED.has(key(r)),
    );
    // Toute entrée ici est une route école clé par ressource SANS barrière :
    // il faut soit ajouter le TenantGuard, soit un contrôle service + l'inscrire
    // dans SERVICE_SCOPED (avec un test cross-tenant e2e correspondant).
    expect(nonCloisonnees.map(key)).toEqual([]);
  });

  it('toute route TENANT est authentifiée (JwtAuthGuard)', () => {
    const tenant = resourceRoutes.filter((r) => classify(r) === 'TENANT');
    const sansAuth = tenant.filter((r) => !r.guards.includes('JwtAuthGuard'));
    expect(sansAuth.map(key)).toEqual([]);
  });

  it('les registres de classification ne contiennent pas de route périmée', () => {
    const reelles = new Set(resourceRoutes.map(key));
    const fantomes = [
      ...SERVICE_SCOPED,
      ...PUBLIC_ROUTES,
      ...REFERENCE_ROUTES,
    ].filter((k) => !reelles.has(k));
    expect(fantomes).toEqual([]);
  });

  it('récapitulatif : chaque route clé par ressource tombe dans exactement un régime', () => {
    const parRegime = { PUBLIC: 0, REFERENCE: 0, NATIONAL: 0, TENANT: 0 };
    const uniques = new Map(resourceRoutes.map((r) => [key(r), r]));
    for (const r of uniques.values()) parRegime[classify(r)]++;
    // Trace lisible dans la sortie de test — utile en revue de sécurité.
    // eslint-disable-next-line no-console
    console.log('Régimes de cloisonnement (routes uniques) :', parRegime);
    expect(uniques.size).toBeGreaterThan(80);
  });
});
