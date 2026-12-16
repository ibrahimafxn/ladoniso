import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Subject } from 'rxjs';
import {
  NotificationsApiService,
  AppNotification,
  NotificationSettings,
} from './notifications-api.service';
import { NotificationsRealtimeService } from './notifications-realtime.service';

describe('NotificationsApiService', () => {
  let service: NotificationsApiService;
  let httpMock: HttpTestingController;
  let notification$: Subject<AppNotification>;

  beforeEach(() => {
    notification$ = new Subject<AppNotification>();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        NotificationsApiService,
        {
          provide: NotificationsRealtimeService,
          useValue: { notification$ },
        },
      ],
    });
    service = TestBed.inject(NotificationsApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('charge et met à jour les préférences', () => {
    service.getSettings('ecole-1').subscribe((settings) => {
      expect(settings.photo).toBe(false);
    });
    const getReq = httpMock.expectOne(
      (req) =>
        req.url.endsWith('/notifications/settings') && req.params.get('ecoleId') === 'ecole-1',
    );
    expect(getReq.request.method).toBe('GET');
    getReq.flush({
      presence: true,
      absence: true,
      photo: false,
      message: true,
      evenement: true,
      devoir: true,
      acquis: true,
      bulletin: true,
      paiement: true,
      securite: true,
      administratif: true,
      institutionnel: true,
    } satisfies NotificationSettings);

    service.updateSettings('ecole-1', { photo: true }).subscribe((settings) => {
      expect(settings.photo).toBe(true);
    });
    const patchReq = httpMock.expectOne(
      (req) =>
        req.url.endsWith('/notifications/settings') && req.params.get('ecoleId') === 'ecole-1',
    );
    expect(patchReq.request.method).toBe('PATCH');
    expect(patchReq.request.body).toEqual({ photo: true });
    patchReq.flush({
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
    } satisfies NotificationSettings);
  });

  it('incrémente le compteur quand une notification temps réel arrive', () => {
    expect(service.unreadCount()).toBe(0);

    notification$.next({
      _id: 'notif-1',
      type: 'PHOTO_AJOUTEE',
      priorite: 'NORMALE',
      titre: 'Photo',
      corps: 'Une photo a été ajoutée.',
      lue: false,
      createdAt: new Date().toISOString(),
    });

    expect(service.unreadCount()).toBe(1);
  });
});
