import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { redirectIfAuthenticatedGuard } from './redirect-if-authenticated.guard';
import { AuthService } from '../auth/auth.service';

describe('redirectIfAuthenticatedGuard', () => {
  let authService: { isAuthenticated: jest.Mock; currentUser: jest.Mock };
  let router: Router;

  beforeEach(() => {
    authService = { isAuthenticated: jest.fn(), currentUser: jest.fn() };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: authService }],
    });
    router = TestBed.inject(Router);
  });

  it('laisse passer un visiteur non authentifié', () => {
    authService.isAuthenticated.mockReturnValue(false);
    const result = TestBed.runInInjectionContext(() =>
      redirectIfAuthenticatedGuard({} as never, {} as never),
    );
    expect(result).toBe(true);
  });

  it("redirige un DIRECTEUR déjà connecté vers son tableau de bord, même s'il vise /super-admin/login", () => {
    authService.isAuthenticated.mockReturnValue(true);
    authService.currentUser.mockReturnValue({ roles: ['DIRECTEUR'], ecoleSlug: 'ecole-demo' });
    const result = TestBed.runInInjectionContext(() =>
      redirectIfAuthenticatedGuard({} as never, {} as never),
    );
    // URL canonique DIRECTE : auparavant le garde renvoyait `/dashboard` (route
    // à plat), qui devait ensuite être réécrite par le filet `**`.
    expect(result).toEqual(router.parseUrl('/ecole-demo/logiciel/dashboard'));
  });

  it('redirige un compte école sans slug vers /profil pour éviter une boucle login ↔ route plate', () => {
    authService.isAuthenticated.mockReturnValue(true);
    authService.currentUser.mockReturnValue({
      roles: ['DIRECTEUR'],
      ecoleId: 'ecole-123',
      ecoleSlug: null,
    });
    const result = TestBed.runInInjectionContext(() =>
      redirectIfAuthenticatedGuard({} as never, {} as never),
    );
    expect(result).toEqual(router.createUrlTree(['/profil']));
  });

  it('redirige un SUPER_ADMIN déjà connecté vers /supervision', () => {
    authService.isAuthenticated.mockReturnValue(true);
    authService.currentUser.mockReturnValue({ roles: ['SUPER_ADMIN'] });
    const result = TestBed.runInInjectionContext(() =>
      redirectIfAuthenticatedGuard({} as never, {} as never),
    );
    expect(result).toEqual(router.createUrlTree(['/supervision']));
  });
});
