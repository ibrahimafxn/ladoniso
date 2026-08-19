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
    expect(comp.tokenValid).toBe(true);
    expect(comp.form.value.email).toBe('parent@example.com');
    expect(comp.form.value.firstName).toBe('Awa');
    expect(comp.form.value.lastName).toBe('Diallo');
  });

  it('redirige vers login en cas de token invalide', () => {
    mockInvitationsApi.validateToken.mockReturnValue(throwError(() => new Error('Invalide')));

    const fixture = TestBed.createComponent(InvitationComponent);
    fixture.detectChanges();

    expect(mockToast.error).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/login']);
  });

  it('accepte l’invitation, initialise la session et redirige vers /:schoolSlug/logiciel/inscription', (done) => {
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
      password: 'password123',
      confirmPassword: 'password123',
      acceptTerms: true,
    });

    comp.onSubmit();

    expect(mockInvitationsApi.acceptInvitation).toHaveBeenCalled();
    expect(mockAuthService.setSession).toHaveBeenCalled();

    setTimeout(() => {
      expect(router.navigate).toHaveBeenCalledWith(['/ecole-a/logiciel/inscription']);
      done();
    }, 1300);
  });
});
