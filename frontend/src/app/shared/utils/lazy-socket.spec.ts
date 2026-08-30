import { io } from 'socket.io-client';
import { LazySocketConnection, websocketBaseUrl } from './lazy-socket';

jest.mock('socket.io-client', () => ({
  io: jest.fn(),
}));

function makeSocket() {
  return {
    connected: true,
    disconnect: jest.fn(),
    on: jest.fn(),
  };
}

async function flushDynamicImports(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe('websocketBaseUrl', () => {
  it("retire uniquement le suffixe d'API versionnée", () => {
    expect(websocketBaseUrl('https://api.ladoniso.ci/api/v1')).toBe('https://api.ladoniso.ci');
    expect(websocketBaseUrl('https://api.ladoniso.ci/api/v2/')).toBe('https://api.ladoniso.ci');
  });
});

describe('LazySocketConnection', () => {
  const ioMock = io as unknown as jest.Mock;

  beforeEach(() => {
    ioMock.mockReset();
  });

  it('ne connecte pas sans token', () => {
    const connection = new LazySocketConnection({
      namespaceUrl: 'https://api.ladoniso.ci/messages',
      tokenProvider: () => null,
      logTag: 'TestSocket',
    });

    connection.connect(jest.fn());

    expect(ioMock).not.toHaveBeenCalled();
  });

  it('ouvre la socket avec les options communes', async () => {
    const socket = makeSocket();
    const registerHandlers = jest.fn();
    ioMock.mockReturnValue(socket);
    const connection = new LazySocketConnection({
      namespaceUrl: 'https://api.ladoniso.ci/notifications',
      tokenProvider: () => 'jwt-token',
      logTag: 'TestSocket',
    });

    connection.connect(registerHandlers);
    await flushDynamicImports();

    expect(ioMock).toHaveBeenCalledWith(
      'https://api.ladoniso.ci/notifications',
      expect.objectContaining({
        auth: { token: 'jwt-token' },
        transports: ['websocket'],
        reconnection: true,
        reconnectionDelay: 2000,
        reconnectionAttempts: 5,
      }),
    );
    expect(registerHandlers).toHaveBeenCalledWith(socket);
    expect(connection.connected).toBe(true);
  });

  it('ne rouvre pas une socket déjà authentifiée avec le même jeton', async () => {
    const socket = makeSocket();
    ioMock.mockReturnValue(socket);
    const connection = new LazySocketConnection({
      namespaceUrl: 'https://api.ladoniso.ci/notifications',
      tokenProvider: () => 'jwt-token',
      logTag: 'TestSocket',
    });

    connection.connect(jest.fn());
    await flushDynamicImports();
    connection.connect(jest.fn());
    await flushDynamicImports();

    expect(ioMock).toHaveBeenCalledTimes(1);
    expect(socket.disconnect).not.toHaveBeenCalled();
  });

  it('reconnecte automatiquement quand connect() reçoit un JWT renouvelé', async () => {
    const firstSocket = makeSocket();
    const secondSocket = makeSocket();
    const registerHandlers = jest.fn();
    let token = 'jwt-version-1';
    ioMock.mockReturnValueOnce(firstSocket).mockReturnValueOnce(secondSocket);
    const connection = new LazySocketConnection({
      namespaceUrl: 'https://api.ladoniso.ci/notifications',
      tokenProvider: () => token,
      logTag: 'TestSocket',
    });

    connection.connect(registerHandlers);
    await flushDynamicImports();

    token = 'jwt-version-2';
    connection.connect(registerHandlers);
    await flushDynamicImports();

    expect(firstSocket.disconnect).toHaveBeenCalledTimes(1);
    expect(ioMock).toHaveBeenNthCalledWith(
      2,
      'https://api.ladoniso.ci/notifications',
      expect.objectContaining({ auth: { token: 'jwt-version-2' } }),
    );
    expect(registerHandlers).toHaveBeenCalledWith(secondSocket);
    expect(connection.connected).toBe(true);
  });

  it('déconnecte une socket ouverte après annulation', async () => {
    const socket = makeSocket();
    ioMock.mockReturnValue(socket);
    const connection = new LazySocketConnection({
      namespaceUrl: 'https://api.ladoniso.ci/messages',
      tokenProvider: () => 'jwt-token',
      logTag: 'TestSocket',
    });

    connection.connect(jest.fn());
    connection.disconnect();
    await flushDynamicImports();

    expect(socket.disconnect).toHaveBeenCalled();
    expect(connection.connected).toBe(false);
  });

  it("force une nouvelle connexion lors d'un changement d'identité", async () => {
    const firstSocket = makeSocket();
    const secondSocket = makeSocket();
    const registerHandlers = jest.fn();
    let token = 'jwt-user-1';
    ioMock.mockReturnValueOnce(firstSocket).mockReturnValueOnce(secondSocket);
    const connection = new LazySocketConnection({
      namespaceUrl: 'https://api.ladoniso.ci/notifications',
      tokenProvider: () => token,
      logTag: 'TestSocket',
    });

    connection.connect(registerHandlers);
    await flushDynamicImports();

    token = 'jwt-user-2';
    connection.reconnect(registerHandlers);
    await flushDynamicImports();

    expect(firstSocket.disconnect).toHaveBeenCalled();
    expect(ioMock).toHaveBeenNthCalledWith(
      2,
      'https://api.ladoniso.ci/notifications',
      expect.objectContaining({
        auth: { token: 'jwt-user-2' },
      }),
    );
    expect(registerHandlers).toHaveBeenCalledWith(secondSocket);
    expect(connection.connected).toBe(true);
  });
});
