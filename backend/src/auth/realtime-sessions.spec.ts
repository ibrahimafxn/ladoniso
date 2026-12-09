import { RealtimeSessions } from './realtime-sessions';

describe('Durée et révocation des sessions temps réel', () => {
  const client = () => ({
    join: jest.fn(),
    emit: jest.fn(),
    disconnect: jest.fn(),
  });
  afterEach(() => jest.useRealTimers());

  it('déconnecte à expiration même sans événement', async () => {
    jest.useFakeTimers();
    const validate = jest
      .fn()
      .mockResolvedValue({ sub: 'u', exp: Math.floor(Date.now() / 1000) + 10 });
    const sessions = new RealtimeSessions(validate);
    const socket = client();
    await sessions.connect(socket as never, 'token');
    jest.advanceTimersByTime(10_000);
    expect(socket.disconnect).toHaveBeenCalledWith(true);
    await sessions.emit('u', 'secret', {});
    expect(socket.emit).not.toHaveBeenCalled();
    sessions.close();
  });
  it('ne fuit aucune donnée si la validation échoue pendant une émission', async () => {
    const validate = jest.fn().mockResolvedValue({ sub: 'u' });
    const sessions = new RealtimeSessions(validate);
    const socket = client();
    await sessions.connect(socket as never, 'token');
    validate.mockRejectedValue(new Error('MongoDB/Redis indisponible'));
    await sessions.emit('u', 'secret', { donnees: 'privées' });
    expect(socket.emit).not.toHaveBeenCalled();
    expect(socket.disconnect).toHaveBeenCalledWith(true);
    sessions.close();
  });
});
