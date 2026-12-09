import { NotificationsGateway } from './notifications.gateway';
import * as wsTokenUtil from '../auth/ws-token.util';
jest.mock('../auth/ws-token.util');
const verify = wsTokenUtil.verifyWsAccessToken as jest.Mock;
const socket = () => ({
  handshake: { auth: { token: 'token' } },
  join: jest.fn(),
  disconnect: jest.fn(),
  emit: jest.fn(),
});

describe('NotificationsGateway — émissions authentifiées', () => {
  let gateway: NotificationsGateway;
  beforeEach(() => {
    jest.resetAllMocks();
    verify.mockResolvedValue({ sub: 'user-1' });
    gateway = new NotificationsGateway(
      {} as never,
      { getOrThrow: () => 'secret' } as never,
      {} as never,
    );
  });
  afterEach(() => gateway.onModuleDestroy());

  it('refuse la connexion lorsque la session est refusée', async () => {
    verify.mockResolvedValue(null);
    const client = socket();
    await gateway.handleConnection(client as never);
    expect(client.disconnect).toHaveBeenCalledWith(true);
    expect(client.join).not.toHaveBeenCalled();
  });

  it('revalide avant notification et ne diffuse qu’au destinataire', async () => {
    const client = socket();
    await gateway.handleConnection(client as never);
    await gateway.notifyNewNotification('user-1', { titre: 'x' });
    expect(verify).toHaveBeenCalledTimes(2);
    expect(client.emit).toHaveBeenCalledWith('notification', { titre: 'x' });
    await gateway.notifyNewNotification('other-user', { titre: 'x' });
    expect(client.emit).toHaveBeenCalledTimes(1);
  });

  it('coupe une session révoquée avant notification', async () => {
    const client = socket();
    await gateway.handleConnection(client as never);
    verify.mockResolvedValue(null);
    await gateway.notifyNewNotification('user-1', { titre: 'x' });
    expect(client.emit).not.toHaveBeenCalled();
    expect(client.disconnect).toHaveBeenCalledWith(true);
  });

  it('revalide avant settings_updated et ne diffuse qu’au destinataire', async () => {
    const client = socket();
    await gateway.handleConnection(client as never);
    await gateway.notifySettingsUpdated('user-1', { son: true });
    expect(verify).toHaveBeenCalledTimes(2);
    expect(client.emit).toHaveBeenCalledWith('settings_updated', { son: true });
    await gateway.notifySettingsUpdated('other-user', { son: true });
    expect(client.emit).toHaveBeenCalledTimes(1);
  });

  it('coupe une session révoquée avant settings_updated', async () => {
    const client = socket();
    await gateway.handleConnection(client as never);
    verify.mockResolvedValue(null);
    await gateway.notifySettingsUpdated('user-1', { son: true });
    expect(client.emit).not.toHaveBeenCalled();
    expect(client.disconnect).toHaveBeenCalledWith(true);
  });

  it('ne diffuse plus après une déconnexion', async () => {
    const client = socket();
    await gateway.handleConnection(client as never);
    gateway.handleDisconnect(client as never);
    await gateway.notifyNewNotification('user-1', {});
    expect(client.emit).not.toHaveBeenCalled();
  });
});
