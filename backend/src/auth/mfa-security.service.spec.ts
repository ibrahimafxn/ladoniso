import { CryptoService } from '../crypto/crypto.service';
import { MfaSecurityService } from './mfa-security.service';
import { UnauthorizedException } from '@nestjs/common';

describe('Clés MFA chiffrées et codes de récupération personnels', () => {
  const crypto = new CryptoService({
    getOrThrow: () => 'ab'.repeat(32),
  } as never);
  let users: { updateOne: jest.Mock; find: jest.Mock };
  let service: MfaSecurityService;
  beforeEach(() => {
    users = {
      updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
      find: jest.fn(),
    };
    service = new MfaSecurityService(users as never, crypto);
  });
  it('chiffre chaque clé avec un IV distinct et la lie à son titulaire', () => {
    const first = service.protect('user-a', 'JBSWY3DPEHPK3PXP');
    const second = service.protect('user-a', 'JBSWY3DPEHPK3PXP');
    expect(first).not.toContain('JBSWY3DPEHPK3PXP');
    expect(first).not.toEqual(second);
    expect(service.reveal('user-a', first)).toBe('JBSWY3DPEHPK3PXP');
    expect(() => service.reveal('user-b', first)).toThrow(
      UnauthorizedException,
    );
    expect(() =>
      service.reveal(
        'user-a',
        first.slice(0, -2) + (first.endsWith('00') ? 'ff' : '00'),
      ),
    ).toThrow();
  });
  it('génère dix codes aléatoires et ne conserve que des empreintes liées au compte', () => {
    const { codes, hashes } = service.newRecoveryCodes('user-a');
    expect(new Set(codes).size).toBe(10);
    for (const [i, code] of codes.entries()) {
      expect(code).toMatch(/^[A-F0-9]{5}(?:-[A-F0-9]{5}){3}$/);
      expect(hashes[i]).toMatch(/^[a-f0-9]{64}$/);
      expect(hashes[i]).not.toBe(service.recoveryHash('user-b', code));
      expect(hashes[i]).toBe(
        service.recoveryHash('user-a', code.toLowerCase()),
      );
    }
  });
  it('consomme un code avec une seule suppression atomique pour le compte authentifié', async () => {
    const code = 'AAAAA-BBBBB-CCCCC-DDDDD';
    await service.consumeRecoveryCode('user-a', code);
    const hash = service.recoveryHash('user-a', code);
    expect(users.updateOne).toHaveBeenCalledWith(
      { _id: 'user-a', mfaRecoveryHashes: hash, mfaSecret: { $ne: null } },
      { $pull: { mfaRecoveryHashes: hash } },
    );
    users.updateOne.mockResolvedValueOnce({ modifiedCount: 0 });
    await expect(service.consumeRecoveryCode('user-a', code)).rejects.toThrow(
      UnauthorizedException,
    );
    await expect(
      service.consumeRecoveryCode('user-a', '123456'),
    ).rejects.toThrow(UnauthorizedException);
  });
  it('migre sans changer les secrets et sans écraser une activation concurrente', async () => {
    users.find.mockReturnValue({
      select: () => ({
        lean: () => ({
          cursor: () =>
            (async function* () {
              yield {
                _id: 'user-a',
                mfaSecret: 'ACTIVEKEY',
                pendingMfaSecret: 'PENDINGKEY',
              };
            })(),
        }),
      }),
    });
    await service.onModuleInit();
    expect(users.updateOne).toHaveBeenCalledTimes(2);
    for (const [filter, change] of users.updateOne.mock.calls) {
      const field = filter.mfaSecret ? 'mfaSecret' : 'pendingMfaSecret';
      expect(service.reveal('user-a', change.$set[field])).toBe(filter[field]);
    }
  });
});
