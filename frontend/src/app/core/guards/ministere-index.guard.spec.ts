import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ministereIndexGuard } from './ministere-index.guard';
import { AuthService } from '../auth/auth.service';

describe('ministereIndexGuard', () => {
  let authService: { currentUser: jest.Mock };
  let router: Router;

  beforeEach(() => {
    authService = { currentUser: jest.fn() };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: authService }],
    });
    router = TestBed.inject(Router);
  });

  it('oriente les comptes DREN/DRENA/IEPP vers le pilotage territorial', () => {
    authService.currentUser.mockReturnValue({ roles: ['SUPERVISEUR_DRENA'] });
    const result = TestBed.runInInjectionContext(() =>
      ministereIndexGuard({} as never, {} as never),
    );
    expect(result).toEqual(router.createUrlTree(['/ministere', 'pilotage-territorial']));
  });

  it('oriente les directions centrales vers le portail institutionnel', () => {
    authService.currentUser.mockReturnValue({ roles: ['DRH'] });
    const result = TestBed.runInInjectionContext(() =>
      ministereIndexGuard({} as never, {} as never),
    );
    expect(result).toEqual(router.createUrlTree(['/ministere', 'institutionnel']));
  });

  it('oriente les autres comptes ministère (et le super-admin) vers le pilotage national', () => {
    for (const roles of [['SUPERVISEUR_MENA'], ['MINISTRE'], ['SUPER_ADMIN']]) {
      authService.currentUser.mockReturnValue({ roles });
      const result = TestBed.runInInjectionContext(() =>
        ministereIndexGuard({} as never, {} as never),
      );
      expect(result).toEqual(router.createUrlTree(['/ministere', 'pilotage-national']));
    }
  });
});
