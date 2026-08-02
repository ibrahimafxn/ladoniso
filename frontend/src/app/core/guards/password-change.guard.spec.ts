import { TestBed } from '@angular/core/testing';
import { Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { provideRouter } from '@angular/router';
import { passwordChangeGuard } from './password-change.guard';
import { AuthService } from '../auth/auth.service';

function makeState(url: string): RouterStateSnapshot {
  return { url } as RouterStateSnapshot;
}

describe('passwordChangeGuard', () => {
  let authService: { currentUser: jest.Mock };
  let router: Router;

  beforeEach(() => {
    authService = { currentUser: jest.fn() };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: authService }],
    });
    router = TestBed.inject(Router);
  });

  it('laisse passer un compte sans mot de passe imposé', () => {
    authService.currentUser.mockReturnValue({ roles: ['DIRECTEUR'], mustChangePassword: false });
    const result = TestBed.runInInjectionContext(() =>
      passwordChangeGuard({} as never, makeState('/dashboard')),
    );
    expect(result).toBe(true);
  });

  it('redirige vers /securite/mot-de-passe si un changement est requis', () => {
    authService.currentUser.mockReturnValue({ roles: ['ENSEIGNANT'], mustChangePassword: true });
    const result = TestBed.runInInjectionContext(() =>
      passwordChangeGuard({} as never, makeState('/dashboard')),
    );
    expect(result).toBeInstanceOf(UrlTree);
    expect((result as UrlTree).toString()).toContain('/securite/mot-de-passe');
    expect((result as UrlTree).queryParams['returnUrl']).toBe('/dashboard');
  });

  it('laisse passer si aucun utilisateur courant (traité en amont par authGuard)', () => {
    authService.currentUser.mockReturnValue(null);
    const result = TestBed.runInInjectionContext(() =>
      passwordChangeGuard({} as never, makeState('/dashboard')),
    );
    expect(result).toBe(true);
  });
});
