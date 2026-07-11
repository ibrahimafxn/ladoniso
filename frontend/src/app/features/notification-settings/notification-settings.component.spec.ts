import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { of, Subject } from 'rxjs';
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
  bulletin: true,
  paiement: true,
  securite: true,
  administratif: true,
  institutionnel: true,
};

describe('NotificationSettingsComponent', () => {
  let fixture: ComponentFixture<NotificationSettingsComponent>;
  let api: { getSettings: jest.Mock; updateSettings: jest.Mock };
  let push: {
    webPushPermission: jest.Mock;
    activateWebPush: jest.Mock;
    deactivateWebPush: jest.Mock;
  };

  beforeEach(async () => {
    api = {
      getSettings: jest.fn().mockReturnValue(of(SETTINGS)),
      updateSettings: jest.fn().mockReturnValue(of({ ...SETTINGS, photo: false })),
    };
    push = {
      webPushPermission: jest.fn().mockReturnValue('default'),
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
        { provide: AuthService, useValue: { currentUser: () => ({ ecoleId: 'ecole-1' }) } },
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
    expect(fixture.nativeElement.textContent).toContain('Photos');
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

    component.activatePush();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(push.activateWebPush).toHaveBeenCalled();
    expect(component.pushMessage()).toContain('activées');
  });
});
