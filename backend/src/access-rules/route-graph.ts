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

/**
 * Découverte générique du graphe de routes de l'application, à partir du
 * graphe de modules réel (`AppModule` + imports, récursivement) — pas une
 * liste codée en dur. Partagée par les tests de complétude qui énumèrent
 * TOUTES les routes pour vérifier une propriété transverse (cloisonnement
 * tenant, couverture de l'audit log, etc.) : voir
 * `tenant-route-coverage.spec.ts` et `audit-log-coverage.spec.ts`.
 */

export type Ctor = new (...args: unknown[]) => unknown;

export const METHOD_NAME: Record<number, string> = {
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
export function collectControllers(root: Ctor): Ctor[] {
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

export interface RouteInfo {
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

export function enumerateRoutes(controllers: Ctor[]): RouteInfo[] {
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
      const methodRoles = (Reflect.getMetadata(
        ROLES_KEY,
        handler as Function,
      ) ?? []) as Role[];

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

/** Clé normalisée (préfixe `api/vN/` retiré) — une route v1+v2 ne compte qu'une fois. */
export function routeKey(r: RouteInfo): string {
  return `${r.method} ${r.fullPath.replace(/^api\/v\d+\//, '')}`;
}
