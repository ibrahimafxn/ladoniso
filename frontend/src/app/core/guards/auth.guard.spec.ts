import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, convertToParamMap } from '@angular/router';
import { provideRouter } from '@angular/router';
import { authGuard } from './auth.guard';
import { AuthService } from '../auth/auth.service';

describe('authGuard', () => {
  let authService: { isAuthenticated: jest.Mock };
  let router: Router;

  beforeEach(() => {
    authService = { isAuthenticated: jest.fn() };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: authService }],
    });
    router = TestBed.inject(Router);
  });

  it('retourne true si authentifié', () => {
    authService.isAuthenticated.mockReturnValue(true);
    const result = TestBed.runInInjectionContext(() => authGuard({} as never, {} as never));
    expect(result).toBe(true);
  });

  it('redirige vers /login si non authentifié', () => {
    authService.isAuthenticated.mockReturnValue(false);
    const result = TestBed.runInInjectionContext(() => authGuard({} as never, {} as never));
    expect(result).toEqual(router.createUrlTree(['/login']));
  });

  it("redirige vers /login/:slug pour une visite non authentifiée d'une URL d'établissement", () => {
    authService.isAuthenticated.mockReturnValue(false);
    const route = {
      paramMap: convertToParamMap({ schoolSlug: 'ecole-a' }),
    } as unknown as ActivatedRouteSnapshot;
    const result = TestBed.runInInjectionContext(() => authGuard(route, {} as never));
    expect(result).toEqual(router.createUrlTree(['/login', 'ecole-a']));
  });
});
