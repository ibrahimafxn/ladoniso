import { TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { SecuriteMfaComponent } from './securite-mfa.component';
import { MfaApiService } from '../../core/services/mfa-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';

describe('Parcours MFA du superadmin', () => {
  const auth = { currentUser: jest.fn(), logout: jest.fn(), completeMfa: jest.fn() };
  const router = { navigateByUrl: jest.fn() };
  const api = { activate: jest.fn() };
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    auth.currentUser.mockReturnValue({ roles: ['SUPER_ADMIN'], mfaVerified: false });
    auth.completeMfa.mockReturnValue(of({}));
    api.activate.mockReturnValue(of({}));
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: { get: () => null } } } },
        { provide: MfaApiService, useValue: api },
        { provide: Location, useValue: {} },
        { provide: TranslationService, useValue: {} },
      ],
    });
  });
  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });
  it('laisse la déconnexion choisir le portail sans navigation concurrente vers /login', () => {
    const component = TestBed.runInInjectionContext(() => new SecuriteMfaComponent());
    component.code.set('123456');
    component.valider();
    jest.advanceTimersByTime(2500);
    expect(auth.logout).toHaveBeenCalledTimes(1);
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });
  it('revient en supervision après vérification sans returnUrl', () => {
    const component = TestBed.runInInjectionContext(() => new SecuriteMfaComponent());
    component.code.set('123456');
    component.verifier();
    jest.advanceTimersByTime(600);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/supervision', { replaceUrl: true });
  });
});
