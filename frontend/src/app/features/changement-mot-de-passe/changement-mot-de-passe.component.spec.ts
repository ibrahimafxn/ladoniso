import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ChangementMotDePasseComponent } from './changement-mot-de-passe.component';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import { translationStub } from '../../../testing/translation-stub';

describe('ChangementMotDePasseComponent', () => {
  let authService: { changePassword: jest.Mock; currentUser: jest.Mock };
  let router: Router;
  let activatedRoute: { snapshot: { queryParamMap: { get: jest.Mock } } };

  beforeEach(async () => {
    authService = {
      changePassword: jest.fn(),
      currentUser: jest.fn().mockReturnValue({ roles: ['ENSEIGNANT'], mustChangePassword: true }),
    };
    activatedRoute = {
      snapshot: { queryParamMap: { get: jest.fn().mockReturnValue(null) } },
    };

    await TestBed.configureTestingModule({
      imports: [ChangementMotDePasseComponent],
      providers: [
        provideRouter([{ path: 'dashboard', component: ChangementMotDePasseComponent }]),
        { provide: AuthService, useValue: authService },
        { provide: TranslationService, useValue: translationStub() },
        { provide: ActivatedRoute, useValue: activatedRoute },
      ],
    }).compileComponents();
    router = TestBed.inject(Router);
  });

  it('crée le composant en mode forcé quand mustChangePassword est vrai', () => {
    const fixture = TestBed.createComponent(ChangementMotDePasseComponent);
    expect(fixture.componentInstance.forced).toBe(true);
  });

  it('canSubmit reste faux tant que le nouveau mot de passe est faible', () => {
    const fixture = TestBed.createComponent(ChangementMotDePasseComponent);
    const comp = fixture.componentInstance;

    comp.currentPassword.set('AncienMdp1');
    comp.newPassword.set('faible');
    comp.confirmPassword.set('faible');

    expect(comp.canSubmit()).toBe(false);
  });

  it('canSubmit reste faux si la confirmation ne correspond pas', () => {
    const fixture = TestBed.createComponent(ChangementMotDePasseComponent);
    const comp = fixture.componentInstance;

    comp.currentPassword.set('AncienMdp1');
    comp.newPassword.set('NouveauMdp2');
    comp.confirmPassword.set('Different2');

    expect(comp.canSubmit()).toBe(false);
  });

  it('canSubmit reste faux si le nouveau mot de passe est identique à l’actuel', () => {
    const fixture = TestBed.createComponent(ChangementMotDePasseComponent);
    const comp = fixture.componentInstance;

    comp.currentPassword.set('MemeMdp123');
    comp.newPassword.set('MemeMdp123');
    comp.confirmPassword.set('MemeMdp123');

    expect(comp.canSubmit()).toBe(false);
  });

  it('canSubmit passe à vrai avec des valeurs cohérentes', () => {
    const fixture = TestBed.createComponent(ChangementMotDePasseComponent);
    const comp = fixture.componentInstance;

    comp.currentPassword.set('AncienMdp1');
    comp.newPassword.set('NouveauMdp2');
    comp.confirmPassword.set('NouveauMdp2');

    expect(comp.canSubmit()).toBe(true);
  });

  it('submit appelle AuthService.changePassword puis navigue vers le returnUrl', async () => {
    authService.changePassword.mockReturnValue(of({}));
    activatedRoute.snapshot.queryParamMap.get.mockImplementation((key: string) =>
      key === 'returnUrl' ? '/ecole-a/logiciel/dashboard' : null,
    );
    const navigateSpy = jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    jest.useFakeTimers();

    const fixture = TestBed.createComponent(ChangementMotDePasseComponent);
    const comp = fixture.componentInstance;
    comp.currentPassword.set('AncienMdp1');
    comp.newPassword.set('NouveauMdp2');
    comp.confirmPassword.set('NouveauMdp2');

    comp.submit();

    expect(authService.changePassword).toHaveBeenCalledWith('AncienMdp1', 'NouveauMdp2');
    expect(comp.done()).toBe(true);

    jest.advanceTimersByTime(600);
    await fixture.whenStable();
    expect(navigateSpy).toHaveBeenCalledWith('/ecole-a/logiciel/dashboard', { replaceUrl: true });

    jest.useRealTimers();
  });

  it('affiche un message dédié si le mot de passe actuel est incorrect', () => {
    authService.changePassword.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 401,
            statusText: 'Unauthorized',
          }),
      ),
    );

    const fixture = TestBed.createComponent(ChangementMotDePasseComponent);
    const comp = fixture.componentInstance;
    comp.currentPassword.set('Faux12345');
    comp.newPassword.set('NouveauMdp2');
    comp.confirmPassword.set('NouveauMdp2');

    comp.submit();

    expect(comp.error()).toBe('Mot de passe actuel incorrect.');
    expect(comp.loading()).toBe(false);
  });

  it('remonte le message backend en cas de conflit (mot de passe identique)', () => {
    authService.changePassword.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            statusText: 'Conflict',
            error: { message: 'Le nouveau mot de passe doit être différent de l’actuel.' },
          }),
      ),
    );

    const fixture = TestBed.createComponent(ChangementMotDePasseComponent);
    const comp = fixture.componentInstance;
    comp.currentPassword.set('AncienMdp1');
    comp.newPassword.set('NouveauMdp2');
    comp.confirmPassword.set('NouveauMdp2');

    comp.submit();

    expect(comp.error()).toBe('Le nouveau mot de passe doit être différent de l’actuel.');
  });
});
