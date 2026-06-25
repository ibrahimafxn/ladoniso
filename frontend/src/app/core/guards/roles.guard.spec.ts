import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router } from '@angular/router';
import { provideRouter } from '@angular/router';
import { rolesGuard } from './roles.guard';
import { AuthService } from '../auth/auth.service';

function makeRoute(roles: string[]): ActivatedRouteSnapshot {
  return { data: { roles } } as unknown as ActivatedRouteSnapshot;
}

function mockRoles(
  authService: { hasRole: jest.Mock; currentUser: jest.Mock },
  userRoles: string[],
) {
  authService.hasRole.mockImplementation((role: string) => userRoles.includes(role));
  authService.currentUser.mockReturnValue({ roles: userRoles });
}

describe('rolesGuard', () => {
  let authService: { hasRole: jest.Mock; currentUser: jest.Mock };
  let router: Router;

  beforeEach(() => {
    authService = { hasRole: jest.fn(), currentUser: jest.fn().mockReturnValue({ roles: [] }) };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: authService }],
    });
    router = TestBed.inject(Router);
  });

  it('retourne true si aucun rôle requis', () => {
    const result = TestBed.runInInjectionContext(() => rolesGuard(makeRoute([]), {} as never));
    expect(result).toBe(true);
  });

  it("retourne true si l'utilisateur a le rôle requis", () => {
    mockRoles(authService, ['DIRECTEUR']);
    const result = TestBed.runInInjectionContext(() =>
      rolesGuard(makeRoute(['DIRECTEUR']), {} as never),
    );
    expect(result).toBe(true);
  });

  it("redirige vers /eleves si l'utilisateur n'a pas le rôle", () => {
    authService.hasRole.mockReturnValue(false);
    authService.currentUser.mockReturnValue({ roles: [] });
    const result = TestBed.runInInjectionContext(() =>
      rolesGuard(makeRoute(['ADMIN']), {} as never),
    );
    expect(result).toEqual(router.createUrlTree(['/login']));
  });

  it('retourne true si route.data ne contient pas de clé roles', () => {
    const route = { data: {} } as unknown as ActivatedRouteSnapshot;
    const result = TestBed.runInInjectionContext(() => rolesGuard(route, {} as never));
    expect(result).toBe(true);
  });

  it.each(['MINISTRE', 'DGPE', 'DPS', 'DISI', 'DESPS', 'SUPERVISEUR_MENA'])(
    'redirige %s vers /pilotage-national si la route est interdite',
    (role) => {
      mockRoles(authService, [role]);
      const result = TestBed.runInInjectionContext(() =>
        rolesGuard(makeRoute(['DIRECTEUR']), {} as never),
      );
      expect(result).toEqual(router.createUrlTree(['/pilotage-national']));
    },
  );

  it.each(['DRH', 'DAFP', 'DPFC', 'DECO', 'DELC', 'DOB', 'DMOSS', 'DVS', 'DTSI'])(
    'redirige %s vers /institutionnel si la route est interdite',
    (role) => {
      mockRoles(authService, [role]);
      const result = TestBed.runInInjectionContext(() =>
        rolesGuard(makeRoute(['DIRECTEUR']), {} as never),
      );
      expect(result).toEqual(router.createUrlTree(['/institutionnel']));
    },
  );

  it.each(['DREN', 'SUPERVISEUR_DRENA', 'SUPERVISEUR_IEPP'])(
    'redirige %s vers /pilotage-territorial si la route est interdite',
    (role) => {
      mockRoles(authService, [role]);
      const result = TestBed.runInInjectionContext(() =>
        rolesGuard(makeRoute(['DIRECTEUR']), {} as never),
      );
      expect(result).toEqual(router.createUrlTree(['/pilotage-territorial']));
    },
  );

  it('redirige SUPER_ADMIN vers /supervision si la route est interdite', () => {
    mockRoles(authService, ['SUPER_ADMIN']);
    const result = TestBed.runInInjectionContext(() =>
      rolesGuard(makeRoute(['DIRECTEUR']), {} as never),
    );
    expect(result).toEqual(router.createUrlTree(['/supervision']));
  });

  it('redirige PARENT vers son tableau de bord familial si la route est interdite', () => {
    mockRoles(authService, ['PARENT']);
    const result = TestBed.runInInjectionContext(() =>
      rolesGuard(makeRoute(['DIRECTEUR']), {} as never),
    );
    expect(result).toEqual(router.createUrlTree(['/parent/dashboard']));
  });
});
