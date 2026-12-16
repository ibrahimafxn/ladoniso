import { ResponsablesLiesService } from '../famille/responsables-lies.service';
import { MfaSecurityService } from './mfa-security.service';
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { AuthService } from './auth.service';
import { TokenBlocklistService } from './token-blocklist.service';
import { User } from './user.schema';
import { School } from '../schools/school.schema';
import { LogsService } from '../logs/logs.service';
import { AdminAuditService } from '../admin/admin-audit.service';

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
  let schoolModel: { findById: jest.Mock };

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

    schoolModel = {
      findById: jest
        .fn()
        .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: ResponsablesLiesService, useValue: { diffuser: jest.fn() } },
        {
          provide: MfaSecurityService,
          useValue: {
            protect: (_id: string, value: string) => value,
            reveal: (_id: string, value: string) => value,
            newRecoveryCodes: () => ({
              codes: ['AAAAA-BBBBB-CCCCC-DDDDD'],
              hashes: ['hash'],
            }),
            consumeRecoveryCode: jest.fn(),
          },
        },
        { provide: getModelToken(User.name), useValue: userModel },
        {
          provide: getModelToken(School.name),
          useValue: schoolModel,
        },
        { provide: JwtService, useValue: jwtService },
        {
          provide: ConfigService,
          useValue: { get: jest.fn(), getOrThrow: () => 'jwt-secret' },
        },
        { provide: TokenBlocklistService, useValue: blocklist },
        {
          provide: LogsService,
          useValue: {
            logAuth: jest.fn().mockResolvedValue(undefined),
            logConsultation: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: AdminAuditService,
          useValue: { log: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();

    svc = module.get(AuthService);
  });

  it('refresh : refuse de renouveler une session d’école suspendue', async () => {
    jwtService.verify.mockReturnValue({ sub: 'user-1', type: 'refresh' });
    schoolModel.findById.mockReturnValue({
      exec: jest
        .fn()
        .mockResolvedValue({ statut: 'suspended', slug: 'ecole-a' }),
    });
    await expect(svc.refresh({ refresh_token: 'refresh' })).rejects.toThrow(
      ForbiddenException,
    );
    expect(jwtService.sign).not.toHaveBeenCalled();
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

  it("ne réutilise pas un mfa_verified issu d'un ancien rôle non MFA", async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    jwtService.verify.mockReturnValue({
      sub: 'user-1',
      type: 'refresh',
      jti: 'jti-parent',
      iat: nowSec,
      exp: nowSec + 3600,
      mfa_required: false,
      mfa_verified: true,
    });
    userModel.findById.mockResolvedValueOnce({
      _id: { toString: () => 'user-1' },
      email: 'u@doniso.ci',
      roles: ['ENSEIGNANT'],
      ecoleId: 'ecole-1',
      mfaSecret: 'SECRET',
      nom: 'Diallo',
      prenom: 'Aya',
    });

    await svc.refresh({ refresh_token: 'whatever' });

    const accessPayload = jwtService.sign.mock.calls[0][0] as Record<
      string,
      unknown
    >;
    expect(accessPayload['mfa_setup_required']).toBe(false);
    expect(accessPayload['mfa_verified']).toBe(false);
  });

  it('préserve mfa_verified quand le refresh vient d’une session MFA réellement vérifiée', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    jwtService.verify.mockReturnValue({
      sub: 'user-1',
      type: 'refresh',
      jti: 'jti-mfa',
      iat: nowSec,
      exp: nowSec + 3600,
      mfa_required: true,
      mfa_verified: true,
    });
    userModel.findById.mockResolvedValueOnce({
      _id: { toString: () => 'user-1' },
      email: 'u@doniso.ci',
      roles: ['ENSEIGNANT'],
      ecoleId: 'ecole-1',
      mfaSecret: 'SECRET',
      nom: 'Diallo',
      prenom: 'Aya',
    });

    await svc.refresh({ refresh_token: 'whatever' });

    const accessPayload = jwtService.sign.mock.calls[0][0] as Record<
      string,
      unknown
    >;
    expect(accessPayload['mfa_verified']).toBe(true);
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

  // ── Incarnation (SUPER_ADMIN → admin d'école) ────────────────────────────
  describe('refresh en incarnation', () => {
    const MAINTENANT = Math.floor(Date.now() / 1000);

    /** Refresh token d'une session d'incarnation en cours. */
    function tokenIncarnation(overrides: Record<string, unknown> = {}) {
      return {
        sub: 'admin-ecole-1',
        type: 'refresh',
        jti: 'jti-imp',
        exp: MAINTENANT + 3600,
        iat: MAINTENANT,
        impersonated: true,
        impersonation_session_id: 'session-imp-1',
        impersonated_by_user_id: 'super-admin-9',
        impersonated_by_email: 'sa@doniso.ci',
        impersonation_started_at: MAINTENANT,
        ...overrides,
      };
    }

    /** L'incarné (admin école) puis l'incarnant (super-admin), dans cet ordre. */
    function comptes(rolesIncarnant: string[]) {
      userModel.findById
        .mockResolvedValueOnce({
          _id: { toString: () => 'admin-ecole-1' },
          email: 'dir@ecole.ci',
          roles: ['DIRECTEUR'],
          ecoleId: 'ecole-1',
          nom: 'Koné',
          prenom: 'Awa',
        })
        .mockResolvedValueOnce({
          _id: { toString: () => 'super-admin-9' },
          email: 'sa@doniso.ci',
          roles: rolesIncarnant,
        });
    }

    it("réémet des tokens tant que l'incarnant est toujours SUPER_ADMIN", async () => {
      jwtService.verify.mockReturnValue(tokenIncarnation());
      comptes(['SUPER_ADMIN']);

      const res = await svc.refresh({ refresh_token: 'imp' } as never);

      expect(res.access_token).toBeDefined();
      expect(res.expires_in).toBe(3600);
    });

    /**
     * L'habilitation de l'incarnant n'était vérifiée qu'à l'ENTRÉE en
     * incarnation : un super-admin rétrogradé ou parti gardait la main sur
     * l'établissement aussi longtemps qu'il rafraîchissait.
     */
    it("REFUSE le refresh si l'incarnant n'est plus SUPER_ADMIN (rétrogradation)", async () => {
      jwtService.verify.mockReturnValue(tokenIncarnation());
      comptes(['ENSEIGNANT']); // rétrogradé depuis l'entrée en incarnation

      await expect(
        svc.refresh({ refresh_token: 'imp' } as never),
      ).rejects.toThrow(UnauthorizedException);
    });

    it("REFUSE le refresh si le compte de l'incarnant a disparu", async () => {
      jwtService.verify.mockReturnValue(tokenIncarnation());
      userModel.findById
        .mockResolvedValueOnce({
          _id: { toString: () => 'admin-ecole-1' },
          email: 'dir@ecole.ci',
          roles: ['DIRECTEUR'],
          ecoleId: 'ecole-1',
        })
        .mockResolvedValueOnce(null); // compte supprimé

      await expect(
        svc.refresh({ refresh_token: 'imp' } as never),
      ).rejects.toThrow(UnauthorizedException);
    });

    /**
     * Le token d'incarnation dure 1 h, mais chaque refresh en réémettait un
     * autre d'1 h : le plafond était décoratif et une session de support pouvait
     * courir indéfiniment.
     */
    it("REFUSE le refresh au-delà de la durée maximale de session (plus d'extension infinie)", async () => {
      jwtService.verify.mockReturnValue(
        tokenIncarnation({
          impersonation_started_at: MAINTENANT - 9 * 60 * 60, // 9 h > plafond 8 h
        }),
      );
      comptes(['SUPER_ADMIN']); // incarnant toujours habilité, mais session trop vieille

      await expect(
        svc.refresh({ refresh_token: 'imp' } as never),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('conserve la date de début de session à travers la rotation', async () => {
      const debut = MAINTENANT - 30 * 60;
      jwtService.verify.mockReturnValue(
        tokenIncarnation({ impersonation_started_at: debut }),
      );
      comptes(['SUPER_ADMIN']);

      await svc.refresh({ refresh_token: 'imp' } as never);

      // Si la rotation repartait de « maintenant », la borne de session ne
      // serait jamais atteinte.
      const payloads = jwtService.sign.mock.calls.map(
        (c) => c[0] as Record<string, unknown>,
      );
      expect(
        payloads.every((p) => p['impersonation_started_at'] === debut),
      ).toBe(true);
    });

    it("recharge impersonated_by_roles depuis la base (piste d'audit préservée)", async () => {
      jwtService.verify.mockReturnValue(tokenIncarnation());
      comptes(['SUPER_ADMIN']);

      await svc.refresh({ refresh_token: 'imp' } as never);

      // Le refresh token ne portait pas `impersonated_by_roles` : la rotation
      // les perdait, et l'audit voyait une incarnation « sans rôles ».
      const accessPayload = jwtService.sign.mock.calls[0][0] as Record<
        string,
        unknown
      >;
      expect(accessPayload['impersonated_by_roles']).toEqual(['SUPER_ADMIN']);
      expect(accessPayload['impersonated_by_user_id']).toBe('super-admin-9');
    });
  });
});
