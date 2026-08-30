import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from './auth.service';
import { TokenStorageService } from './token-storage.service';
import { ChatSocketService } from '../services/chat-socket.service';
import { NotificationsRealtimeService } from '../services/notifications-realtime.service';
import { PushNotificationsService } from '../services/push-notifications.service';
import { PwaBrandingService } from '../services/pwa-branding.service';
import { AppBadgeService } from '../services/app-badge.service';

@Component({ template: '', standalone: true })
class StubComponent {}

const MOCK_JWT =
  'eyJhbGciOiJIUzI1NiJ9.' +
  btoa(
    JSON.stringify({
      sub: 'uid-push',
      email: 'parent@test.com',
      realm_access: { roles: ['PARENT'] },
      ecole_id: 'ecole-1',
      ecole_slug: 'ladoniso',
    }),
  ).replace(/=/g, '') +
  '.signature';

describe('AuthService — cycle push de session', () => {
  let service: AuthService;
  let httpMock: HttpTestingController;
  let tokenStorage: TokenStorageService;
  let push: {
    syncForUser: jest.Mock<Promise<void>, [string]>;
    releaseCurrentDevice: jest.Mock<Promise<void>, []>;
  };

  beforeEach(() => {
    push = {
      syncForUser: jest.fn().mockResolvedValue(undefined),
      releaseCurrentDevice: jest.fn().mockResolvedValue(undefined),
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'login/:slug', component: StubComponent }]),
        AuthService,
        TokenStorageService,
        {
          provide: ChatSocketService,
          useValue: {
            connect: jest.fn(),
            disconnect: jest.fn(),
            reconnect: jest.fn(),
          },
        },
        {
          provide: NotificationsRealtimeService,
          useValue: {
            connect: jest.fn(),
            disconnect: jest.fn(),
            reconnect: jest.fn(),
          },
        },
        { provide: PushNotificationsService, useValue: push },
        {
          provide: PwaBrandingService,
          useValue: {
            reset: jest.fn(),
            preferredSchoolId: jest.fn().mockReturnValue(null),
          },
        },
        {
          provide: AppBadgeService,
          useValue: { clear: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    });

    service = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
    tokenStorage = TestBed.inject(TokenStorageService);
    tokenStorage.clearTokens();
  });

  afterEach(() => {
    httpMock.verify();
    tokenStorage.clearTokens();
  });

  it('synchronise le push après authentification', () => {
    service.login('parent@test.com', 'secret').subscribe();

    const req = httpMock.expectOne((request) => request.url.includes('/auth/login'));
    req.flush({
      access_token: MOCK_JWT,
      refresh_token: 'refresh-1',
      expires_in: 3600,
    });

    expect(push.syncForUser).toHaveBeenCalledWith('uid-push');
  });

  it('libère le device avant d’effacer les jetons lors du logout', () => {
    service.setSession({
      access_token: MOCK_JWT,
      refresh_token: 'refresh-1',
      expires_in: 3600,
    });
    push.releaseCurrentDevice.mockImplementation(async () => {
      expect(tokenStorage.getAccessToken()).toBe(MOCK_JWT);
    });

    service.logout();

    expect(push.releaseCurrentDevice).toHaveBeenCalledTimes(1);
    expect(tokenStorage.getAccessToken()).toBeNull();

    const req = httpMock.expectOne((request) => request.url.includes('/auth/logout'));
    req.flush({});
  });
});
