import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { InvitationComponent } from './invitation.component';
import { InvitationsApiService } from '../../../core/services/invitations-api.service';
import { AuthService } from '../../../core/auth/auth.service';
import { ToastService } from '../../../core/services/toast.service';

describe('InvitationComponent', () => {
  let router: Router;
  const mockInvitationsApi = {
    validateToken: jest.fn(),
    acceptInvitation: jest.fn(),
  };

  const mockAuthService = {
    setSession: jest.fn(),
  };

  const mockToast = {
    error: jest.fn(),
    success: jest.fn(),
  };

  const activatedRoute = {
    snapshot: {
      queryParamMap: { get: jest.fn((k: string) => (k === 'token' ? 'test-token' : null)) },
      paramMap: { get: jest.fn((k: string) => (k === 'schoolSlug' ? 'ecole-a' : null)) },
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    await TestBed.configureTestingModule({
      imports: [InvitationComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: activatedRoute },
        { provide: InvitationsApiService, useValue: mockInvitationsApi },
        { provide: AuthService, useValue: mockAuthService },
        { provide: ToastService, useValue: mockToast },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    jest.spyOn(router, 'navigate').mockImplementation(() => Promise.resolve(true));
  });

  it('valide le token à l’initialisation et préremplit le formulaire', () => {
    mockInvitationsApi.validateToken.mockReturnValue(
      of({
        email: 'parent@example.com',
        schoolId: 'ecole-1',
        schoolSlug: 'ecole-a',
        schoolName: 'École A',
        firstName: 'Awa',
        lastName: 'Diallo',
        message: 'Token valide',
      }),
    );

    const fixture = TestBed.createComponent(InvitationComponent);
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    expect(comp.tokenValid()).toBe(true);
    expect(comp.form.value.email).toBe('parent@example.com');
    expect(comp.form.value.firstName).toBe('Awa');
    expect(comp.form.value.lastName).toBe('Diallo');
  });

  it("laisse le parent saisir son adresse quand l'invitation vient d'un code de groupe", () => {
    // Le code de groupe circule sur WhatsApp sans adresse attachée : le champ
    // e-mail arrivait vide ET verrouillé, donc `required` ne pouvait jamais
    // être satisfait et le bouton restait désactivé pour toutes les familles.
    mockInvitationsApi.validateToken.mockReturnValue(
      of({
        schoolId: 'ecole-1',
        schoolSlug: 'ladoniso',
        schoolName: 'LadoniSô',
        schoolCountry: 'ML',
        isGroupCode: true,
        code: 'LADONISO-2026',
        message: 'Invitation valide',
      }),
    );

    const fixture = TestBed.createComponent(InvitationComponent);
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    expect(comp.emailImposeParEcole()).toBe(false);
    expect(comp.indicatifTelephone()).toBe('+223');
    expect(comp.form.value.telephone).toBe('+223 ');

    const champ: HTMLInputElement = fixture.nativeElement.querySelector('#email');
    expect(champ.readOnly).toBe(false);
    expect(comp.form.controls['qualite'].hasError('required')).toBe(true);
    const choix: HTMLSelectElement = fixture.nativeElement.querySelector('#qualite');
    expect(
      Array.from(choix.options)
        .slice(1)
        .map((o) => o.value),
    ).toEqual(['pere', 'mere', 'tuteur']);
  });

  it("verrouille l'adresse désignée par l'école sur une invitation individuelle", () => {
    mockInvitationsApi.validateToken.mockReturnValue(
      of({
        email: 'parent@example.com',
        schoolId: 'ecole-1',
        schoolSlug: 'ecole-a',
        schoolName: 'École A',
        message: 'Invitation valide',
      }),
    );

    const fixture = TestBed.createComponent(InvitationComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.emailImposeParEcole()).toBe(true);
    const champ: HTMLInputElement = fixture.nativeElement.querySelector('#email');
    expect(champ.readOnly).toBe(true);
  });

  it('affiche les mots de passe à la demande et confirme quand ils correspondent', () => {
    mockInvitationsApi.validateToken.mockReturnValue(
      of({
        email: 'parent@example.com',
        schoolId: 'ecole-1',
        schoolSlug: 'ecole-a',
        schoolName: 'École A',
        message: 'Invitation valide',
      }),
    );

    const fixture = TestBed.createComponent(InvitationComponent);
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    comp.form.patchValue({
      password: 'Password1!',
      confirmPassword: 'Password1!',
    });
    fixture.detectChanges();

    const passwordInput: HTMLInputElement = fixture.nativeElement.querySelector('#password');
    const confirmInput: HTMLInputElement = fixture.nativeElement.querySelector('#confirmPassword');
    const toggles: NodeListOf<HTMLButtonElement> =
      fixture.nativeElement.querySelectorAll('.password-toggle');

    expect(passwordInput.type).toBe('password');
    expect(confirmInput.type).toBe('password');
    expect(fixture.nativeElement.textContent).toContain(
      'Les mots de passe sont corrects et correspondent.',
    );

    toggles[0].click();
    toggles[1].click();
    fixture.detectChanges();

    expect(passwordInput.type).toBe('text');
    expect(confirmInput.type).toBe('text');
  });

  it('redirige vers login en cas de token invalide', () => {
    mockInvitationsApi.validateToken.mockReturnValue(throwError(() => new Error('Invalide')));

    const fixture = TestBed.createComponent(InvitationComponent);
    fixture.detectChanges();

    expect(mockToast.error).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/login']);
  });

  it('accepte l’invitation, initialise la session et redirige vers le SUIVI du dossier', (done) => {
    mockInvitationsApi.validateToken.mockReturnValue(
      of({
        email: 'parent@example.com',
        schoolId: 'ecole-1',
        schoolSlug: 'ecole-a',
        schoolName: 'École A',
      }),
    );
    mockInvitationsApi.acceptInvitation.mockReturnValue(
      of({
        success: true,
        schoolSlug: 'ecole-a',
        access_token: 'jwt-access',
        refresh_token: 'jwt-refresh',
      }),
    );

    const fixture = TestBed.createComponent(InvitationComponent);
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    comp.form.setValue({
      email: 'parent@example.com',
      firstName: 'Awa',
      lastName: 'Diallo',
      qualite: 'mere',
      telephone: '+223 76 00 00 00',
      adresse: 'Bamako',
      situationFamiliale: '',
      autoriteParentale: true,
      password: 'password123',
      confirmPassword: 'password123',
      acceptTerms: true,
    });

    comp.onSubmit();

    expect(mockInvitationsApi.acceptInvitation).toHaveBeenCalledWith(
      expect.objectContaining({
        telephone: '+223 76 00 00 00',
        parentProfile: expect.objectContaining({ qualite: 'mere' }),
      }),
    );
    expect(mockAuthService.setSession).toHaveBeenCalled();

    setTimeout(() => {
      expect(router.navigate).toHaveBeenCalledWith(['/ecole-a/logiciel/parent/dashboard']);
      done();
    }, 1300);
  });
});
