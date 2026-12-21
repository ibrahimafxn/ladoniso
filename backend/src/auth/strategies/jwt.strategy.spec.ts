import { JwtStrategy } from './jwt.strategy';
import { ConfigService } from '@nestjs/config';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';

const mockConfig = {
  getOrThrow: (key: string) => (key === 'JWT_SECRET' ? 'test-secret' : ''),
};

const mockBlocklist = {
  isRevoked: jest.fn().mockResolvedValue(false),
  getUserRevocationCutoff: jest.fn().mockResolvedValue(0),
};

describe('JwtStrategy', () => {
  let strategy: JwtStrategy;
  const schoolQuery = {
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn(),
  };
  const schoolModel = { findById: jest.fn().mockReturnValue(schoolQuery) };

  beforeEach(() => {
    jest.clearAllMocks();
    mockBlocklist.isRevoked.mockResolvedValue(false);
    mockBlocklist.getUserRevocationCutoff.mockResolvedValue(0);
    schoolQuery.exec.mockResolvedValue({ statut: 'active' });
    strategy = new JwtStrategy(
      mockConfig as ConfigService,
      mockBlocklist as never,
      schoolModel as never,
      {} as never,
    );
  });

  describe('validate', () => {
    it('refuse un jeton encore valide quand son école vient d’être suspendue', async () => {
      schoolQuery.exec.mockResolvedValue({ statut: 'suspended' });
      await expect(
        strategy.validate({
          sub: 'user-id',
          email: 'test@test.com',
          token_use: 'access',
          ecole_id: 'school-a',
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(schoolModel.findById).toHaveBeenCalledWith('school-a');
    });

    it('relit la configuration du planning sans nouvelle connexion', async () => {
      const payload = {
        sub: 'user-id', email: 'test@test.com', token_use: 'access' as const, ecole_id: 'school-a',
      };
      expect((await strategy.validate(payload)).planningActif).toBe(true);
      schoolQuery.exec.mockResolvedValue({ statut: 'active', planningActif: false });
      expect((await strategy.validate(payload)).planningActif).toBe(false);
      schoolQuery.exec.mockResolvedValue({ statut: 'active', pointageActif: false });
      expect(await strategy.validate(payload)).toMatchObject({
        planningActif: true, pointageActif: false,
      });
    });

    it.each(['active', 'trial'])('autorise une école %s', async (statut) => {
      schoolQuery.exec.mockResolvedValue({ statut });
      const result = await strategy.validate({
        sub: 'user-id',
        email: 'test@test.com',
        token_use: 'access',
        ecole_id: 'school-a',
      });
      expect(result.ecoleId).toBe('school-a');
    });

    it('revalide le statut à chaque requête, puis autorise la réactivation', async () => {
      const payload = {
        sub: 'user-id',
        email: 'test@test.com',
        token_use: 'access',
        ecole_id: 'school-a',
      };
      await expect(strategy.validate(payload)).resolves.toBeDefined();
      schoolQuery.exec.mockResolvedValue({ statut: 'suspended' });
      await expect(strategy.validate(payload)).rejects.toThrow(
        ForbiddenException,
      );
      schoolQuery.exec.mockResolvedValue({ statut: 'active' });
      await expect(strategy.validate(payload)).resolves.toBeDefined();
    });

    it('préserve la connexion plateforme pour gérer les écoles suspendues', async () => {
      const result = await strategy.validate({
        sub: 'super-admin',
        email: 'admin@test.com',
        token_use: 'access',
        realm_access: { roles: ['SUPER_ADMIN'] },
      });
      expect(result.userId).toBe('super-admin');
      expect(schoolModel.findById).not.toHaveBeenCalled();
    });

    it("retourne l'objet user si payload valide", async () => {
      const payload = {
        sub: 'user-id',
        token_use: 'access',
        email: 'test@test.com',
        realm_access: { roles: ['DIRECTEUR'] },
        mfa_verified: true,
      };

      const result = await strategy.validate(payload);
      expect(result).toEqual({
        planningActif: true,
        pointageActif: true,
        userId: 'user-id',
        authTime: 0,
        impersonationReadOnly: false,
        email: 'test@test.com',
        roles: ['DIRECTEUR'],
        mfaVerified: true,
        mfaSetupRequired: false,
        mustChangePassword: false,
        prenom: null,
        nom: null,
        ecoleId: undefined,
        ecoleSlug: null,
        scopeIepp: null,
        scopeRegion: null,
        institutionalProfileCode: null,
        isDemo: false,
        // Champs d'impersonation (support « se connecter en tant que ») :
        // absents du JWT standard, ils sont normalisés à leur valeur neutre.
        impersonated: false,
        impersonationSessionId: null,
        impersonatedByUserId: null,
        impersonatedByEmail: null,
        impersonatedByRoles: [],
        tokenJti: null,
        tokenExp: null,
      });
    });

    it('expose les périmètres IEPP/DRENA présents dans le JWT', async () => {
      const payload = {
        sub: 'user-drena',
        token_use: 'access',
        email: 'dren@test.com',
        realm_access: { roles: ['SUPERVISEUR_DRENA'] },
        scope_region: 'Bouaké 1',
        scope_iepp: null,
      };

      const result = await strategy.validate(payload);

      expect(result.scopeRegion).toBe('Bouaké 1');
      expect(result.scopeIepp).toBeNull();
    });

    it('retourne des rôles vides si realm_access absent', async () => {
      const payload = {
        sub: 'uid',
        token_use: 'access',
        email: 'test@test.com',
      };
      const result = await strategy.validate(payload);
      expect(result.roles).toEqual([]);
    });

    it('retourne mfaVerified false si absent', async () => {
      const payload = {
        sub: 'uid',
        token_use: 'access',
        email: 'test@test.com',
      };
      const result = await strategy.validate(payload);
      expect(result.mfaVerified).toBe(false);
    });

    it('lève UnauthorizedException si sub absent', async () => {
      await expect(
        strategy.validate({ sub: '', email: 'test@test.com' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('retourne mfaVerified true si présent dans le payload', async () => {
      const payload = {
        sub: 'uid',
        token_use: 'access',
        email: 'test@test.com',
        mfa_verified: true,
      };
      const result = await strategy.validate(payload);
      expect(result.mfaVerified).toBe(true);
    });

    it('expose mfaSetupRequired quand le payload demande un enrôlement MFA', async () => {
      const payload = {
        sub: 'uid',
        token_use: 'access',
        email: 'test@test.com',
        mfa_setup_required: true,
      };
      const result = await strategy.validate(payload);
      expect(result.mfaSetupRequired).toBe(true);
    });
  });

  /**
   * SEC — Révocation du token d'ACCÈS.
   *
   * Auparavant la stratégie faisait aveuglément confiance aux claims : aucun
   * logout, aucune réinitialisation de mot de passe, aucune rétrogradation de
   * rôle ni suppression de compte ne pouvait invalider un token d'accès en
   * cours (la blocklist n'était consultée que sur /auth/refresh).
   */
  describe('révocation', () => {
    it('REFUSE un token dont le JTI est blocklisté (déconnexion de cet appareil)', async () => {
      mockBlocklist.isRevoked.mockResolvedValue(true);

      await expect(
        strategy.validate({
          sub: 'uid',
          token_use: 'access',
          email: 'test@test.com',
          jti: 'jti-revoque',
        }),
      ).rejects.toThrow(UnauthorizedException);

      expect(mockBlocklist.isRevoked).toHaveBeenCalledWith('jti-revoque');
    });

    it('REFUSE un token émis AVANT une coupure globale du compte', async () => {
      const cutoff = Date.now();
      mockBlocklist.getUserRevocationCutoff.mockResolvedValue(cutoff);

      // Token émis 60 s avant la coupure.
      const iat = Math.floor((cutoff - 60_000) / 1000);

      await expect(
        strategy.validate({
          sub: 'uid',
          token_use: 'access',
          email: 'test@test.com',
          iat,
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('ACCEPTE un token émis APRÈS la coupure (reconnexion légitime)', async () => {
      const cutoff = Date.now();
      mockBlocklist.getUserRevocationCutoff.mockResolvedValue(cutoff);

      const iat = Math.floor((cutoff + 60_000) / 1000);

      const result = await strategy.validate({
        sub: 'uid',
        token_use: 'access',
        email: 'test@test.com',
        iat,
      });
      expect(result.userId).toBe('uid');
    });

    it("expose le JTI et l'exp du token pour permettre au logout de le révoquer", async () => {
      const result = await strategy.validate({
        sub: 'uid',
        token_use: 'access',
        email: 'test@test.com',
        jti: 'jti-courant',
        exp: 1234,
      });

      expect(result.tokenJti).toBe('jti-courant');
      expect(result.tokenExp).toBe(1234);
    });
  });
});
