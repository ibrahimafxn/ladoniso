import { TestBed } from '@angular/core/testing';
import { Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { provideRouter } from '@angular/router';
import { mfaGuard } from './mfa.guard';
import { AuthService } from '../auth/auth.service';

function makeState(url: string): RouterStateSnapshot {
  return { url } as RouterStateSnapshot;
}

describe('mfaGuard', () => {
  let authService: { currentUser: jest.Mock };
  let router: Router;

  beforeEach(() => {
    authService = { currentUser: jest.fn() };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: authService }],
    });
    router = TestBed.inject(Router);
  });

  it('laisse passer une session MFA vérifiée', () => {
    authService.currentUser.mockReturnValue({
      roles: ['SUPER_ADMIN'],
      mfaRequired: true,
      mfaVerified: true,
    });
    const result = TestBed.runInInjectionContext(() =>
      mfaGuard({} as never, makeState('/supervision')),
    );
    expect(result).toBe(true);
  });

  it('laisse passer une session où la MFA n’est pas requise', () => {
    authService.currentUser.mockReturnValue({
      roles: ['SUPER_ADMIN'],
      mfaRequired: false,
      mfaVerified: false,
    });
    const result = TestBed.runInInjectionContext(() =>
      mfaGuard({} as never, makeState('/supervision')),
    );
    expect(result).toBe(true);
  });

  it('redirige vers /securite/mfa si la MFA requise n’est pas vérifiée', () => {
    authService.currentUser.mockReturnValue({
      roles: ['SUPER_ADMIN'],
      mfaRequired: true,
      mfaVerified: false,
    });
    const result = TestBed.runInInjectionContext(() =>
      mfaGuard({} as never, makeState('/supervision')),
    );
    expect(result).toBeInstanceOf(UrlTree);
    expect((result as UrlTree).toString()).toContain('/securite/mfa');
    expect((result as UrlTree).queryParams['returnUrl']).toBe('/supervision');
  });

  it('redirige aussi si aucun utilisateur courant', () => {
    authService.currentUser.mockReturnValue(null);
    const result = TestBed.runInInjectionContext(() =>
      mfaGuard({} as never, makeState('/nouvelle-ecole')),
    );
    expect(result).toBeInstanceOf(UrlTree);
  });
});
