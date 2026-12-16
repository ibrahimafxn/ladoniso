import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { NotificationSettingsComponent } from './notification-settings.component';
import {
  NotificationsApiService,
  NotificationSettings,
} from '../../core/services/notifications-api.service';
import { NotificationsRealtimeService } from '../../core/services/notifications-realtime.service';
import { AuthService } from '../../core/auth/auth.service';
import { PushNotificationsService } from '../../core/services/push-notifications.service';
import { TranslationService } from '../../core/services/translation.service';
import { translationStub } from '../../../testing/translation-stub';

const SETTINGS: NotificationSettings = {
  presence: true,
  absence: true,
  photo: true,
  message: true,
  evenement: true,
  devoir: true,
  acquis: true,
  bulletin: true,
  paiement: true,
  securite: true,
  administratif: true,
  institutionnel: true,
};

describe('NotificationSettingsComponent', () => {
  let roles: string[];
  let fixture: ComponentFixture<NotificationSettingsComponent>;
  let api: { getSettings: jest.Mock; updateSettings: jest.Mock };
  let push: {
    deviceStatus: jest.Mock;
    activateWebPush: jest.Mock;
    deactivateWebPush: jest.Mock;
  };

  beforeEach(async () => {
    roles = ['PARENT'];
    api = {
      getSettings: jest.fn().mockReturnValue(of(SETTINGS)),
      updateSettings: jest.fn().mockReturnValue(of({ ...SETTINGS, photo: false })),
    };
    push = {
      deviceStatus: jest.fn().mockResolvedValue('default'),
      activateWebPush: jest.fn().mockResolvedValue({
        ok: true,
        message: 'Notifications PWA activées sur cet appareil.',
      }),
      deactivateWebPush: jest.fn().mockResolvedValue(undefined),
    };

    await TestBed.configureTestingModule({
      imports: [NotificationSettingsComponent],
      providers: [
        { provide: TranslationService, useValue: translationStub() },
        { provide: NotificationsApiService, useValue: api },
        {
          provide: NotificationsRealtimeService,
          useValue: { settingsUpdated$: new Subject<NotificationSettings>() },
        },
        {
          provide: AuthService,
          useValue: { currentUser: () => ({ ecoleId: 'ecole-1', userId: 'user-a', roles }) },
        },
        { provide: PushNotificationsService, useValue: push },
        provideRouter([]),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(NotificationSettingsComponent);
    fixture.detectChanges();
  });

  it('affiche les préférences métier', () => {
    const rows = fixture.debugElement.queryAll(By.css('.pref-row'));
    expect(rows).toHaveLength(11);
    expect(fixture.nativeElement.querySelector('details[open] [name="acquis"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('details[open] [name="devoir"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('details[open] [name="bulletin"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[name="institutionnel"]')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Photos');
  });

  it('permet aux enseignants de couper les rappels sans afficher les bulletins des familles', () => {
    roles = ['ENSEIGNANT'];
    fixture = TestBed.createComponent(NotificationSettingsComponent);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('details[open] [name="administratif"]'),
    ).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[name="bulletin"]')).toBeNull();
  });

  it('réunit les rôles sans dupliquer les préférences', () => {
    roles = ['PARENT', 'ADMIN'];
    fixture = TestBed.createComponent(NotificationSettingsComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.pref-input')).toHaveLength(12);
    expect(fixture.nativeElement.querySelectorAll('[name="administratif"]')).toHaveLength(1);
  });

  it('affiche les préférences de direction sans les choix réservés aux familles', () => {
    roles = ['DIRECTEUR'];
    fixture = TestBed.createComponent(NotificationSettingsComponent);
    fixture.detectChanges();
    const names = fixture.debugElement
      .queryAll(By.css('details[open] input'))
      .map((row) => row.nativeElement.name);
    expect(names).toEqual(['message', 'administratif']);
  });

  it('ne présente pas de faux réglages après un échec du chargement', () => {
    api.getSettings.mockReturnValueOnce(throwError(() => new Error('offline')));
    fixture.componentInstance.load();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('input')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Réessayer');
  });

  it('bloque les changements concurrents puis restaure le choix si la sauvegarde échoue', () => {
    const saving = new Subject<NotificationSettings>();
    api.updateSettings.mockReturnValue(saving);
    const input = fixture.nativeElement.querySelector('input[name="acquis"]') as HTMLInputElement;
    input.click();
    fixture.detectChanges();
    expect(api.updateSettings).toHaveBeenCalledWith('ecole-1', { acquis: false });
    expect(fixture.nativeElement.querySelector('input[name="message"]').disabled).toBe(true);
    saving.error(new Error('offline'));
    fixture.detectChanges();
    expect(input.checked).toBe(true);
    expect(input.disabled).toBe(false);
  });

  it('enregistre une préférence modifiée', () => {
    const photoInput = fixture.debugElement.queryAll(By.css('.pref-input'))[2]
      .nativeElement as HTMLInputElement;
    photoInput.checked = false;
    photoInput.dispatchEvent(new Event('change'));

    expect(api.updateSettings).toHaveBeenCalledWith('ecole-1', { photo: false });
  });

  it('active les notifications push de ce téléphone', async () => {
    const component = fixture.componentInstance;

    push.deviceStatus.mockResolvedValue('granted');
    await component.activatePush();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(push.activateWebPush).toHaveBeenCalled();
    expect(component.pushPermission()).toBe('granted');
  });
});
