import { Component } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { SuperAdminLoginComponent } from './super-admin-login.component';

@Component({ standalone: true, template: '' })
class StubComponent {}

describe('SuperAdminLoginComponent', () => {
  let auth: {
    login: jest.Mock;
    logout: jest.Mock;
    currentUser: jest.Mock;
  };
  let router: Router;

  beforeEach(async () => {
    auth = {
      login: jest.fn(),
      logout: jest.fn(),
      currentUser: jest.fn().mockReturnValue({ roles: ['SUPER_ADMIN'] }),
    };

    await TestBed.configureTestingModule({
      imports: [SuperAdminLoginComponent],
      providers: [
        provideRouter([{ path: 'supervision', component: StubComponent }]),
        { provide: AuthService, useValue: auth },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
  });

  it('utilise le contexte ministere et redirige un SUPER_ADMIN vers /supervision', () => {
    auth.login.mockReturnValue(of({}));
    const navigate = jest.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(SuperAdminLoginComponent);
    const component = fixture.componentInstance;

    component.email.set('super@doniso.ci');
    component.password.set('Secret123!');
    component.onSubmit();

    expect(auth.login).toHaveBeenCalledWith('super@doniso.ci', 'Secret123!', {
      portal: 'ministere',
    });
    expect(navigate).toHaveBeenCalledWith(['/supervision'], { replaceUrl: true });
  });

  it('redirige un SUPER_ADMIN non vérifié MFA vers /securite/mfa', () => {
    auth.login.mockReturnValue(of({}));
    auth.currentUser.mockReturnValue({
      roles: ['SUPER_ADMIN'],
      mfaRequired: true,
      mfaVerified: false,
    });
    const navigate = jest.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(SuperAdminLoginComponent);
    const component = fixture.componentInstance;

    component.email.set('super@doniso.ci');
    component.password.set('Secret123!');
    component.onSubmit();

    expect(navigate).toHaveBeenCalledWith(['/securite/mfa'], {
      queryParams: { returnUrl: '/supervision' },
      replaceUrl: true,
    });
  });

  it('redirige un SUPER_ADMIN avec mot de passe imposé vers /securite/mot-de-passe', () => {
    auth.login.mockReturnValue(of({}));
    auth.currentUser.mockReturnValue({
      roles: ['SUPER_ADMIN'],
      mustChangePassword: true,
      mfaVerified: true,
    });
    const navigate = jest.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(SuperAdminLoginComponent);
    const component = fixture.componentInstance;

    component.email.set('super@doniso.ci');
    component.password.set('Secret123!');
    component.onSubmit();

    expect(navigate).toHaveBeenCalledWith(['/securite/mot-de-passe'], {
      queryParams: { returnUrl: '/supervision' },
      replaceUrl: true,
    });
  });

  it('chaîne le mot de passe puis le MFA quand les deux sont requis', () => {
    auth.login.mockReturnValue(of({}));
    auth.currentUser.mockReturnValue({
      roles: ['SUPER_ADMIN'],
      mustChangePassword: true,
      mfaRequired: true,
      mfaVerified: false,
    });
    const navigate = jest.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(SuperAdminLoginComponent);
    const component = fixture.componentInstance;

    component.email.set('super@doniso.ci');
    component.password.set('Secret123!');
    component.onSubmit();

    expect(navigate).toHaveBeenCalledWith(['/securite/mot-de-passe'], {
      queryParams: {
        returnUrl: `/securite/mfa?returnUrl=${encodeURIComponent('/supervision')}`,
      },
      replaceUrl: true,
    });
  });

  it('refuse un compte institutionnel non SUPER_ADMIN', () => {
    auth.login.mockReturnValue(of({}));
    auth.currentUser.mockReturnValue({ roles: ['DISI'] });
    const fixture = TestBed.createComponent(SuperAdminLoginComponent);
    const component = fixture.componentInstance;

    component.email.set('disi@mena.ci');
    component.password.set('Secret123!');
    component.onSubmit();

    expect(auth.logout).toHaveBeenCalled();
  });

  it('affiche une erreur lisible si les identifiants sont invalides', () => {
    auth.login.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
    const fixture = TestBed.createComponent(SuperAdminLoginComponent);
    const component = fixture.componentInstance;

    component.email.set('super@doniso.ci');
    component.password.set('bad');
    component.onSubmit();

    expect(component.error()).toContain('invalides');
  });
});
