import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { SwPush } from '@angular/service-worker';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { of } from 'rxjs';
import { PushNotificationsService, pushNotificationRoute } from './push-notifications.service';
import { TokenStorageService } from '../auth/token-storage.service';

jest.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: jest.fn(),
    getPlatform: jest.fn(),
  },
}));

jest.mock('@capacitor/push-notifications', () => ({
  PushNotifications: {
    checkPermissions: jest.fn(),
    requestPermissions: jest.fn(),
    register: jest.fn(),
    addListener: jest.fn(),
    removeAllListeners: jest.fn(),
    unregister: jest.fn(),
  },
}));

describe('PushNotificationsService — cycle device natif', () => {
  let service: PushNotificationsService;
  let tokenStorage: TokenStorageService;
  let httpMock: HttpTestingController;
  let registrationCallback: ((token: { value: string }) => void) | null;

  const capacitor = Capacitor as unknown as {
    isNativePlatform: jest.Mock;
    getPlatform: jest.Mock;
  };
  const nativePush = PushNotifications as unknown as {
    checkPermissions: jest.Mock;
    requestPermissions: jest.Mock;
    register: jest.Mock;
    addListener: jest.Mock;
    removeAllListeners: jest.Mock;
    unregister: jest.Mock;
  };

  beforeEach(() => {
    registrationCallback = null;
    localStorage.clear();

    capacitor.isNativePlatform.mockReset().mockReturnValue(true);
    capacitor.getPlatform.mockReset().mockReturnValue('android');
    nativePush.checkPermissions.mockReset().mockResolvedValue({ receive: 'granted' });
    nativePush.requestPermissions.mockReset().mockResolvedValue({ receive: 'granted' });
    nativePush.register.mockReset().mockResolvedValue(undefined);
    nativePush.removeAllListeners.mockReset().mockResolvedValue(undefined);
    nativePush.unregister.mockReset().mockResolvedValue(undefined);
    nativePush.addListener
      .mockReset()
      .mockImplementation((event: string, callback: (value: unknown) => void) => {
        if (event === 'registration') {
          registrationCallback = callback as (token: { value: string }) => void;
        }
        return Promise.resolve({ remove: jest.fn() });
      });

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        PushNotificationsService,
        TokenStorageService,
        {
          provide: SwPush,
          useValue: {
            isEnabled: false,
            notificationClicks: { subscribe: jest.fn() },
            subscription: of(null),
            requestSubscription: jest.fn(),
          },
        },
      ],
    });

    tokenStorage = TestBed.inject(TokenStorageService);
    tokenStorage.clearTokens();
    tokenStorage.setTokens('access-token', 'refresh-token');
    service = TestBed.inject(PushNotificationsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    tokenStorage.clearTokens();
    localStorage.clear();
  });

  it('enregistre le device une seule fois pour la même identité et mémorise le token', async () => {
    await service.syncForUser('user-a');

    expect(nativePush.register).toHaveBeenCalledTimes(1);
    expect(registrationCallback).not.toBeNull();

    registrationCallback?.({ value: 'fcm-device-1' });
    const registerRequest = httpMock.expectOne((request) =>
      request.url.endsWith('/devices/push-token'),
    );
    expect(registerRequest.request.method).toBe('POST');
    expect(registerRequest.request.body).toEqual({
      fcmToken: 'fcm-device-1',
      platform: 'android',
    });
    registerRequest.flush({ ok: true });

    expect(localStorage.getItem('doniso-native-fcm-token')).toBe('fcm-device-1');

    await service.syncForUser('user-a');
    expect(nativePush.register).toHaveBeenCalledTimes(1);
  });

  it('détache le token côté serveur et local avant un changement de compte', async () => {
    await service.syncForUser('user-a');
    registrationCallback?.({ value: 'fcm-device-1' });
    const registerRequest = httpMock.expectOne((request) =>
      request.url.endsWith('/devices/push-token'),
    );
    registerRequest.flush({ ok: true });

    const release = service.releaseCurrentDevice();
    const deleteRequest = httpMock.expectOne(
      (request) => request.url.endsWith('/devices/push-token') && request.method === 'DELETE',
    );
    expect(deleteRequest.request.body).toEqual({ fcmToken: 'fcm-device-1' });
    deleteRequest.flush({ ok: true });
    await release;

    expect(nativePush.removeAllListeners).toHaveBeenCalledTimes(1);
    expect(nativePush.unregister).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('doniso-native-fcm-token')).toBeNull();

    await service.syncForUser('user-b');
    expect(nativePush.register).toHaveBeenCalledTimes(2);
  });

  it('ne rattache pas un appareil tant qu’aucune session JWT n’existe', async () => {
    tokenStorage.clearTokens();

    await service.init();

    expect(nativePush.register).not.toHaveBeenCalled();
  });
});

describe('Destination des notifications de dossier', () => {
  it.each(['DOSSIER_DEPOSE', 'DOSSIER_MODIFIE_FAMILLE'])(
    '%s ouvre directement son dossier',
    (type) => {
      expect(pushNotificationRoute(type, 'dossier-2027')).toBe('/inscriptions/dossier-2027');
      expect(pushNotificationRoute(type)).toBe('/inscriptions');
    },
  );
});
