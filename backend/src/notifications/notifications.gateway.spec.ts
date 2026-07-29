import { NotificationsGateway } from './notifications.gateway';
import * as wsTokenUtil from '../auth/ws-token.util';

jest.mock('../auth/ws-token.util');
const mockedVerify = wsTokenUtil.verifyWsAccessToken as jest.Mock;

function makeConfig() {
  return { getOrThrow: jest.fn().mockReturnValue('secret') };
}

function makeSocket(token?: string) {
  return {
    handshake: { auth: token !== undefined ? { token } : {} },
    disconnect: jest.fn(),
    join: jest.fn().mockResolvedValue(undefined),
  };
}

describe('NotificationsGateway', () => {
  let gateway: NotificationsGateway;

  beforeEach(() => {
    jest.clearAllMocks();
    gateway = new NotificationsGateway(
      {} as never,
      makeConfig() as never,
      {} as never,
    );
  });

  describe('handleConnection', () => {
    it('déconnecte le client si le jeton est invalide/absent', async () => {
      mockedVerify.mockResolvedValue(null);
      const socket = makeSocket();
      await gateway.handleConnection(socket as never);
      expect(socket.disconnect).toHaveBeenCalled();
      expect(socket.join).not.toHaveBeenCalled();
    });

    it('rejoint la room user:<sub> pour un jeton valide', async () => {
      mockedVerify.mockResolvedValue({ sub: 'user-1' });
      const socket = makeSocket('good-token');
      await gateway.handleConnection(socket as never);
      expect(socket.join).toHaveBeenCalledWith('user:user-1');
    });
  });

  describe('handleDisconnect', () => {
    it("ne lève pas d'erreur", () => {
      expect(() => gateway.handleDisconnect({} as never)).not.toThrow();
    });
  });

  describe('notifyNewNotification / notifySettingsUpdated', () => {
    it('émet notification dans la room du destinataire', () => {
      const emit = jest.fn();
      const to = jest.fn().mockReturnValue({ emit });
      gateway.server = { to } as never;
      gateway.notifyNewNotification('user-2', { titre: 'x' });
      expect(to).toHaveBeenCalledWith('user:user-2');
      expect(emit).toHaveBeenCalledWith('notification', { titre: 'x' });
    });

    it('émet settings_updated dans la room du destinataire', () => {
      const emit = jest.fn();
      const to = jest.fn().mockReturnValue({ emit });
      gateway.server = { to } as never;
      gateway.notifySettingsUpdated('user-3', { son: true });
      expect(to).toHaveBeenCalledWith('user:user-3');
      expect(emit).toHaveBeenCalledWith('settings_updated', { son: true });
    });

    it("n'échoue pas si server est indéfini (optional chaining)", () => {
      gateway.server = undefined as never;
      expect(() =>
        gateway.notifyNewNotification('user-4', {}),
      ).not.toThrow();
    });
  });
});
