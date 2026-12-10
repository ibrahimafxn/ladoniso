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
  const api = {
    activate: jest.fn(),
    status: jest.fn(),
    enroll: jest.fn(),
    regenerateRecoveryCodes: jest.fn(),
  };
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    auth.currentUser.mockReturnValue({ roles: ['SUPER_ADMIN'], mfaVerified: false });
    auth.completeMfa.mockReturnValue(of({}));
    api.activate.mockReturnValue(
      of({ activated: true, recoveryCodes: ['AAAAA-BBBBB-CCCCC-DDDDD'] }),
    );
    api.status.mockReturnValue(of({ enabled: false }));
    api.enroll.mockReturnValue(
      of({
        otpauthUrl: 'otpauth://totp/Doniso:test?secret=JBSWY3DPEHPK3PXP&issuer=Doniso',
        manualKey: 'JBSWY3DPEHPK3PXP',
      }),
    );
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: { get: () => null } } } },
        { provide: MfaApiService, useValue: api },
        { provide: Location, useValue: {} },
        { provide: TranslationService, useValue: { t: (key: string) => key } },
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
    expect(auth.logout).not.toHaveBeenCalled();
    expect(component.recoveryCodes()).toHaveLength(1);
    component.finishEnrollment();
    expect(auth.logout).not.toHaveBeenCalled();
    component.recoverySaved.set(true);
    component.finishEnrollment();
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
  it('lit l’état réel et prépare un QR pour un compte non enrôlé, même si le JWT est ambigu', () => {
    const component = TestBed.runInInjectionContext(() => new SecuriteMfaComponent());
    component.ngOnInit();
    expect(api.status).toHaveBeenCalled();
    expect(api.enroll).toHaveBeenCalled();
    expect(component.step()).toBe('activate');
    expect(component.manualKey()).toBe('JBSWY3DPEHPK3PXP');
  });
  it('ne régénère aucun secret pendant une simple vérification de connexion', () => {
    api.status.mockReturnValue(of({ enabled: true }));
    const component = TestBed.runInInjectionContext(() => new SecuriteMfaComponent());
    component.ngOnInit();
    expect(component.step()).toBe('verify');
    expect(api.enroll).not.toHaveBeenCalled();
  });
  it('propose la gestion des secours à un compte déjà vérifié', () => {
    api.status.mockReturnValue(of({ enabled: true }));
    auth.currentUser.mockReturnValue({ roles: ['SUPER_ADMIN'], mfaVerified: true });
    const component = TestBed.runInInjectionContext(() => new SecuriteMfaComponent());
    component.ngOnInit();
    expect(component.step()).toBe('manage');
    expect(api.enroll).not.toHaveBeenCalled();
  });
  it('envoie un code de récupération uniquement dans le parcours dédié', () => {
    const component = TestBed.runInInjectionContext(() => new SecuriteMfaComponent());
    component.toggleRecovery();
    component.code.set('AAAAA-BBBBB-CCCCC-DDDDD');
    component.verifier();
    expect(auth.completeMfa).toHaveBeenCalledWith('AAAAA-BBBBB-CCCCC-DDDDD', true);
  });
});
