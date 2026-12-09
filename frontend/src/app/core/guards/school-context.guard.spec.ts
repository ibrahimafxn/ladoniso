import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, convertToParamMap } from '@angular/router';
import { provideRouter } from '@angular/router';
import { schoolContextGuard } from './school-context.guard';
import { AuthService } from '../auth/auth.service';

function makeRoute(schoolSlug: string | null): ActivatedRouteSnapshot {
  return {
    paramMap: convertToParamMap(schoolSlug ? { schoolSlug } : {}),
  } as unknown as ActivatedRouteSnapshot;
}

describe('schoolContextGuard', () => {
  let authService: { currentUser: jest.Mock };
  let router: Router;

  beforeEach(() => {
    authService = { currentUser: jest.fn() };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: authService }],
    });
    router = TestBed.inject(Router);
  });

  it("laisse passer si le slug de l'URL correspond à l'école de l'utilisateur", () => {
    authService.currentUser.mockReturnValue({ roles: ['DIRECTEUR'], ecoleSlug: 'ecole-a' });
    const result = TestBed.runInInjectionContext(() =>
      schoolContextGuard(makeRoute('ecole-a'), {} as never),
    );
    expect(result).toBe(true);
  });

  it("redirige vers son propre espace si le slug de l'URL ne correspond pas", () => {
    authService.currentUser.mockReturnValue({ roles: ['DIRECTEUR'], ecoleSlug: 'ecole-a' });
    const result = TestBed.runInInjectionContext(() =>
      schoolContextGuard(makeRoute('ecole-b'), {} as never),
    );
    expect(result).toEqual(router.parseUrl('/ecole-a/logiciel/dashboard'));
  });

  it.each([
    ['PARENT', 'parent/dashboard'],
    ['ENSEIGNANT', 'tableau-de-bord-enseignant'],
    ['ATSEM', 'tableau-de-bord-enseignant'],
    ['ADMIN', 'dashboard'],
    ['SURVEILLANT', 'surveillance'],
    ['GESTIONNAIRE_CANTINE', 'cantine-repas'],
    ['RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE', 'mon-activite'],
  ])('renvoie le rôle %s vers son accueil après une tentative inter-écoles', (role, home) => {
    authService.currentUser.mockReturnValue({ roles: [role], ecoleSlug: 'ecole-a' });
    const result = TestBed.runInInjectionContext(() =>
      schoolContextGuard(makeRoute('ecole-b'), {} as never),
    );
    expect(result).toEqual(router.parseUrl(`/ecole-a/logiciel/${home}`));
  });

  it('redirige un compte sans école (rôle transversal égaré) vers son atterrissage canonique', () => {
    authService.currentUser.mockReturnValue({ roles: ['SUPER_ADMIN'], ecoleSlug: null });
    const result = TestBed.runInInjectionContext(() =>
      schoolContextGuard(makeRoute('ecole-a'), {} as never),
    );
    expect(result).toEqual(router.createUrlTree(['/supervision']));
  });

  it('redirige vers /login si aucun utilisateur courant', () => {
    authService.currentUser.mockReturnValue(null);
    const result = TestBed.runInInjectionContext(() =>
      schoolContextGuard(makeRoute('ecole-a'), {} as never),
    );
    expect(result).toEqual(router.createUrlTree(['/login']));
  });
});
