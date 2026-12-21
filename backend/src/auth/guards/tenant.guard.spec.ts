import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { TenantGuard } from './tenant.guard';
import { Role } from '../../common/enums/roles.enum';

function makeCtx(
  user: Record<string, unknown>,
  query: Record<string, string> = {},
  body: Record<string, unknown> = {},
  params: Record<string, unknown> = {},
): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user, query, body, params }),
    }),
  } as unknown as ExecutionContext;
}

describe('TenantGuard', () => {
  let guard: TenantGuard;

  beforeEach(() => {
    guard = new TenantGuard();
  });

  it('désactive le planning uniquement pour l’école configurée', () => {
    class Planning {}
    Reflect.defineMetadata('path', 'api/v1/emploi-du-temps', Planning);
    const context = (ecoleId: string, planningActif: boolean) => {
      const ctx = makeCtx({ ecoleId, planningActif, roles: [Role.DIRECTEUR] });
      return Object.assign(ctx, { getClass: () => Planning });
    };
    expect(() => guard.canActivate(context('A', false))).toThrow(ForbiddenException);
    expect(guard.canActivate(context('B', true))).toBe(true);
  });

  it('désactive le pointage sans suspendre l’appel en classe', () => {
    class Pointage {}
    class Presences {}
    Reflect.defineMetadata('path', 'api/v1/pointage', Pointage);
    Reflect.defineMetadata('path', ['api/v1/presences', 'api/v2/presences'], Presences);
    const ctx = makeCtx({ ecoleId: 'A', roles: [Role.DIRECTEUR], pointageActif: false });
    expect(() => guard.canActivate(Object.assign(ctx, { getClass: () => Pointage })))
      .toThrow(ForbiddenException);
    expect(guard.canActivate(Object.assign(ctx, { getClass: () => Presences }))).toBe(true);
  });

  it('refuse si user absent', () => {
    const ctx = makeCtx(undefined as unknown as Record<string, unknown>);
    expect(guard.canActivate(ctx)).toBe(false);
  });

  it('refuse ADMIN cross-school', () => {
    const ctx = makeCtx(
      { ecoleId: 'ecole-A', roles: [Role.ADMIN] },
      { ecoleId: 'ecole-B' },
    );
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('accepte si SUPER_ADMIN (cross-school)', () => {
    const ctx = makeCtx(
      { ecoleId: 'ecole-A', roles: [Role.SUPER_ADMIN] },
      { ecoleId: 'ecole-B' },
    );
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('accepte si ecoleId query correspond au JWT', () => {
    const ctx = makeCtx(
      { ecoleId: 'ecole-A', roles: [Role.DIRECTEUR] },
      { ecoleId: 'ecole-A' },
    );
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('refuse si ecoleId query differ du JWT (attaque cross-tenant)', () => {
    const ctx = makeCtx(
      { ecoleId: 'ecole-A', roles: [Role.ENSEIGNANT] },
      { ecoleId: 'ecole-B' },
    );
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('refuse si ecoleId body differ du JWT', () => {
    const ctx = makeCtx(
      { ecoleId: 'ecole-A', roles: [Role.PARENT] },
      {},
      { ecoleId: 'ecole-B' },
    );
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('accepte si aucun ecoleId dans query/body (route sans paramètre)', () => {
    const ctx = makeCtx({ ecoleId: 'ecole-A', roles: [Role.PARENT] });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('refuse si user sans ecoleId (compte orphelin)', () => {
    const ctx = makeCtx({ roles: [Role.DIRECTEUR] }, { ecoleId: 'ecole-X' });
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('accepte DIRECTEUR avec ecoleId body correct', () => {
    const ctx = makeCtx(
      { ecoleId: 'ecole-A', roles: [Role.DIRECTEUR] },
      {},
      { ecoleId: 'ecole-A' },
    );
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it.each([null, '', ['A'], { toString: 'A' }, 0])(
    'refuse un identifiant non canonique dans le corps (%j)',
    (ecoleId) => {
      const user = { roles: [Role.ADMIN], ecoleId: 'A' };
      expect(() => guard.canActivate(makeCtx(user, {}, { ecoleId })))
        .toThrow(ForbiddenException);
    },
  );

  it('refuse une école différente dans le chemin malgré un corps conforme', () => {
    const user = { roles: [Role.DIRECTEUR], ecoleId: 'A' };
    const ctx = makeCtx(user, { ecoleId: 'A' }, { ecoleId: 'A' }, { ecoleId: 'B' });
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });
});
