import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AdminAuditService } from '../admin/admin-audit.service';

const mockAuthService = {
  login: jest.fn(),
  refresh: jest.fn(),
  logout: jest.fn(),
  verifyTotp: jest.fn(),
  impersonateEcoleAdmin: jest.fn(),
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

      const result = await controller.login({
        email: 'test@test.com',
        password: 'pass',
      });
      expect(result).toEqual(tokens);
      expect(mockAuthService.login).toHaveBeenCalledWith({
        email: 'test@test.com',
        password: 'pass',
      });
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
      await controller.logout({ refresh_token: 'ref' });
      expect(mockAuthService.logout).toHaveBeenCalledWith('ref');
    });
  });

  describe('verifyMfa', () => {
    it('appelle authService.verifyTotp avec le secret du user', () => {
      mockAuthService.verifyTotp.mockReturnValueOnce(true);
      const req = { user: { mfaSecret: 'SECRET' } };
      const result = controller.verifyMfa(
        { totp_code: '123456', user_id: 'uid' },
        req,
      );
      expect(result).toBe(true);
      expect(mockAuthService.verifyTotp).toHaveBeenCalledWith(
        { totp_code: '123456', user_id: 'uid' },
        'SECRET',
      );
    });

    it('utilise une chaîne vide si mfaSecret absent', () => {
      mockAuthService.verifyTotp.mockReturnValueOnce(true);
      const req = { user: {} };
      controller.verifyMfa({ totp_code: '123456', user_id: 'uid' }, req);
      expect(mockAuthService.verifyTotp).toHaveBeenCalledWith(
        { totp_code: '123456', user_id: 'uid' },
        '',
      );
    });
  });

  describe('impersonate', () => {
    it('émet les tokens et journalise SCHOOL.IMPERSONATE', async () => {
      const result = {
        access_token: 'acc',
        refresh_token: 'ref',
        expires_in: 7200,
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

      const response = await controller.impersonate('ecole-123', req as never);

      expect(response).toEqual(result);
      expect(mockAuthService.impersonateEcoleAdmin).toHaveBeenCalledWith(
        'ecole-123',
      );
      expect(mockAuditService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'SCHOOL.IMPERSONATE',
          targetId: 'ecole-123',
          targetLabel: 'École A',
        }),
      );
    });
  });
});
