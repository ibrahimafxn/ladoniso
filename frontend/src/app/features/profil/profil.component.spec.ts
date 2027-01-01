import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/auth/auth.service';
import { MfaApiService } from '../../core/services/mfa-api.service';
import { ProfilePhotoService } from '../../core/services/profile-photo.service';
import { ToastService } from '../../core/services/toast.service';
import { TranslationService } from '../../core/services/translation.service';
import { UtilisateursApiService } from '../../core/services/utilisateurs-api.service';
import { ProfilComponent } from './profil.component';

describe('Préférences de contact', () => {
  function setup() {
    const http = { get: jest.fn(), patch: jest.fn().mockReturnValue(of({})) };
    TestBed.configureTestingModule({
      imports: [ProfilComponent],
      providers: [
        provideRouter([]),
        { provide: HttpClient, useValue: http },
        {
          provide: AuthService,
          useValue: {
            currentUser: () => ({ roles: ['PARENT'], ecoleId: 'a', email: 'parent@example.org' }),
            hasRole: () => false,
          },
        },
        { provide: MfaApiService, useValue: { status: () => of({ enabled: false }) } },
        { provide: ProfilePhotoService, useValue: { photoUrl: () => null } },
        { provide: ToastService, useValue: { show: jest.fn() } },
        { provide: TranslationService, useValue: { t: (key: string) => key, lang: () => 'fr' } },
        { provide: UtilisateursApiService, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(ProfilComponent);
    return { fixture, http, comp: fixture.componentInstance };
  }

  it('demande un nouvel accord à chaque changement de numéro', () => {
    const { fixture, http, comp } = setup();
    http.get.mockReturnValue(of({ telephone: '76123456', smsOptIn: true, whatsappOptIn: true }));
    fixture.detectChanges();
    expect(comp.smsOptIn()).toBe(true);
    expect(comp.whatsappOptIn()).toBe(true);
    const input = fixture.nativeElement.querySelector('input[type=tel]') as HTMLInputElement;
    input.value = '76123457';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(comp.smsOptIn()).toBe(false);
    expect(comp.whatsappOptIn()).toBe(false);
    comp.save();
    expect(http.patch).toHaveBeenCalledWith(`${environment.apiUrl}/auth/me`, {
      telephone: '76123457',
      smsOptIn: false,
      whatsappOptIn: false,
    });
  });

  it('ne remplace pas les préférences si la lecture échoue', () => {
    const { fixture, http, comp } = setup();
    http.get.mockReturnValue(throwError(() => new Error('offline')));
    fixture.detectChanges();
    expect(comp.contactError()).toBe(true);
    comp.save();
    expect(http.patch).not.toHaveBeenCalled();
  });
});
