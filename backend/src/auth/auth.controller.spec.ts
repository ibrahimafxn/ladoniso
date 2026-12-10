import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AdminAuditService } from '../admin/admin-audit.service';
import { ROLES_KEY } from './decorators/roles.decorator';
import { Role } from '../common/enums/roles.enum';

const mockAuthService = {
  login: jest.fn(),
  refresh: jest.fn(),
  logout: jest.fn(),
  verifyTotp: jest.fn(),
  verifyMfaForUser: jest.fn(),
  impersonateEcoleAdmin: jest.fn(),
  register: jest.fn(),
  revokeAllForUser: jest.fn(),
};

const mockAuditService = {
  log: jest.fn().mockResolvedValue(undefined),
};

describe('AuthController', () => {
  let controller: AuthController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: mockAuthService },
        { provide: AdminAuditService, useValue: mockAuditService },
      ],
    })
      .overrideGuard(require('./guards/jwt-auth.guard').JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<AuthController>(AuthController);
    jest.clearAllMocks();
  });

  describe('login', () => {
    it('appelle authService.login et retourne les tokens', async () => {
      const tokens = {
        access_token: 'acc',
        refresh_token: 'ref',
        expires_in: 28800,
      };
      mockAuthService.login.mockResolvedValueOnce(tokens);

      const req = {
        ip: '10.0.0.9',
        headers: {
          'user-agent': 'jest',
          'x-forwarded-for': '41.66.1.2, 10.0.0.1',
        },
      };
      const result = await controller.login(
        { email: 'test@test.com', password: 'pass' },
        req as never,
      );
      expect(result).toEqual(tokens);
      // L'IP retenue est celle du client (1er maillon de x-forwarded-for),
      // pas celle du reverse proxy.
      expect(mockAuthService.login).toHaveBeenCalledWith(
        { email: 'test@test.com', password: 'pass' },
        { ip: '41.66.1.2', userAgent: 'jest' },
      );
    });
  });

  describe('register', () => {
    it("transmet au service les rôles et l'ecoleId de l'appelant (jamais ceux du body seul)", async () => {
      mockAuthService.register.mockResolvedValueOnce({
        userId: 'u1',
        email: 'x@test.com',
        roles: ['ENSEIGNANT'],
      });
      const req = { user: { roles: ['ADMIN'], ecoleId: 'ecole-123' } };
      const dto = {
        email: 'x@test.com',
        password: 'pass',
        roles: ['ENSEIGNANT'],
        ecoleId: 'ecole-AUTRE-ENVOYEE-PAR-LE-CLIENT',
      };

      await controller.register(dto as never, req as never);

      expect(mockAuthService.register).toHaveBeenCalledWith(dto, {
        roles: ['ADMIN'],
        ecoleId: 'ecole-123',
      });
    });

    it('passe ecoleId=null si le compte appelant (rôle transversal) n’en a pas', async () => {
      mockAuthService.register.mockResolvedValueOnce({});
      const req = { user: { roles: ['SUPER_ADMIN'] } };

      await controller.register({} as never, req as never);

      expect(mockAuthService.register).toHaveBeenCalledWith(
        {},
        { roles: ['SUPER_ADMIN'], ecoleId: null },
      );
    });
  });

  describe('revokeAll', () => {
    it('est réservé au rôle SUPER_ADMIN dans les métadonnées de route', () => {
      expect(
        Reflect.getMetadata(ROLES_KEY, AuthController.prototype.revokeAll),
      ).toEqual([Role.SUPER_ADMIN]);
    });

    it("transmet userId cible + rôles SUPER_ADMIN de l'appelant, puis journalise", async () => {
      mockAuthService.revokeAllForUser.mockResolvedValueOnce(undefined);
      const req = {
        user: {
          roles: ['SUPER_ADMIN'],
          ecoleId: null,
          email: 'a@a.com',
          sub: 's1',
        },
        headers: {},
      };

      await controller.revokeAll('user-42', req as never);

      expect(mockAuthService.revokeAllForUser).toHaveBeenCalledWith('user-42', {
        roles: ['SUPER_ADMIN'],
        ecoleId: null,
      });
      expect(mockAuditService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'USER.REVOKE_TOKENS',
          targetId: 'user-42',
        }),
      );
    });
  });

  describe('refresh', () => {
    it('appelle authService.refresh et retourne les nouveaux tokens', async () => {
      const tokens = {
        access_token: 'new',
        refresh_token: 'new-ref',
        expires_in: 28800,
      };
      mockAuthService.refresh.mockResolvedValueOnce(tokens);

      const result = await controller.refresh({ refresh_token: 'old' });
      expect(result).toEqual(tokens);
    });
  });

  describe('logout', () => {
    it('appelle authService.logout', async () => {
      mockAuthService.logout.mockResolvedValueOnce(undefined);
      await controller.logout({ refresh_token: 'ref' }, {
        user: {
          tokenJti: 'access-jti',
          tokenExp: 123456,
          userId: 'u1',
          email: 'test@test.com',
          ecoleId: 'ecole-1',
          roles: ['ENSEIGNANT'],
        },
        ip: '10.0.0.9',
        headers: { 'user-agent': 'jest' },
      } as never);
      expect(mockAuthService.logout).toHaveBeenCalledWith(
        'ref',
        { jti: 'access-jti', exp: 123456 },
        {
          userId: 'u1',
          email: 'test@test.com',
          ecoleId: 'ecole-1',
          roles: ['ENSEIGNANT'],
        },
        { ip: '10.0.0.9', userAgent: 'jest' },
      );
    });
  });

  describe('verifyMfa', () => {
    it("vérifie le code MFA avec l'utilisateur authentifié", async () => {
      const tokens = {
        access_token: 'access-mfa',
        refresh_token: 'refresh-mfa',
        expires_in: 900,
      };
      mockAuthService.verifyMfaForUser.mockReturnValueOnce(tokens);
      const req = { user: { userId: 'uid' } };
      const result = await controller.verifyMfa(
        { totp_code: '123456', refresh_token: 'refresh-old' },
        req as never,
      );
      expect(result).toEqual(tokens);
      expect(mockAuthService.verifyMfaForUser).toHaveBeenCalledWith('uid', {
        totp_code: '123456',
        refresh_token: 'refresh-old',
      });
    });
  });

  describe('impersonate', () => {
    it('émet les tokens et journalise SCHOOL.IMPERSONATE', async () => {
      const result = {
        access_token: 'acc',
        refresh_token: 'ref',
        expires_in: 3600,
        impersonationSessionId: 'imp-session-1',
        ecole: { id: 'ecole-123', nom: 'École A' },
        adminUser: {
          id: 'u1',
          email: 'admin@ecole-a.ci',
          nom: 'Diallo',
          prenom: 'Awa',
          roles: ['DIRECTEUR'],
        },
      };
      mockAuthService.impersonateEcoleAdmin.mockResolvedValueOnce(result);
      const req = {
        user: {
          email: 'super@doniso.ci',
          sub: 'super-1',
          roles: ['SUPER_ADMIN'],
        },
        headers: {},
      };

      const response = await controller.impersonate(
        'ecole-123',
        { motif: 'Ticket #42 — assistance saisie présences' },
        req as never,
      );

      expect(response).toEqual(result);
      expect(mockAuthService.impersonateEcoleAdmin).toHaveBeenCalledWith(
        'ecole-123',
        {
          userId: 'super-1',
          readOnly: true,
          email: 'super@doniso.ci',
          roles: ['SUPER_ADMIN'],
        },
      );
      expect(mockAuditService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'SCHOOL.IMPERSONATE',
          targetId: 'ecole-123',
          targetLabel: 'École A',
          metadata: expect.objectContaining({
            adminEmail: 'admin@ecole-a.ci',
            adminUserId: 'u1',
            impersonationSessionId: 'imp-session-1',
            motif: 'Ticket #42 — assistance saisie présences',
          }),
        }),
      );
    });
  });
});
