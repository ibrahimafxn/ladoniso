import { MessagesGateway } from './messages.gateway';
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

describe('MessagesGateway', () => {
  let gateway: MessagesGateway;

  beforeEach(() => {
    jest.clearAllMocks();
    gateway = new MessagesGateway(
      {} as never,
      makeConfig() as never,
      {} as never,
    );
  });

  describe('handleConnection', () => {
    it('déconnecte le client si le jeton est invalide/absent', async () => {
      mockedVerify.mockResolvedValue(null);
      const socket = makeSocket('bad-token');
      await gateway.handleConnection(socket as never);
      expect(socket.disconnect).toHaveBeenCalled();
      expect(socket.join).not.toHaveBeenCalled();
    });

    it('rejoint la room user:<sub> pour un jeton valide', async () => {
      mockedVerify.mockResolvedValue({ sub: 'user-1' });
      const socket = makeSocket('good-token');
      await gateway.handleConnection(socket as never);
      expect(socket.join).toHaveBeenCalledWith('user:user-1');
      expect(socket.disconnect).not.toHaveBeenCalled();
    });
  });

  describe('handleDisconnect', () => {
    it("ne lève pas d'erreur", () => {
      expect(() => gateway.handleDisconnect({} as never)).not.toThrow();
    });
  });

  describe('notifyNewMessage / notifyMessageRead', () => {
    it('émet new_message dans la room du destinataire', () => {
      const emit = jest.fn();
      const to = jest.fn().mockReturnValue({ emit });
      gateway.server = { to } as never;
      gateway.notifyNewMessage('user-2', { texte: 'salut' });
      expect(to).toHaveBeenCalledWith('user:user-2');
      expect(emit).toHaveBeenCalledWith('new_message', { texte: 'salut' });
    });

    it('émet message_read dans la room de l’expéditeur', () => {
      const emit = jest.fn();
      const to = jest.fn().mockReturnValue({ emit });
      gateway.server = { to } as never;
      gateway.notifyMessageRead('user-3', 'msg-1');
      expect(to).toHaveBeenCalledWith('user:user-3');
      expect(emit).toHaveBeenCalledWith('message_read', { messageId: 'msg-1' });
    });
  });
});
