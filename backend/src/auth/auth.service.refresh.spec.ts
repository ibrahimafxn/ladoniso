import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { AuthService } from './auth.service';
import { TokenBlocklistService } from './token-blocklist.service';
import { User } from './user.schema';
import { School } from '../schools/school.schema';

/**
 * SEC-09 — vérifie le contrat rotation/révocation des refresh tokens :
 *  - refresh avec JTI blocklisté → 401
 *  - refresh avec iat antérieur à un cutoff user → 401
 *  - refresh nominal → rotation : l'ancien JTI est ajouté à la blocklist
 *  - logout → blocklist du JTI courant
 */
describe('AuthService — rotation et révocation refresh (SEC-09)', () => {
  let svc: AuthService;
  let jwtService: { sign: jest.Mock; verify: jest.Mock };
  let blocklist: {
    revoke: jest.Mock;
    isRevoked: jest.Mock;
    revokeAllForUser: jest.Mock;
    getUserRevocationCutoff: jest.Mock;
  };
  let userModel: { findById: jest.Mock };

  beforeEach(async () => {
    jwtService = {
      sign: jest.fn().mockReturnValue('new-token'),
      verify: jest.fn(),
    };
    blocklist = {
      revoke: jest.fn().mockResolvedValue(undefined),
      isRevoked: jest.fn().mockResolvedValue(false),
      revokeAllForUser: jest.fn().mockResolvedValue(undefined),
      getUserRevocationCutoff: jest.fn().mockResolvedValue(0),
    };
    userModel = {
      findById: jest.fn().mockResolvedValue({
        _id: { toString: () => 'user-1' },
        email: 'u@doniso.ci',
        roles: ['PARENT'],
        ecoleId: 'ecole-1',
        mfaSecret: null,
        nom: 'Diallo',
        prenom: 'Aya',
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: getModelToken(User.name), useValue: userModel },
        {
          provide: getModelToken(School.name),
          useValue: {
            findById: jest
              .fn()
              .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
          },
        },
        { provide: JwtService, useValue: jwtService },
        {
          provide: ConfigService,
          useValue: { getOrThrow: () => 'jwt-secret' },
        },
        { provide: TokenBlocklistService, useValue: blocklist },
      ],
    }).compile();

    svc = module.get(AuthService);
  });

  it('refresh : 401 si JTI blocklisté', async () => {
    jwtService.verify.mockReturnValue({
      sub: 'user-1',
      type: 'refresh',
      jti: 'jti-blocklisted',
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
    });
    blocklist.isRevoked.mockResolvedValueOnce(true);

    await expect(svc.refresh({ refresh_token: 'whatever' })).rejects.toThrow(
      UnauthorizedException,
    );
    expect(blocklist.isRevoked).toHaveBeenCalledWith('jti-blocklisted');
  });

  it('refresh : 401 si iat antérieur au cutoff user (revoke-all)', async () => {
    const iatSec = Math.floor((Date.now() - 60_000) / 1000); // émis il y a 1 min
    jwtService.verify.mockReturnValue({
      sub: 'user-1',
      type: 'refresh',
      jti: 'jti-ok',
      iat: iatSec,
      exp: iatSec + 3600,
    });
    blocklist.getUserRevocationCutoff.mockResolvedValueOnce(Date.now()); // cutoff = maintenant

    await expect(svc.refresh({ refresh_token: 'whatever' })).rejects.toThrow(
      /révoqué \(compte\)/,
    );
  });

  it("refresh nominal : blocklist l'ancien JTI (rotation) et renvoie de nouveaux tokens", async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    jwtService.verify.mockReturnValue({
      sub: 'user-1',
      type: 'refresh',
      jti: 'jti-courant',
      iat: nowSec,
      exp: nowSec + 3600,
    });

    const tokens = await svc.refresh({ refresh_token: 'whatever' });
    expect(tokens.access_token).toBe('new-token');
    expect(blocklist.revoke).toHaveBeenCalledWith(
      'jti-courant',
      expect.any(Number),
    );
    expect(blocklist.revoke.mock.calls[0][1] as number).toBeGreaterThan(0);
  });

  it('logout : blocklist le JTI du refresh token transmis', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    jwtService.verify.mockReturnValue({
      sub: 'user-1',
      jti: 'jti-logout',
      exp: nowSec + 7200,
    });

    await svc.logout('some-refresh-token');
    expect(blocklist.revoke).toHaveBeenCalledWith(
      'jti-logout',
      expect.any(Number),
    );
  });

  it('logout : silencieux si le token est invalide (token déjà expiré)', async () => {
    jwtService.verify.mockImplementation(() => {
      throw new Error('jwt expired');
    });
    await expect(svc.logout('expired-token')).resolves.toBeUndefined();
    expect(blocklist.revoke).not.toHaveBeenCalled();
  });

  it('revokeAllForUser : un SUPER_ADMIN peut révoquer n’importe quel compte', async () => {
    await svc.revokeAllForUser('user-42', {
      roles: ['SUPER_ADMIN'],
      ecoleId: null,
    });
    expect(blocklist.revokeAllForUser).toHaveBeenCalledWith('user-42');
  });

  it('revokeAllForUser SEC-FIX : un ADMIN ne peut pas révoquer globalement les sessions', async () => {
    await expect(
      svc.revokeAllForUser('user-1', {
        roles: ['ADMIN'],
        ecoleId: 'ecole-1',
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(blocklist.revokeAllForUser).not.toHaveBeenCalled();
  });

  it("revokeAllForUser SEC-FIX : un ADMIN ne peut pas révoquer un compte d'une autre école", async () => {
    await expect(
      svc.revokeAllForUser('user-1', {
        roles: ['ADMIN'],
        ecoleId: 'ecole-AUTRE',
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(blocklist.revokeAllForUser).not.toHaveBeenCalled();
  });

  it('revokeAllForUser SEC-FIX : rejette si le compte cible est introuvable', async () => {
    userModel.findById.mockResolvedValueOnce(null);
    await expect(
      svc.revokeAllForUser('user-inconnu', {
        roles: ['ADMIN'],
        ecoleId: 'ecole-1',
      }),
    ).rejects.toThrow(ForbiddenException);
  });
});
