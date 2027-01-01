import { ResponsablesLiesService } from '../famille/responsables-lies.service';
import { MfaSecurityService } from './mfa-security.service';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { TokenBlocklistService } from './token-blocklist.service';
import { LogsService } from '../logs/logs.service';
import { AdminAuditService } from '../admin/admin-audit.service';
import { getModelToken } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  ConflictException,
  UnauthorizedException,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { User } from './user.schema';
import { School } from '../schools/school.schema';
import { Role } from '../common/enums/roles.enum';
import { ActionLog } from '../logs/journal-acces.schema';

// Mock bcryptjs
jest.mock('bcryptjs', () => ({
  hash: jest.fn().mockResolvedValue('$hashed'),
  compare: jest.fn(),
}));
import { compare } from 'bcryptjs';
const mockedCompare = compare as jest.MockedFunction<typeof compare>;

// Mock otplib
jest.mock('otplib', () => ({
  verifySync: jest.fn(),
  generateSecret: jest.fn().mockReturnValue('MOCKSECRET'),
}));
import { verifySync as totpVerify, generateSecret } from 'otplib';
const mockedVerify = totpVerify as jest.MockedFunction<typeof totpVerify>;
const mockedGenerateSecret = generateSecret as jest.MockedFunction<
  typeof generateSecret
>;

const USER_ID = 'user-objectid-123';
const mockUser = {
  _id: { toString: () => USER_ID },
  email: 'test@test.com',
  passwordHash: '$hashed',
  roles: ['DIRECTEUR'],
  ecoleId: 'ecole-123',
  nom: 'Diallo',
  prenom: 'Ibrahima',
  mfaSecret: null,
};

function makeUserModel(overrides: Record<string, jest.Mock> = {}) {
  const model = {
    findOne: jest.fn().mockResolvedValue(null),
    findById: jest.fn().mockResolvedValue(null),
    findByIdAndUpdate: jest.fn().mockResolvedValue(mockUser),
    updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
    create: jest.fn().mockResolvedValue(mockUser),
    find: jest.fn(),
    ...overrides,
  };
  model.find.mockImplementation((filter: unknown) => ({
    limit: async () => {
      const user = await model.findOne(filter);
      return user ? [user] : [];
    },
  }));
  return model;
}

function makeSchoolModel(overrides: Record<string, jest.Mock> = {}) {
  return {
    findById: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    exists: jest.fn().mockResolvedValue(false),
    ...overrides,
  };
}

