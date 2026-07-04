import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { schoolOnlyGuard } from './school-only.guard';
import { AuthService } from '../auth/auth.service';

function mockRoles(
  authService: { hasRole: jest.Mock; currentUser: jest.Mock },
  userRoles: string[],
  ecoleId = '',
) {
  authService.hasRole.mockImplementation((role: string) => userRoles.includes(role));
  authService.currentUser.mockReturnValue({ roles: userRoles, ecoleId });
}

describe('schoolOnlyGuard', () => {
  let authService: { hasRole: jest.Mock; currentUser: jest.Mock };
  let router: Router;

  beforeEach(() => {
    authService = { hasRole: jest.fn(), currentUser: jest.fn().mockReturnValue({ roles: [] }) };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: authService }],
    });
    router = TestBed.inject(Router);
  });

  it('autorise les rôles école à rester sur les pages école', () => {
    for (const role of ['PARENT', 'ENSEIGNANT', 'ATSEM', 'DIRECTEUR', 'ADMIN']) {
      mockRoles(authService, [role], 'ecole-1');
      const result = TestBed.runInInjectionContext(() => schoolOnlyGuard({} as never, {} as never));
      expect(result).toBe(true);
    }
  });

  it('redirige SUPER_ADMIN vers la supervision plateforme', () => {
    mockRoles(authService, ['SUPER_ADMIN']);
    const result = TestBed.runInInjectionContext(() => schoolOnlyGuard({} as never, {} as never));
    expect(result).toEqual(router.createUrlTree(['/supervision']));
  });

  it.each(['SUPERVISEUR_MENA', 'MINISTRE', 'DGPE', 'DPS', 'DISI', 'DESPS'])(
    'redirige %s vers le pilotage national',
    (role) => {
      mockRoles(authService, [role]);
      const result = TestBed.runInInjectionContext(() => schoolOnlyGuard({} as never, {} as never));
      expect(result).toEqual(router.createUrlTree(['/pilotage-national']));
    },
  );

  it.each(['DRH', 'DAFP', 'DPFC', 'DECO', 'DELC', 'DOB', 'DMOSS', 'DVS', 'DTSI'])(
    'redirige %s vers le portail institutionnel',
    (role) => {
      mockRoles(authService, [role]);
      const result = TestBed.runInInjectionContext(() => schoolOnlyGuard({} as never, {} as never));
      expect(result).toEqual(router.createUrlTree(['/institutionnel']));
    },
  );

  it.each(['SUPERVISEUR_IEPP', 'SUPERVISEUR_DRENA', 'DREN'])(
    'redirige %s vers le pilotage territorial',
    (role) => {
      mockRoles(authService, [role]);
      const result = TestBed.runInInjectionContext(() => schoolOnlyGuard({} as never, {} as never));
      expect(result).toEqual(router.createUrlTree(['/pilotage-territorial']));
    },
  );

  it('redirige un rôle institutionnel même si un ecoleId est présent', () => {
    mockRoles(authService, ['DRH'], 'ecole-1');
    const result = TestBed.runInInjectionContext(() => schoolOnlyGuard({} as never, {} as never));
    expect(result).toEqual(router.createUrlTree(['/institutionnel']));
  });
});
