import { ConfigService } from '@nestjs/config';
import { compare, hash } from 'bcryptjs';
import { SupervisionAccountService } from './supervision-account.service';

jest.mock('bcryptjs', () => ({ compare: jest.fn(), hash: jest.fn() }));

describe('Compte supervision géré par environnement', () => {
  const env = {
    SUPERVISION_ENV_ACCOUNT_ENABLED: 'true',
    SUPERVISION_EMAIL: 'owner@example.com',
    SUPERVISION_PASSWORD: 'a-strong-supervision-password',
  };
  const setup = (user: unknown = null, overrides = {}) => {
    const users = {
      findOne: jest
        .fn()
        .mockReturnValue({ exec: jest.fn().mockResolvedValue(user) }),
      create: jest.fn(),
    };
    const blocklist = { revokeAllForUser: jest.fn() };
    const service = new SupervisionAccountService(
      new ConfigService({ ...env, ...overrides }),
      users as never,
      blocklist as never,
    );
    return { users, blocklist, service };
  };
  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(hash).mockImplementation(async () => 'hashed' as never);
  });
  it('ne touche pas la base sans activation explicite', async () => {
    const { service, users } = setup(null, {
      SUPERVISION_ENV_ACCOUNT_ENABLED: 'false',
    });
    await service.onApplicationBootstrap();
    expect(users.findOne).not.toHaveBeenCalled();
  });
  it('crée un compte plateforme avec un hash, sans mot de passe en clair', async () => {
    const { service, users } = setup();
    await service.onApplicationBootstrap();
    expect(users.create).toHaveBeenCalledWith(
      expect.objectContaining({
        email: env.SUPERVISION_EMAIL,
        passwordHash: 'hashed',
        roles: ['SUPER_ADMIN'],
        ecoleId: null,
      }),
    );
    expect(JSON.stringify(users.create.mock.calls)).not.toContain(
      env.SUPERVISION_PASSWORD,
    );
  });
  it.each([
    { roles: ['PARENT'] },
    { roles: ['SUPER_ADMIN'], ecoleId: 'school' },
    { roles: ['SUPER_ADMIN', 'ADMIN'] },
  ])('refuse la promotion implicite %j', async (user) => {
    const { service, users } = setup(user);
    await expect(service.onApplicationBootstrap()).rejects.toThrow(
      'non exclusivement',
    );
    expect(users.create).not.toHaveBeenCalled();
    expect(hash).not.toHaveBeenCalled();
  });
  it('conserve les sessions et le hash si le mot de passe est identique', async () => {
    jest.mocked(compare).mockImplementation(async () => true as never);
    const user = {
      roles: ['SUPER_ADMIN'],
      passwordHash: 'existing',
      save: jest.fn(),
    };
    const { service, blocklist } = setup(user);
    await service.onApplicationBootstrap();
    expect(blocklist.revokeAllForUser).not.toHaveBeenCalled();
    expect(user.save).not.toHaveBeenCalled();
  });
  it('révoque les sessions avant de changer le mot de passe sans effacer la MFA', async () => {
    jest.mocked(compare).mockImplementation(async () => false as never);
    const user = {
      _id: 'owner',
      roles: ['SUPER_ADMIN'],
      passwordHash: 'old',
      mfaSecret: 'totp',
      save: jest.fn(),
    };
    const { service, blocklist } = setup(user);
    await service.onApplicationBootstrap();
    expect(blocklist.revokeAllForUser).toHaveBeenCalledWith('owner');
    expect(user.passwordHash).toBe('hashed');
    expect(user.mfaSecret).toBe('totp');
    expect(user.save).toHaveBeenCalledTimes(1);
  });
  it('ne change pas le mot de passe si Redis refuse la révocation', async () => {
    const user = {
      _id: 'owner',
      roles: ['SUPER_ADMIN'],
      passwordHash: 'old',
      save: jest.fn(),
    };
    const { service, blocklist } = setup(user);
    blocklist.revokeAllForUser.mockRejectedValue(new Error('redis'));
    await expect(service.onApplicationBootstrap()).rejects.toThrow('redis');
    expect(user.passwordHash).toBe('old');
    expect(user.save).not.toHaveBeenCalled();
  });
  it.each(['short', 'é'.repeat(40)])(
    'refuse une longueur incompatible avec bcrypt',
    async (password) => {
      const { service, users } = setup(null, {
        SUPERVISION_PASSWORD: password,
      });
      await expect(service.onApplicationBootstrap()).rejects.toThrow(
        'Identifiants',
      );
      expect(users.findOne).not.toHaveBeenCalled();
    },
  );
});
