import { ConfigService } from '@nestjs/config';
import { TokenBlocklistService } from './token-blocklist.service';

const mockRedisInstance = {
  on: jest.fn(),
  connect: jest.fn().mockResolvedValue(undefined),
  disconnect: jest.fn(),
};
jest.mock('ioredis', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => mockRedisInstance),
}));

/** ConfigService minimal qui n'expose jamais REDIS_URL → force le fallback mémoire. */
function makeConfig(
  values: Record<string, string | undefined> = {},
): ConfigService {
  return {
    get: (k: string, d?: string) => values[k] ?? d,
    getOrThrow: (k: string) => values[k] ?? '',
  } as unknown as ConfigService;
}

describe('TokenBlocklistService — fallback mémoire (SEC-09)', () => {
  let svc: TokenBlocklistService;

  beforeEach(async () => {
    svc = new TokenBlocklistService(makeConfig({}), null);
    await svc.onModuleInit();
  });

  afterEach(async () => {
    await svc.onModuleDestroy();
  });

  it('isRevoked() est faux pour un JTI inconnu', async () => {
    expect(await svc.isRevoked('jti-inconnu')).toBe(false);
  });

  it('revoke() puis isRevoked() renvoie true', async () => {
    await svc.revoke('jti-1', 60);
    expect(await svc.isRevoked('jti-1')).toBe(true);
  });

  it('revoke() avec TTL ≤ 0 est un no-op', async () => {
    await svc.revoke('jti-2', 0);
    expect(await svc.isRevoked('jti-2')).toBe(false);
  });

  it('le JTI expire après son TTL', async () => {
    await svc.revoke('jti-3', 1); // 1 s
    expect(await svc.isRevoked('jti-3')).toBe(true);
    // Avance manuelle de la date pour éviter d'attendre 1 s
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 1500);
    expect(await svc.isRevoked('jti-3')).toBe(false);
  });

  it('revokeAllForUser() pose un cutoff > 0', async () => {
    const before = Date.now();
    await svc.revokeAllForUser('user-42');
    const cutoff = await svc.getUserRevocationCutoff('user-42');
    expect(cutoff).toBeGreaterThanOrEqual(before);
  });

  it('getUserRevocationCutoff() vaut 0 pour un user jamais révoqué', async () => {
    expect(await svc.getUserRevocationCutoff('user-jamais')).toBe(0);
  });

  it('isRevoked("") est faux sans même consulter le store', async () => {
    expect(await svc.isRevoked('')).toBe(false);
  });
});

function makeRedisMock() {
  return {
    set: jest.fn().mockResolvedValue('OK'),
    exists: jest.fn().mockResolvedValue(0),
    get: jest.fn().mockResolvedValue(null),
    connect: jest.fn().mockResolvedValue(undefined),
    disconnect: jest.fn(),
  };
}

describe('TokenBlocklistService — client Redis injecté', () => {
  let redis: ReturnType<typeof makeRedisMock>;
  let svc: TokenBlocklistService;

  beforeEach(async () => {
    redis = makeRedisMock();
    svc = new TokenBlocklistService(
      makeConfig({ REDIS_URL: 'redis://unused' }),
      redis as never,
    );
    await svc.onModuleInit();
  });

  it("n'appelle pas Redis.connect si un client est déjà injecté", () => {
    expect(redis.connect).not.toHaveBeenCalled();
  });

  it('revoke écrit dans Redis avec le préfixe et le TTL corrects', async () => {
    await svc.revoke('jti-1', 120);
    expect(redis.set).toHaveBeenCalledWith(
      'auth:revoked:jti:jti-1',
      '1',
      'EX',
      120,
    );
  });

  it('ignore un TTL <= 0 sans appeler Redis', async () => {
    await svc.revoke('jti-1', 0);
    expect(redis.set).not.toHaveBeenCalled();
  });

  it('isRevoked interroge Redis (exists)', async () => {
    redis.exists.mockResolvedValue(1);
    expect(await svc.isRevoked('jti-1')).toBe(true);
    expect(redis.exists).toHaveBeenCalledWith('auth:revoked:jti:jti-1');
  });

  it('revokeAllForUser écrit le cutoff dans Redis avec TTL 30 jours', async () => {
    await svc.revokeAllForUser('user-1');
    expect(redis.set).toHaveBeenCalledWith(
      'auth:revoked:user:user-1',
      expect.any(String),
      'EX',
      60 * 60 * 24 * 30,
    );
  });

  it('getUserRevocationCutoff lit et convertit la valeur Redis', async () => {
    redis.get.mockResolvedValue('123456');
    expect(await svc.getUserRevocationCutoff('user-1')).toBe(123456);
  });

  it('onModuleDestroy ne déconnecte pas un client injecté (non possédé)', async () => {
    await svc.onModuleDestroy();
    expect(redis.disconnect).not.toHaveBeenCalled();
  });
});

describe('TokenBlocklistService — création interne du client Redis', () => {
  beforeEach(() => jest.clearAllMocks());

  it('crée et connecte son propre client si Redis est explicitement activé', async () => {
    const svc = new TokenBlocklistService(
      makeConfig({
        REDIS_ENABLED: 'true',
        REDIS_URL: 'redis://localhost:6379',
      }),
      null,
    );
    await svc.onModuleInit();
    expect(mockRedisInstance.on).toHaveBeenCalledWith('error', expect.any(Function));
    expect(mockRedisInstance.connect).toHaveBeenCalled();
  });

  it('déconnecte le client possédé à la destruction du module', async () => {
    const svc = new TokenBlocklistService(
      makeConfig({
        REDIS_ENABLED: 'true',
        REDIS_URL: 'redis://localhost:6379',
      }),
      null,
    );
    await svc.onModuleInit();
    await svc.onModuleDestroy();
    expect(mockRedisInstance.disconnect).toHaveBeenCalled();
  });

  it('bascule en fallback mémoire si la connexion Redis échoue', async () => {
    mockRedisInstance.connect.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    const svc = new TokenBlocklistService(
      makeConfig({
        REDIS_ENABLED: 'true',
        REDIS_URL: 'redis://localhost:6379',
      }),
      null,
    );
    await svc.onModuleInit();
    // Toujours fonctionnel malgré l'échec Redis, via le fallback mémoire.
    await svc.revoke('jti-1', 60);
    expect(await svc.isRevoked('jti-1')).toBe(true);
  });
});