describe('AuthService', () => {
  let service: AuthService;
  let userModel: ReturnType<typeof makeUserModel>;
  let schoolModel: ReturnType<typeof makeSchoolModel>;
  let jwtService: { sign: jest.Mock; verify: jest.Mock };
  let logsMock: {
    logAudit: jest.Mock;
    log: jest.Mock;
    logConsultation: jest.Mock;
  };
  let adminAuditMock: { log: jest.Mock };

  beforeEach(async () => {
    userModel = makeUserModel();
    schoolModel = makeSchoolModel();
    jwtService = {
      sign: jest.fn().mockReturnValue('mock-token'),
      verify: jest.fn(),
    };

    logsMock = {
      logAudit: jest.fn().mockResolvedValue(undefined),
      log: jest.fn().mockResolvedValue(undefined),
      logConsultation: jest.fn(),
    };
    adminAuditMock = { log: jest.fn().mockResolvedValue(undefined) };

    const blocklistMock = {
      revoke: jest.fn().mockResolvedValue(undefined),
      isRevoked: jest.fn().mockResolvedValue(false),
      revokeAllForUser: jest.fn().mockResolvedValue(undefined),
      getUserRevocationCutoff: jest.fn().mockResolvedValue(0),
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
        { provide: getModelToken(School.name), useValue: schoolModel },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn(),
            getOrThrow: (k: string) =>
              k === 'JWT_SECRET' ? 'test-secret' : '',
          },
        },
        { provide: JwtService, useValue: jwtService },
        { provide: TokenBlocklistService, useValue: blocklistMock },
        { provide: LogsService, useValue: logsMock },
        { provide: AdminAuditService, useValue: adminAuditMock },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  // ── register ──────────────────────────────────────────────────────────────

  describe('register', () => {
    it('vérifie la fonction dans la seule école de l’appelant sans ajouter de droit', async () => {
      schoolModel.exists.mockResolvedValueOnce(true);
      await service.register({
        email: 'personnel@example.test', password: 'Test1234!', ecoleId: 'externe',
        roles: [Role.SURVEILLANT], fonctionPersonnel: 'SECURITE',
      }, { roles: [Role.ADMIN], ecoleId: 'locale' });
      expect(schoolModel.exists).toHaveBeenCalledWith({ _id: 'locale', 'fonctionsPersonnel.code': 'SECURITE' });
      expect(userModel.create).toHaveBeenCalledWith(expect.objectContaining({
        ecoleId: 'locale', roles: [Role.SURVEILLANT], fonctionPersonnel: 'SECURITE',
      }));
    });

    it('refuse une fonction hors catalogue et une affectation à un parent', async () => {
      for (const role of [Role.ENSEIGNANT, Role.PARENT]) {
        await expect(service.register({
          email: 'personnel@example.test', password: 'Test1234!', ecoleId: 'externe',
          roles: [role], fonctionPersonnel: 'PROMOTEUR',
        }, { roles: [Role.ADMIN], ecoleId: 'locale' })).rejects.toThrow('Fonction indisponible');
      }
      expect(userModel.create).not.toHaveBeenCalled();
    });

    it('crée un utilisateur et retourne userId/email/roles', async () => {
      userModel.findOne.mockResolvedValue(null);
      const result = await service.register(
        {
          email: 'test@test.com',
          password: 'pass',
          roles: ['DIRECTEUR'],
          ecoleId: 'ecole-123',
        },
        { roles: ['ADMIN'], ecoleId: 'ecole-123' },
      );
      expect(result.email).toBe('test@test.com');
      expect(result.roles).toContain('DIRECTEUR');
    });

    it('lève ConflictException si email déjà utilisé', async () => {
      userModel.findOne.mockResolvedValue(mockUser);
      await expect(
        service.register(
          {
            email: 'test@test.com',
            password: 'pass',
            roles: ['DIRECTEUR'],
            ecoleId: 'ecole-123',
          },
          { roles: ['ADMIN'], ecoleId: 'ecole-123' },
        ),
      ).rejects.toThrow(ConflictException);
    });

    it("SEC-FIX : un ADMIN ne peut pas s'auto-attribuer SUPER_ADMIN", async () => {
      userModel.findOne.mockResolvedValue(null);
      await expect(
        service.register(
          {
            email: 'evil@test.com',
            password: 'pass',
            roles: ['SUPER_ADMIN'],
            ecoleId: 'ecole-123',
          },
          { roles: ['ADMIN'], ecoleId: 'ecole-123' },
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(userModel.create).not.toHaveBeenCalled();
    });

    it('SEC-FIX : un ADMIN ne peut pas attribuer un rôle institutionnel', async () => {
      userModel.findOne.mockResolvedValue(null);
      await expect(
        service.register(
          {
            email: 'evil@test.com',
            password: 'pass',
            roles: ['SUPERVISEUR_MENA'],
            ecoleId: 'ecole-123',
          },
          { roles: ['DIRECTEUR'], ecoleId: 'ecole-123' },
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('SEC-FIX : un ADMIN ne peut pas créer un compte pour une autre école (ecoleId forcé)', async () => {
      userModel.findOne.mockResolvedValue(null);
      const dto = {
        email: 'nouveau@test.com',
        password: 'pass',
        roles: ['ENSEIGNANT'],
        ecoleId: 'ecole-victime',
      };
      await service.register(dto, { roles: ['ADMIN'], ecoleId: 'ecole-123' });
      expect(userModel.create).toHaveBeenCalledWith(
        expect.objectContaining({ ecoleId: 'ecole-123' }),
      );
    });

    it('SEC-FIX : un appelant sans ecoleId (rôle transversal égaré) est rejeté', async () => {
      userModel.findOne.mockResolvedValue(null);
      await expect(
        service.register(
          {
            email: 'x@test.com',
            password: 'pass',
            roles: ['PARENT'],
            ecoleId: 'ecole-123',
          },
          { roles: ['ADMIN'], ecoleId: null },
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('un SUPER_ADMIN peut créer un compte pour une école et un rôle arbitraires', async () => {
      userModel.findOne.mockResolvedValue(null);
      const dto = {
        email: 'nouveau@test.com',
        password: 'pass',
        roles: ['SUPER_ADMIN'],
        ecoleId: 'peu-importe',
      };
      await service.register(dto, { roles: ['SUPER_ADMIN'], ecoleId: null });
      expect(userModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          ecoleId: 'peu-importe',
          roles: ['SUPER_ADMIN'],
        }),
      );
    });
  });

  // ── login ─────────────────────────────────────────────────────────────────

  describe('login', () => {
    it.each([undefined, 'ecole'] as const)(
      'refuse une école suspendue, même sans contexte portail (%s)',
      async (portal) => {
        userModel.findOne.mockResolvedValue(mockUser);
        mockedCompare.mockResolvedValueOnce(true as never);
        schoolModel.findById.mockReturnValue({
          exec: jest
            .fn()
            .mockResolvedValue({ statut: 'suspended', slug: 'ecole-a' }),
        });
        await expect(
          service.login({
            email: mockUser.email,
            password: 'pass',
            ...(portal ? { portal, schoolId: mockUser.ecoleId } : {}),
          }),
        ).rejects.toThrow(ForbiddenException);
        expect(jwtService.sign).not.toHaveBeenCalled();
      },
    );

    it('retourne access_token et refresh_token sur login réussi', async () => {
      userModel.findOne.mockResolvedValue(mockUser);
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(true);
      const result = await service.login({
        email: 'test@test.com',
        password: 'pass',
      });
      expect(result.access_token).toBe('mock-token');
      expect(result.refresh_token).toBe('mock-token');
      expect(result.expires_in).toBe(900);
    });

    it('journalise la connexion réussie et horodate le compte', async () => {
      userModel.findOne.mockResolvedValue(mockUser);
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(true);

      await service.login(
        { email: 'test@test.com', password: 'pass' },
        { ip: '41.66.1.2', userAgent: 'Chrome' },
      );

      expect(logsMock.logAudit).toHaveBeenCalledWith(
        ActionLog.LOGIN,
        'auth:login',
        expect.objectContaining({
          userId: USER_ID,
          userEmail: 'test@test.com',
          ecoleId: 'ecole-123',
          roles: ['DIRECTEUR'],
          module: 'auth',
          success: true,
          ipAddress: '41.66.1.2',
          userAgent: 'Chrome',
        }),
      );
      expect(userModel.updateOne).toHaveBeenCalledWith(
        { _id: mockUser._id },
        expect.objectContaining({ $inc: { nbConnexions: 1 } }),
      );
    });

    it('journalise un échec de mot de passe sans bloquer le refus', async () => {
      userModel.findOne.mockResolvedValue(mockUser);
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(false);

      await expect(
        service.login({ email: 'test@test.com', password: 'faux' }),
      ).rejects.toThrow(UnauthorizedException);

      expect(logsMock.logAudit).toHaveBeenCalledWith(
        ActionLog.LOGIN_FAILED,
        'auth:login_failed',
        expect.objectContaining({ success: false, ecoleId: 'ecole-123' }),
      );
      expect(userModel.updateOne).not.toHaveBeenCalled();
    });

    it('trace une tentative sur un e-mail inconnu dans la chaîne plateforme', async () => {
      userModel.findOne.mockResolvedValue(null);

      await expect(
        service.login({ email: 'inconnu@test.com', password: 'x' }),
      ).rejects.toThrow(UnauthorizedException);

      // Aucun ecoleId ne peut être déterminé : la chaîne tenant ne peut pas
      // accueillir l'évènement, admin_audit prend le relais.
      expect(logsMock.logAudit).not.toHaveBeenCalled();
      expect(adminAuditMock.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: `AUTH.${ActionLog.LOGIN_FAILED}`,
          actorEmail: 'inconnu@test.com',
        }),
      );
    });

    it('une panne de journalisation ne casse pas la connexion', async () => {
      userModel.findOne.mockResolvedValue(mockUser);
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(true);
      logsMock.logAudit.mockRejectedValueOnce(new Error('mongo down'));
      const spy = jest.spyOn(console, 'error').mockImplementation(() => {});

      const result = await service.login({
        email: 'test@test.com',
        password: 'pass',
      });

      expect(result.access_token).toBe('mock-token');
      spy.mockRestore();
    });

    /*
     * Depuis le 19/08/2026, la MFA est désactivée par défaut sur TOUS les
     * comptes et s'active depuis le profil : aucun rôle n'impose plus
     * l'enrôlement, et un compte sans second facteur entre normalement.
     */
    it('émet une session superadmin complète selon les indicateurs environnement', async () => {
      const previous = process.env.SUPERVISION_MFA_REQUIRED;
      process.env.SUPERVISION_MFA_REQUIRED = 'false';
      jest.spyOn(service['config'], 'get').mockReturnValue('false');
      userModel.findOne.mockResolvedValue({
        ...mockUser,
        roles: [Role.SUPER_ADMIN],
        ecoleId: null,
        mfaSecret: null,
      });
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(true);
      try {
        await service.login({
          email: 'test@test.com',
          password: 'pass',
          portal: 'ministere',
        });
        expect(jwtService.sign).toHaveBeenNthCalledWith(
          1,
          expect.objectContaining({
            mfa_required: false,
            mfa_verified: true,
            mfa_setup_required: false,
            supervision_console_password_required: false,
          }),
          expect.anything(),
        );
      } finally {
        if (previous === undefined) delete process.env.SUPERVISION_MFA_REQUIRED;
        else process.env.SUPERVISION_MFA_REQUIRED = previous;
      }
    });

    it('n’impose plus d’enrôlement à un enseignant sans secret', async () => {
      userModel.findOne.mockResolvedValue({
        ...mockUser,
        roles: [Role.ENSEIGNANT],
        mfaSecret: null,
      });
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(true);

      await service.login({ email: 'test@test.com', password: 'pass' });

      expect(jwtService.sign).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          mfa_required: false,
          mfa_verified: true,
          mfa_setup_required: false,
        }),
        expect.objectContaining({ expiresIn: '15m' }),
      );
    });

    it('challenge le compte qui a CHOISI la double authentification', async () => {
      // Le choix du titulaire prime : c'est lui, et non le rôle, qui décide.
      userModel.findOne.mockResolvedValue({
        ...mockUser,
        roles: [Role.PARENT],
        mfaSecret: 'SECRET',
        mfaEnabled: true,
      });
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(true);

      await service.login({ email: 'test@test.com', password: 'pass' });

      expect(jwtService.sign).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ mfa_required: true, mfa_verified: false }),
        expect.objectContaining({ expiresIn: '15m' }),
      );
    });

    // ── MFA au choix pour ADMIN / DIRECTEUR ────────────────────────────────

    it('n’impose pas d’enrôlement à un DIRECTEUR sans secret : la MFA est à son choix', async () => {
      userModel.findOne.mockResolvedValue({
        ...mockUser,
        roles: [Role.DIRECTEUR],
        mfaSecret: null,
        mfaEnabled: false,
      });
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(true);

      await service.login({ email: 'test@test.com', password: 'pass' });

      expect(jwtService.sign).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          mfa_verified: true,
          mfa_setup_required: false,
        }),
        expect.objectContaining({ expiresIn: '15m' }),
      );
    });

    it('challenge un ADMIN qui a choisi la MFA', async () => {
      userModel.findOne.mockResolvedValue({
        ...mockUser,
        roles: [Role.ADMIN],
        mfaSecret: 'SECRET',
        mfaEnabled: true,
      });
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(true);

      await service.login({ email: 'test@test.com', password: 'pass' });

      expect(jwtService.sign).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          mfa_verified: false,
          mfa_setup_required: false,
        }),
        expect.objectContaining({ expiresIn: '15m' }),
      );
    });

    it('continue de challenger un ADMIN enrôlé avant l’introduction de mfaEnabled', async () => {
      // Comptes historiques : l'attribut n'existe pas en base (mockUser ne le
      // porte pas). Les lire comme un refus désactiverait silencieusement la
      // MFA de tous les administrateurs déjà protégés.
      userModel.findOne.mockResolvedValue({
        ...mockUser,
        roles: [Role.ADMIN],
        mfaSecret: 'SECRET',
      });
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(true);

      await service.login({ email: 'test@test.com', password: 'pass' });

      expect(jwtService.sign).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ mfa_verified: false }),
        expect.objectContaining({ expiresIn: '15m' }),
      );
    });

    it('n’impose rien à un compte cumulant plusieurs rôles', async () => {
      // Le cumul faisait autrefois primer le rôle le plus strict. Plus aucun
      // rôle n'étant contraint, il n'y a plus de plus strict.
      userModel.findOne.mockResolvedValue({
        ...mockUser,
        roles: [Role.ADMIN, Role.ENSEIGNANT],
        mfaSecret: null,
        mfaEnabled: false,
      });
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(true);

      await service.login({ email: 'test@test.com', password: 'pass' });

      expect(jwtService.sign).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          mfa_required: false,
          mfa_setup_required: false,
        }),
        expect.objectContaining({ expiresIn: '15m' }),
      );
    });

    it('inclut le slug existant de l’école dans le token, sans backfill', async () => {
      userModel.findOne.mockResolvedValue(mockUser);
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(true);
      const save = jest.fn();
      schoolModel.findById.mockReturnValue({
        lean: jest.fn().mockReturnThis(),
        exec: jest
          .fn()
          .mockResolvedValue({
            slug: 'ecole-existante',
            pays: 'ML',
            anneeScolaireActive: '2030-2031',
            nom: 'École',
            save,
          }),
      });

      await service.login({ email: 'test@test.com', password: 'pass' });

      expect(save).not.toHaveBeenCalled();
      expect(jwtService.sign).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          ecole_slug: 'ecole-existante',
          ecole_pays: 'ML',
          annee_scolaire_active: '2030-2031',
        }),
        expect.objectContaining({ expiresIn: '15m' }),
      );
    });

    it('génère et sauvegarde un slug (backfill) si l’école n’en a pas encore', async () => {
      userModel.findOne.mockResolvedValue(mockUser);
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(true);
      const save = jest.fn().mockResolvedValue(undefined);
      const schoolDoc: { slug: string | null; nom: string; save: jest.Mock } = {
        slug: null,
        nom: 'École Sans Slug',
        save,
      };
      schoolModel.findById.mockReturnValue({
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(schoolDoc),
      });

      await service.login({ email: 'test@test.com', password: 'pass' });

      expect(save).toHaveBeenCalled();
      expect(schoolDoc.slug).toBe('ecole-sans-slug');
      expect(jwtService.sign).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ ecole_slug: 'ecole-sans-slug' }),
        expect.objectContaining({ expiresIn: '15m' }),
      );
    });

    it('lève UnauthorizedException si utilisateur introuvable', async () => {
      userModel.findOne.mockResolvedValue(null);
      await expect(
        service.login({ email: 'bad@test.com', password: 'pass' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('lève UnauthorizedException si mot de passe incorrect', async () => {
      userModel.findOne.mockResolvedValue(mockUser);
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(false);
      await expect(
        service.login({ email: 'test@test.com', password: 'wrong' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('refuse un compte école sur le portail ministère', async () => {
      userModel.findOne.mockResolvedValue(mockUser);
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(true);

      await expect(
        service.login({
          email: 'test@test.com',
          password: 'pass',
          portal: 'ministere',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('refuse un compte école sur le mauvais portail école', async () => {
      userModel.findOne.mockResolvedValue(mockUser);
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(true);

      await expect(
        service.login({
          email: 'test@test.com',
          password: 'pass',
          portal: 'ecole',
          schoolId: 'autre-ecole',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('refuse un compte direction sur l’espace parents', async () => {
      userModel.findOne.mockResolvedValue(mockUser);
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(true);

      await expect(
        service.login({
          email: 'test@test.com',
          password: 'pass',
          portal: 'ecole',
          schoolId: 'ecole-123',
          audience: 'family',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('refuse un compte parent sur l’espace équipe école', async () => {
      userModel.findOne.mockResolvedValue({ ...mockUser, roles: ['PARENT'] });
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(true);

      await expect(
        service.login({
          email: 'parent@test.com',
          password: 'pass',
          portal: 'ecole',
          schoolId: 'ecole-123',
          audience: 'institution',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('accepte un compte parent sur l’espace parents', async () => {
      userModel.findOne.mockResolvedValue({ ...mockUser, roles: ['PARENT'] });
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(true);

      const result = await service.login({
        email: 'parent@test.com',
        password: 'pass',
        portal: 'ecole',
        schoolId: 'ecole-123',
        audience: 'family',
      });

      expect(result.access_token).toBe('mock-token');
    });

    it('accepte un compte GESTIONNAIRE_CANTINE sur l’espace équipe école', async () => {
      userModel.findOne.mockResolvedValue({
        ...mockUser,
        roles: ['GESTIONNAIRE_CANTINE'],
      });
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(true);

      const result = await service.login({
        email: 'cantine@test.com',
        password: 'pass',
        portal: 'ecole',
        schoolId: 'ecole-123',
        audience: 'institution',
      });

      expect(result.access_token).toBe('mock-token');
    });

    it('accepte un compte RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE sur l’espace équipe école', async () => {
      userModel.findOne.mockResolvedValue({
        ...mockUser,
        roles: ['RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE'],
      });
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(true);

      const result = await service.login({
        email: 'resp.frank@test.com',
        password: 'pass',
        portal: 'ecole',
        schoolId: 'ecole-123',
        audience: 'institution',
      });

      expect(result.access_token).toBe('mock-token');
    });

    it('accepte un compte institutionnel sur le portail ministère', async () => {
      userModel.findOne.mockResolvedValue({
        ...mockUser,
        roles: ['SUPERVISEUR_MENA'],
        ecoleId: null,
      });
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(true);

      const result = await service.login({
        email: 'test@test.com',
        password: 'pass',
        portal: 'ministere',
      });

      expect(result.access_token).toBe('mock-token');
    });
  });

  // ── refresh ───────────────────────────────────────────────────────────────

  describe('refresh', () => {
    it('retourne de nouveaux tokens sur refresh valide', async () => {
      jwtService.verify.mockReturnValue({ sub: USER_ID, type: 'refresh' });
      userModel.findById.mockResolvedValue(mockUser);
      const result = await service.refresh({ refresh_token: 'valid-refresh' });
      expect(result.access_token).toBe('mock-token');
    });

    it('lève UnauthorizedException si refresh token invalide', async () => {
      jwtService.verify.mockImplementation(() => {
        throw new Error('expired');
      });
      await expect(
        service.refresh({ refresh_token: 'bad-token' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('lève UnauthorizedException si type !== refresh', async () => {
      jwtService.verify.mockReturnValue({ sub: USER_ID, type: 'access' });
      await expect(
        service.refresh({ refresh_token: 'wrong-type' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('ne bloque pas un ADMIN ayant renoncé à la MFA lors de la rotation', async () => {
      // Le régime doit être recalculé sur l'état réel du compte. Dérivé du
      // seul rôle, il valait « MFA requise » pour un ADMIN, et comme son
      // refresh token porte mfa_required=false, la rotation lui rendait
      // mfa_verified=false — MfaGuard le bloquait alors partout.
      jwtService.verify.mockReturnValue({
        sub: USER_ID,
        type: 'refresh',
        mfa_required: false,
        mfa_verified: true,
      });
      userModel.findById.mockResolvedValue({
        ...mockUser,
        roles: [Role.ADMIN],
        mfaSecret: null,
        mfaEnabled: false,
      });

      await service.refresh({ refresh_token: 'valid-refresh' });

      expect(jwtService.sign).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ mfa_verified: true }),
        expect.objectContaining({ expiresIn: '15m' }),
      );
    });

    it('ne réhabilite pas une session MFA non vérifiée d’un ADMIN ayant choisi la MFA', async () => {
      jwtService.verify.mockReturnValue({
        sub: USER_ID,
        type: 'refresh',
        mfa_required: true,
        mfa_verified: false,
      });
      userModel.findById.mockResolvedValue({
        ...mockUser,
        roles: [Role.ADMIN],
        mfaSecret: 'SECRET',
        mfaEnabled: true,
      });

      await service.refresh({ refresh_token: 'valid-refresh' });

      expect(jwtService.sign).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ mfa_verified: false }),
        expect.objectContaining({ expiresIn: '15m' }),
      );
    });
  });

  // ── logout ────────────────────────────────────────────────────────────────

  describe('logout', () => {
    it("ne lève pas d'erreur (stateless)", async () => {
      await expect(service.logout()).resolves.not.toThrow();
    });
  });

  // ── verifyTotp ────────────────────────────────────────────────────────────

  describe('verifyTotp', () => {
    it('retourne mfaVerified true si code valide', () => {
      mockedVerify.mockReturnValueOnce({ valid: true, delta: 0 });
      const result = service.verifyTotp({ totp_code: '123456' }, 'SECRET');
      expect(result.mfaVerified).toBe(true);
      expect(mockedVerify).toHaveBeenCalledWith({
        token: '123456',
        secret: 'SECRET',
        algorithm: 'sha1',
        digits: 6,
        period: 30,
        epochTolerance: 30,
      });
    });

    it('lève BadRequestException si code invalide', () => {
      mockedVerify.mockReturnValueOnce({ valid: false });
      expect(() =>
        service.verifyTotp({ totp_code: '000000' }, 'SECRET'),
      ).toThrow(BadRequestException);
    });
  });

  describe('verifyMfaForUser', () => {
    it('ne délivre aucun jeton quand la bibliothèque retourne valid=false', async () => {
      mockedVerify.mockReturnValueOnce({ valid: false });
      userModel.findById.mockResolvedValueOnce({
        ...mockUser,
        mfaSecret: 'SECRET',
      });
      await expect(
        service.verifyMfaForUser(USER_ID, { totp_code: '000000' }),
      ).rejects.toThrow(BadRequestException);
      expect(jwtService.sign).not.toHaveBeenCalled();
    });

    it('réémet des tokens avec mfa_verified=true après code valide', async () => {
      mockedVerify.mockReturnValueOnce({ valid: true, delta: 0 });
      userModel.findById.mockResolvedValueOnce({
        ...mockUser,
        mfaSecret: 'SECRET',
      });

      const result = await service.verifyMfaForUser(USER_ID, {
        totp_code: '123456',
      });

      expect(result).toEqual({
        access_token: 'mock-token',
        refresh_token: 'mock-token',
        expires_in: 900,
      });
      expect(jwtService.sign).toHaveBeenCalledWith(
        expect.objectContaining({ mfa_verified: true }),
        expect.objectContaining({ expiresIn: '15m' }),
      );
    });

    it('rejette un user_id différent de la session JWT', async () => {
      await expect(
        service.verifyMfaForUser(USER_ID, {
          totp_code: '123456',
          user_id: 'autre-user',
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  // ── activation / désactivation au choix (ADMIN, DIRECTEUR) ───────────────

  describe('enrollMfa — QR stable jusqu’à activation', () => {
    it('réutilise l’enrôlement en attente sans changer la clé déjà scannée', async () => {
      userModel.findById.mockResolvedValueOnce({
        ...mockUser,
        pendingMfaSecret: 'EXISTINGBASE32KEY',
      });
      const result = await service.enrollMfa(USER_ID);
      expect(result.manualKey).toBe('EXISTINGBASE32KEY');
      expect(new URL(result.otpauthUrl).searchParams.get('issuer')).toBe(
        'Doniso',
      );
      expect(userModel.updateOne).not.toHaveBeenCalled();
      expect(generateSecret).not.toHaveBeenCalled();
    });
    it('renvoie la clé réellement enregistrée si deux demandes se croisent', async () => {
      userModel.findById
        .mockResolvedValueOnce({ ...mockUser, pendingMfaSecret: null })
        .mockResolvedValueOnce({
          ...mockUser,
          pendingMfaSecret: 'FIRSTREQUESTKEY',
        });
      (generateSecret as jest.Mock).mockReturnValueOnce('SECONDREQUESTKEY');
      const result = await service.enrollMfa(USER_ID);
      expect(userModel.updateOne).toHaveBeenCalledWith(
        { _id: USER_ID, pendingMfaSecret: null, mfaSecret: null },
        { $set: { pendingMfaSecret: 'SECONDREQUESTKEY' } },
      );
      expect(result.manualKey).toBe('FIRSTREQUESTKEY');
      expect(result.otpauthUrl).not.toContain('SECONDREQUESTKEY');
    });
    it('ne fournit pas un QR périmé si l’enrôlement a été validé entre-temps', async () => {
      userModel.findById
        .mockResolvedValueOnce({ ...mockUser, pendingMfaSecret: null })
        .mockResolvedValueOnce({
          ...mockUser,
          pendingMfaSecret: null,
          mfaSecret: 'ACTIVEKEY',
        });
      await expect(service.enrollMfa(USER_ID)).rejects.toThrow(
        'enrôlement MFA a changé',
      );
    });
  });

  describe('activateMfa', () => {
    it('refuse un résultat objet valid=false sans activer de secret', async () => {
      mockedVerify.mockReturnValueOnce({ valid: false });
      userModel.findById.mockResolvedValueOnce({
        ...mockUser,
        pendingMfaSecret: 'PENDING',
      });
      await expect(service.activateMfa(USER_ID, '000000')).rejects.toThrow(
        BadRequestException,
      );
      expect(userModel.updateOne).not.toHaveBeenCalled();
    });

    it('grave le choix en base en même temps que le secret', async () => {
      mockedVerify.mockReturnValueOnce({ valid: true, delta: 0 });
      userModel.findById.mockResolvedValueOnce({
        ...mockUser,
        pendingMfaSecret: 'PENDING',
      });

      await service.activateMfa(USER_ID, '123456');

      expect(userModel.updateOne).toHaveBeenCalledWith(
        { _id: USER_ID, pendingMfaSecret: 'PENDING', mfaSecret: null },
        expect.objectContaining({
          $set: {
            mfaSecret: 'PENDING',
            mfaEnabled: true,
            mfaRecoveryHashes: ['hash'],
          },
        }),
      );
    });
  });

  describe('disableMfa', () => {
    const adminAvecMfa = {
      ...mockUser,
      roles: [Role.ADMIN],
      mfaSecret: 'SECRET',
      mfaEnabled: true,
    };

    it('efface la préférence ET le secret après un code valide', async () => {
      mockedVerify.mockReturnValueOnce({ valid: true, delta: 0 });
      userModel.findById.mockResolvedValueOnce(adminAvecMfa);

      const result = await service.disableMfa(USER_ID, '123456');

      expect(result).toEqual({ disabled: true });
      expect(userModel.updateOne).toHaveBeenCalledWith(
        { _id: USER_ID },
        expect.objectContaining({
          $set: { mfaEnabled: false, mfaSecret: null, mfaRecoveryHashes: [] },
        }),
      );
    });

    it('refuse un code TOTP invalide et ne touche pas au compte', async () => {
      mockedVerify.mockReturnValueOnce({ valid: false });
      userModel.findById.mockResolvedValueOnce(adminAvecMfa);

      await expect(service.disableMfa(USER_ID, '000000')).rejects.toThrow(
        BadRequestException,
      );
      expect(userModel.updateOne).not.toHaveBeenCalled();
    });

    it('laisse un enseignant désactiver sa double authentification', async () => {
      // Elle n'est plus imposée à aucun rôle : la refuser reviendrait à
      // enfermer un titulaire dans un choix qu'il n'a pas fait.
      userModel.findById.mockResolvedValueOnce({
        ...mockUser,
        roles: [Role.ENSEIGNANT],
        mfaSecret: 'SECRET',
        mfaEnabled: true,
      });
      // Le code TOTP reste exigé : une session ouverte sur un poste non
      // verrouillé ne doit pas suffire à retirer la protection du compte.
      mockedVerify.mockReturnValueOnce({ valid: true, delta: 0 });

      await expect(service.disableMfa(USER_ID, '123456')).resolves.toEqual({
        disabled: true,
      });
      // Le secret part avec la préférence : une réactivation repasse par un
      // enrôlement complet.
      expect(userModel.updateOne).toHaveBeenCalledWith(
        { _id: USER_ID },
        expect.objectContaining({
          $set: { mfaEnabled: false, mfaSecret: null, mfaRecoveryHashes: [] },
        }),
      );
    });

    it('refuse si aucune MFA n’est active sur le compte', async () => {
      userModel.findById.mockResolvedValueOnce({
        ...mockUser,
        roles: [Role.ADMIN],
        mfaSecret: null,
        mfaEnabled: false,
      });

      await expect(service.disableMfa(USER_ID, '123456')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('getMfaStatus', () => {
    it('déclare la MFA cochable et désactivable pour un DIRECTEUR équipé', async () => {
      userModel.findById.mockResolvedValueOnce({
        ...mockUser,
        roles: [Role.DIRECTEUR],
        mfaSecret: 'SECRET',
        mfaEnabled: true,
      });

      await expect(service.getMfaStatus(USER_ID)).resolves.toEqual({
        enabled: true,
        mandatory: false,
        canChoose: true,
        canDisable: true,
      });
    });

    it('ne déclare plus aucun compte verrouillé', async () => {
      userModel.findById.mockResolvedValueOnce({
        ...mockUser,
        roles: [Role.ENSEIGNANT],
        mfaSecret: 'SECRET',
      });

      await expect(service.getMfaStatus(USER_ID)).resolves.toEqual({
        enabled: true,
        mandatory: false,
        canChoose: true,
        canDisable: true,
      });
    });
  });

  // ── changePassword ───────────────────────────────────────────────────────

  describe('changePassword', () => {
    it('change le mot de passe, fait retomber mustChangePassword et réémet des tokens', async () => {
      const save = jest.fn().mockResolvedValue(undefined);
      const user = { ...mockUser, mustChangePassword: true, save };
      userModel.findById.mockResolvedValueOnce(user);
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(true);

      const result = await service.changePassword(
        USER_ID,
        { currentPassword: 'AncienMdp1', newPassword: 'NouveauMdp2' },
        { mfaVerified: true },
      );

      expect(save).toHaveBeenCalled();
      expect(user.mustChangePassword).toBe(false);
      expect(result.access_token).toBe('mock-token');
      expect(jwtService.sign).toHaveBeenCalledWith(
        expect.objectContaining({ must_change_password: false }),
        expect.objectContaining({ expiresIn: '15m' }),
      );
    });

    it('lève UnauthorizedException si le mot de passe actuel est incorrect', async () => {
      const user = { ...mockUser, save: jest.fn() };
      userModel.findById.mockResolvedValueOnce(user);
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(false);

      await expect(
        service.changePassword(
          USER_ID,
          { currentPassword: 'Faux12345', newPassword: 'NouveauMdp2' },
          { mfaVerified: true },
        ),
      ).rejects.toThrow(UnauthorizedException);
      expect(user.save).not.toHaveBeenCalled();
    });

    it('lève ConflictException si le nouveau mot de passe est identique à l’actuel', async () => {
      const user = { ...mockUser, save: jest.fn() };
      userModel.findById.mockResolvedValueOnce(user);
      (mockedCompare as unknown as jest.Mock).mockResolvedValueOnce(true);

      await expect(
        service.changePassword(
          USER_ID,
          { currentPassword: 'MemeMdp123', newPassword: 'MemeMdp123' },
          { mfaVerified: true },
        ),
      ).rejects.toThrow(ConflictException);
      expect(user.save).not.toHaveBeenCalled();
    });

    it('lève UnauthorizedException si l’utilisateur est introuvable', async () => {
      userModel.findById.mockResolvedValueOnce(null);

      await expect(
        service.changePassword(
          USER_ID,
          { currentPassword: 'x', newPassword: 'NouveauMdp2' },
          { mfaVerified: true },
        ),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  // ── generateTotpSecret ────────────────────────────────────────────────────

  describe('generateTotpSecret', () => {
    it('retourne un secret et une URL otpauth', () => {
      mockedGenerateSecret.mockReturnValueOnce('MOCKSECRET');
      const { secret, otpauthUrl } = service.generateTotpSecret();
      expect(secret).toBe('MOCKSECRET');
      expect(otpauthUrl).toContain('otpauth://totp/');
    });
  });

  describe('revokeAllForUser', () => {
    it('refuse un ADMIN, même dans son propre établissement', async () => {
      await expect(
        service.revokeAllForUser(USER_ID, {
          roles: [Role.ADMIN],
          ecoleId: 'ecole-123',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('autorise uniquement le SUPER_ADMIN', async () => {
      await service.revokeAllForUser(USER_ID, {
        roles: [Role.SUPER_ADMIN],
        ecoleId: null,
      });

      const blocklist = (
        service as unknown as { blocklist: TokenBlocklistService }
      ).blocklist;
      expect(blocklist.revokeAllForUser).toHaveBeenCalledWith(USER_ID);
    });
  });

  // ── impersonateEcoleAdmin ────────────────────────────────────────────────

  describe('impersonateEcoleAdmin', () => {
    it('refuse aussi l’incarnation d’un établissement suspendu', async () => {
      schoolModel.findById.mockReturnValue({
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({
          _id: { toString: () => 'ecole-123' },
          statut: 'suspended',
          slug: 'ecole-a',
        }),
      });
      await expect(service.impersonateEcoleAdmin('ecole-123')).rejects.toThrow(
        ForbiddenException,
      );
      expect(jwtService.sign).not.toHaveBeenCalled();
    });

    const school = {
      _id: { toString: () => 'ecole-123' },
      nom: 'École A',
      slug: 'ecole-a',
    };

    it("lève NotFoundException si l'établissement est introuvable", async () => {
      schoolModel.findById.mockReturnValue({
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(null),
      });
      await expect(
        service.impersonateEcoleAdmin('ecole-inconnue'),
      ).rejects.toThrow(NotFoundException);
    });

    it("lève NotFoundException si aucun compte admin n'existe pour l'école", async () => {
      schoolModel.findById.mockReturnValue({
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(school),
      });
      userModel.findOne.mockResolvedValue(null);
      await expect(service.impersonateEcoleAdmin('ecole-123')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('émet un token scellé sur le compte DIRECTEUR réel de l’école', async () => {
      schoolModel.findById.mockReturnValue({
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(school),
      });
      userModel.findOne.mockResolvedValueOnce({
        ...mockUser,
        roles: [Role.DIRECTEUR],
      });

      const result = await service.impersonateEcoleAdmin('ecole-123', {
        userId: 'super-1',
        email: 'super@doniso.ci',
        roles: [Role.SUPER_ADMIN],
      });

      expect(result.access_token).toBe('mock-token');
      expect(result.refresh_token).toBe('mock-token');
      expect(result.expires_in).toBe(60 * 60);
      expect(result.impersonationSessionId).toEqual(expect.any(String));
      expect(result.ecole).toEqual({ id: 'ecole-123', nom: 'École A' });
      expect(result.adminUser.email).toBe(mockUser.email);
      expect(jwtService.sign).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          sub: USER_ID,
          impersonated: true,
          impersonated_by_user_id: 'super-1',
          impersonated_by_email: 'super@doniso.ci',
          impersonated_by_roles: [Role.SUPER_ADMIN],
          impersonation_session_id: result.impersonationSessionId,
        }),
        { expiresIn: '1h' },
      );
    });

    it('retombe sur un compte ADMIN si aucun DIRECTEUR n’est trouvé', async () => {
      schoolModel.findById.mockReturnValue({
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(school),
      });
      userModel.findOne
        .mockResolvedValueOnce(null) // DIRECTEUR absent
        .mockResolvedValueOnce({ ...mockUser, roles: [Role.ADMIN] });

      const result = await service.impersonateEcoleAdmin('ecole-123');

      expect(result.adminUser.roles).toEqual([Role.ADMIN]);
    });
  });
  it('ne déduit aucun accord SMS d’une ancienne valeur par défaut', async () => {
    userModel.findById.mockReturnValueOnce({
      select: jest.fn().mockReturnThis(), lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({ telephone: '76123456', smsOptIn: true }),
    });
    await expect(service.contact(USER_ID)).resolves.toEqual({ telephone: '76123456', smsOptIn: false, whatsappOptIn: false });
  });

  it('refuse un accord SMS ambigu ou sans numéro confirmé', async () => {
    await expect(service.updateMe(USER_ID, { smsOptIn: 'false' as never })).rejects.toThrow(BadRequestException);
    await expect(service.updateMe(USER_ID, { smsOptIn: true })).rejects.toThrow(BadRequestException);
  });
});
