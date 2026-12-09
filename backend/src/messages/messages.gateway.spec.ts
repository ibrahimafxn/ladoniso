import { MessagesGateway } from './messages.gateway';
import * as wsTokenUtil from '../auth/ws-token.util';
jest.mock('../auth/ws-token.util');
const verify = wsTokenUtil.verifyWsAccessToken as jest.Mock;
const socket = () => ({
  handshake: { auth: { token: 'token' } },
  join: jest.fn(),
  disconnect: jest.fn(),
  emit: jest.fn(),
});

describe('MessagesGateway — émissions authentifiées', () => {
  let gateway: MessagesGateway;
  beforeEach(() => {
    jest.resetAllMocks();
    verify.mockResolvedValue({ sub: 'user-1' });
    gateway = new MessagesGateway(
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

  it('revalide avant new_message et ne diffuse qu’au destinataire', async () => {
    const client = socket();
    await gateway.handleConnection(client as never);
    await gateway.notifyNewMessage('user-1', { texte: 'salut' });
    expect(verify).toHaveBeenCalledTimes(2);
    expect(client.emit).toHaveBeenCalledWith('new_message', { texte: 'salut' });
    await gateway.notifyNewMessage('other-user', { texte: 'salut' });
    expect(client.emit).toHaveBeenCalledTimes(1);
  });

  it('coupe une session révoquée avant new_message', async () => {
    const client = socket();
    await gateway.handleConnection(client as never);
    verify.mockResolvedValue(null);
    await gateway.notifyNewMessage('user-1', { texte: 'salut' });
    expect(client.emit).not.toHaveBeenCalled();
    expect(client.disconnect).toHaveBeenCalledWith(true);
  });

  it('revalide avant message_read et ne diffuse qu’au destinataire', async () => {
    const client = socket();
    await gateway.handleConnection(client as never);
    await gateway.notifyMessageRead('user-1', 'msg-1');
    expect(verify).toHaveBeenCalledTimes(2);
    expect(client.emit).toHaveBeenCalledWith('message_read', {
      messageId: 'msg-1',
    });
    await gateway.notifyMessageRead('other-user', 'msg-1');
    expect(client.emit).toHaveBeenCalledTimes(1);
  });

  it('coupe une session révoquée avant message_read', async () => {
    const client = socket();
    await gateway.handleConnection(client as never);
    verify.mockResolvedValue(null);
    await gateway.notifyMessageRead('user-1', 'msg-1');
    expect(client.emit).not.toHaveBeenCalled();
    expect(client.disconnect).toHaveBeenCalledWith(true);
  });

  it('ne diffuse plus après une déconnexion', async () => {
    const client = socket();
    await gateway.handleConnection(client as never);
    gateway.handleDisconnect(client as never);
    await gateway.notifyNewMessage('user-1', {});
    expect(client.emit).not.toHaveBeenCalled();
  });
});
