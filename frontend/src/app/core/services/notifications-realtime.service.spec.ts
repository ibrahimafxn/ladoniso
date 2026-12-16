import { TestBed } from '@angular/core/testing';
import { io } from 'socket.io-client';
import { NotificationsRealtimeService } from './notifications-realtime.service';
import { TokenStorageService } from '../auth/token-storage.service';
import { AppNotification, NotificationSettings } from './notifications-api.service';
import { environment } from '../../../environments/environment';

jest.mock('socket.io-client', () => ({
  io: jest.fn(),
}));

function makeSocket() {
  const handlers = new Map<string, (payload: unknown) => void>();
  const socket = {
    connected: true,
    on: jest.fn((event: string, handler: (payload: unknown) => void) => {
      handlers.set(event, handler);
      return socket;
    }),
    disconnect: jest.fn(() => {
      socket.connected = false;
    }),
  };
  return { socket, handlers };
}

async function flushDynamicImports(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe('NotificationsRealtimeService', () => {
  let tokenStorage: { getAccessToken: jest.Mock };
  const ioMock = io as unknown as jest.Mock;

  beforeEach(() => {
    tokenStorage = { getAccessToken: jest.fn().mockReturnValue('jwt-token') };
    ioMock.mockReset();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  function createService() {
    TestBed.configureTestingModule({
      providers: [
        NotificationsRealtimeService,
        { provide: TokenStorageService, useValue: tokenStorage },
      ],
    });
    return TestBed.inject(NotificationsRealtimeService);
  }

  it('ne crée pas de socket sans token JWT', () => {
    tokenStorage.getAccessToken.mockReturnValue(null);
    const service = createService();

    service.connect();

    expect(ioMock).not.toHaveBeenCalled();
  });

  it('se connecte au namespace notifications avec le token courant', async () => {
    const { socket } = makeSocket();
    ioMock.mockReturnValue(socket);
    const service = createService();

    service.connect();
    await flushDynamicImports();

    expect(ioMock).toHaveBeenCalledWith(
      `${environment.apiUrl.replace('/api/v1', '')}/notifications`,
      expect.objectContaining({
        auth: { token: 'jwt-token' },
        transports: ['websocket'],
        reconnection: true,
      }),
    );
    expect(socket.on).toHaveBeenCalledWith('notification', expect.any(Function));
    expect(socket.on).toHaveBeenCalledWith('settings_updated', expect.any(Function));
  });

  it('publie les notifications et préférences reçues par WebSocket', async () => {
    const { socket, handlers } = makeSocket();
    ioMock.mockReturnValue(socket);
    const service = createService();
    const notifications: AppNotification[] = [];
    const settingsUpdates: NotificationSettings[] = [];
    const settings: NotificationSettings = {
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
    };
    const notification: AppNotification = {
      _id: 'notif-1',
      type: 'PHOTO_AJOUTEE',
      priorite: 'NORMALE',
      titre: 'Photo',
      corps: 'Une photo a été ajoutée.',
      lue: false,
      createdAt: '2026-05-22T08:00:00.000Z',
    };

    service.notification$.subscribe((item) => notifications.push(item));
    service.settingsUpdated$.subscribe((item) => settingsUpdates.push(item));
    service.connect();
    await flushDynamicImports();
    handlers.get('notification')?.(notification);
    handlers.get('settings_updated')?.(settings);

    expect(notifications).toEqual([notification]);
    expect(settingsUpdates).toEqual([settings]);
  });

  it('déconnecte la socket active', async () => {
    const { socket } = makeSocket();
    ioMock.mockReturnValue(socket);
    const service = createService();

    service.connect();
    await flushDynamicImports();
    expect(service.connected).toBe(true);

    service.disconnect();

    expect(socket.disconnect).toHaveBeenCalled();
    expect(service.connected).toBe(false);
  });
});
