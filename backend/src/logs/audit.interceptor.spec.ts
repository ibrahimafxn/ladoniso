import { markDomainLog } from './audit-request';
import { domainAction } from './audit-actions';
import { CallHandler, ExecutionContext } from '@nestjs/common';
import { of, firstValueFrom } from 'rxjs';
import { AuditInterceptor } from './audit.interceptor';
import { ActionLog } from './journal-acces.schema';

function makeContext(req: Record<string, unknown>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

function makeHandler(response: unknown = { ok: true }): CallHandler {
  return { handle: () => of(response) } as CallHandler;
}

function makeLogsService(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    logAudit: jest.fn().mockResolvedValue(undefined),
    logConsultation: jest.fn(),
    ...overrides,
  };
}

function makeAdminAudit() {
  return { log: jest.fn().mockResolvedValue(undefined) };
}

const ECOLE_ID = 'ecole-1';
const OBJECT_ID = '507f1f77bcf86cd799439011';

describe('AuditInterceptor', () => {
  it('journalise une lecture GET comme consultation, pas comme mutation', async () => {
    const logsService = makeLogsService();
    const interceptor = new AuditInterceptor(
      logsService as never,
      makeAdminAudit() as never,
    );
    const ctx = makeContext({
      method: 'GET',
      url: '/api/v1/eleves?page=1',
      user: { userId: 'u1', ecoleId: ECOLE_ID },
      headers: {},
    });
    await firstValueFrom(interceptor.intercept(ctx, makeHandler()));
    expect(logsService.logAudit).not.toHaveBeenCalled();
    expect(logsService.logConsultation).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u1',
        ecoleId: ECOLE_ID,
        module: 'eleves',
        method: 'GET',
        success: true,
      }),
    );
  });

  it('ignore les GET de polling (bruit de sonde)', async () => {
    const logsService = makeLogsService();
    const interceptor = new AuditInterceptor(
      logsService as never,
      makeAdminAudit() as never,
    );
    for (const url of [
      '/api/v1/notifications/non-lues',
      '/api/health',
      '/metrics/status',
    ]) {
      const ctx = makeContext({
        method: 'GET',
        url,
        user: { userId: 'u1', ecoleId: ECOLE_ID },
        headers: {},
      });
      await firstValueFrom(interceptor.intercept(ctx, makeHandler()));
    }
    expect(logsService.logConsultation).not.toHaveBeenCalled();
  });

  it("n'écrit rien si aucun utilisateur authentifié", async () => {
    const logsService = makeLogsService();
    const interceptor = new AuditInterceptor(
      logsService as never,
      makeAdminAudit() as never,
    );
    const ctx = makeContext({
      method: 'POST',
      url: '/eleves',
      user: undefined,
    });
    await firstValueFrom(interceptor.intercept(ctx, makeHandler()));
    expect(logsService.logAudit).not.toHaveBeenCalled();
  });

  it('journalise une mutation générique si aucune règle spécifique ne correspond', async () => {
    const logsService = makeLogsService();
    const interceptor = new AuditInterceptor(
      logsService as never,
      makeAdminAudit() as never,
    );
    const ctx = makeContext({
      method: 'POST',
      url: '/api/v1/route-inconnue',
      user: { userId: 'u1', ecoleId: ECOLE_ID },
      headers: {},
    });
    await firstValueFrom(interceptor.intercept(ctx, makeHandler()));
    expect(logsService.logAudit).toHaveBeenCalledWith(
      ActionLog.MUTATION,
      '/api/v1/route-inconnue',
      expect.objectContaining({ ecoleId: ECOLE_ID, userId: 'u1' }),
    );
  });

  it("bascule sur l'audit plateforme si l'utilisateur n'a pas d'ecoleId", async () => {
    const logsService = makeLogsService();
    const adminAudit = makeAdminAudit();
    const interceptor = new AuditInterceptor(
      logsService as never,
      adminAudit as never,
    );
    const ctx = makeContext({
      method: 'POST',
      url: '/api/v1/eleves',
      user: { userId: 'u1', email: 'sa@doniso.ci', roles: ['SUPER_ADMIN'] },
      headers: {},
    });
    await firstValueFrom(interceptor.intercept(ctx, makeHandler()));
    expect(logsService.logAudit).not.toHaveBeenCalled();
    expect(adminAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'u1',
        action: `JOURNAL.${ActionLog.CREATE_ELEVE}`,
      }),
    );
  });

  it('journalise une création (POST /eleves)', async () => {
    const logsService = makeLogsService();
    const interceptor = new AuditInterceptor(
      logsService as never,
      makeAdminAudit() as never,
    );
    const ctx = makeContext({
      method: 'POST',
      url: '/api/v1/eleves',
      user: { userId: 'u1', email: 'a@a.ml', ecoleId: ECOLE_ID },
      ip: '1.2.3.4',
      headers: { 'user-agent': 'jest' },
    });
    await firstValueFrom(interceptor.intercept(ctx, makeHandler()));
    expect(logsService.logAudit).toHaveBeenCalledWith(
      ActionLog.CREATE_ELEVE,
      '/api/v1/eleves',
      expect.objectContaining({
        userId: 'u1',
        userEmail: 'a@a.ml',
        ecoleId: ECOLE_ID,
        ipAddress: '1.2.3.4',
        userAgent: 'jest',
        impersonated: false,
      }),
    );
  });

  it('journalise une modification avec resourceId (PATCH /eleves/:id)', async () => {
    const logsService = makeLogsService();
    const interceptor = new AuditInterceptor(
      logsService as never,
      makeAdminAudit() as never,
    );
    const ctx = makeContext({
      method: 'PATCH',
      url: `/api/v1/eleves/${OBJECT_ID}`,
      user: { userId: 'u1', ecoleId: ECOLE_ID },
      headers: {},
    });
    await firstValueFrom(interceptor.intercept(ctx, makeHandler()));
    expect(logsService.logAudit).toHaveBeenCalledWith(
      ActionLog.UPDATE_ELEVE,
      `/api/v1/eleves/${OBJECT_ID}`,
      expect.objectContaining({ resourceId: OBJECT_ID }),
    );
  });

  it('journalise une suppression (DELETE /eleves/:id)', async () => {
    const logsService = makeLogsService();
    const interceptor = new AuditInterceptor(
      logsService as never,
      makeAdminAudit() as never,
    );
    const ctx = makeContext({
      method: 'DELETE',
      url: `/api/v1/eleves/${OBJECT_ID}`,
      user: { userId: 'u1', ecoleId: ECOLE_ID },
      headers: {},
    });
    await firstValueFrom(interceptor.intercept(ctx, makeHandler()));
    expect(logsService.logAudit).toHaveBeenCalledWith(
      ActionLog.DELETE_ELEVE,
      expect.any(String),
      expect.anything(),
    );
  });

  it('ne définit pas resourceId si le dernier segment n’est pas un ObjectId', async () => {
    const logsService = makeLogsService();
    const interceptor = new AuditInterceptor(
      logsService as never,
      makeAdminAudit() as never,
    );
    const ctx = makeContext({
      method: 'POST',
      url: '/api/v1/presences/bulk',
      user: { userId: 'u1', ecoleId: ECOLE_ID },
      headers: {},
    });
    await firstValueFrom(interceptor.intercept(ctx, makeHandler()));
    expect(logsService.logAudit).toHaveBeenCalledWith(
      ActionLog.CREATE_PRESENCE,
      expect.any(String),
      expect.objectContaining({ resourceId: undefined }),
    );
  });

  it('accepte ecole_id (snake_case) en plus de ecoleId', async () => {
    const logsService = makeLogsService();
    const interceptor = new AuditInterceptor(
      logsService as never,
      makeAdminAudit() as never,
    );
    const ctx = makeContext({
      method: 'POST',
      url: '/api/v1/eleves',
      user: { userId: 'u1', ecole_id: ECOLE_ID },
      headers: {},
    });
    await firstValueFrom(interceptor.intercept(ctx, makeHandler()));
    expect(logsService.logAudit).toHaveBeenCalledWith(
      ActionLog.CREATE_ELEVE,
      expect.any(String),
      expect.objectContaining({ ecoleId: ECOLE_ID }),
    );
  });

  it("transmet les métadonnées d'impersonation", async () => {
    const logsService = makeLogsService();
    const interceptor = new AuditInterceptor(
      logsService as never,
      makeAdminAudit() as never,
    );
    const ctx = makeContext({
      method: 'POST',
      url: '/api/v1/eleves',
      user: {
        userId: 'u1',
        ecoleId: ECOLE_ID,
        impersonated: true,
        impersonationSessionId: 'sess-1',
        impersonatedByUserId: 'admin-1',
        impersonatedByEmail: 'admin@doniso.ci',
        impersonatedByRoles: ['SUPER_ADMIN'],
      },
      headers: {},
    });
    await firstValueFrom(interceptor.intercept(ctx, makeHandler()));
    expect(logsService.logAudit).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      expect.objectContaining({
        impersonated: true,
        impersonationSessionId: 'sess-1',
        impersonatedByUserId: 'admin-1',
        impersonatedByEmail: 'admin@doniso.ci',
        impersonatedByRoles: ['SUPER_ADMIN'],
      }),
    );
  });

  it("n'interrompt pas la réponse si logAudit échoue", async () => {
    const logsService = makeLogsService({
      logAudit: jest.fn().mockRejectedValue(new Error('mongo down')),
    });
    const interceptor = new AuditInterceptor(
      logsService as never,
      makeAdminAudit() as never,
    );
    const ctx = makeContext({
      method: 'POST',
      url: '/api/v1/eleves',
      user: { userId: 'u1', ecoleId: ECOLE_ID },
      headers: {},
    });
    const result = await firstValueFrom(
      interceptor.intercept(ctx, makeHandler({ ok: true })),
    );
    expect(result).toEqual({ ok: true });
  });

  it('utilise user.sub comme repli si userId absent', async () => {
    const logsService = makeLogsService();
    const interceptor = new AuditInterceptor(
      logsService as never,
      makeAdminAudit() as never,
    );
    const ctx = makeContext({
      method: 'POST',
      url: '/api/v1/eleves',
      user: { sub: 'sub-1', ecoleId: ECOLE_ID },
      headers: {},
    });
    await firstValueFrom(interceptor.intercept(ctx, makeHandler()));
    expect(logsService.logAudit).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      expect.objectContaining({ userId: 'sub-1' }),
    );
  });
});

describe('Catalogue partagé des actions', () => {
  it.each([
    ['POST', 'v1/auth/register', 'CREATE_UTILISATEUR'],
    ['PATCH', 'v1/users/42', 'UPDATE_UTILISATEUR'],
    ['PATCH', 'v1/users/42/reset-password', 'UPDATE_UTILISATEUR'],
    ['POST', 'v1/users/42/photo', 'UPDATE_UTILISATEUR'],
    ['PUT', 'v1/sections/42', 'UPDATE_SECTION'],
    ['PUT', 'v1/eleves/42', 'UPDATE_ELEVE'],
    ['DELETE', 'v2/classes/42', 'DELETE_SECTION'],
    ['POST', 'v2/infrastructures', 'CREATE_INFRASTRUCTURE'],
    ['PUT', 'v1/referentiel/42', 'UPDATE_COMPETENCE'],
    ['DELETE', 'v1/galerie/42', 'DELETE_GALERIE'],
    ['PATCH', 'v1/emploi-du-temps/42', 'UPDATE_EMPLOI_DU_TEMPS'],
    ['PUT', 'v1/agenda/42', 'UPDATE_AGENDA'],
    ['PATCH', 'v1/portfolio/42/validation', 'UPDATE_PORTFOLIO'],
    ['PATCH', 'v1/cantine/repas/42', 'SAISIE_REPAS_CANTINE'],
    ['GET', 'v2/carnet-numerique/eleve/42/dossier/pdf', 'EXPORT'],
    ['POST', 'v1/autre', 'MUTATION'],
  ])('%s %s → %s', async (method, path, action) => {
    const logs = makeLogsService();
    const ctx = makeContext({
      method,
      url: '/api/' + path + '?q=confidentiel',
      user: { userId: 'u1', ecoleId: ECOLE_ID },
    });
    await firstValueFrom(
      new AuditInterceptor(logs as never).intercept(ctx, makeHandler()),
    );
    expect(logs.logAudit).toHaveBeenCalledWith(
      action,
      '/api/' + path,
      expect.objectContaining({ ecoleId: ECOLE_ID, method }),
    );
  });

  it.each(['auth/logout', 'consentements', 'carnet-numerique/observations'])(
    'évite une double écriture pour %s',
    async (path) => {
      const logs = makeLogsService();
      const ctx = makeContext({
        method: 'POST',
        url: '/api/v1/' + path,
        user: { userId: 'u1', ecoleId: ECOLE_ID },
      });
      await firstValueFrom(
        new AuditInterceptor(logs as never).intercept(ctx, {
          handle: () => {
            markDomainLog(domainAction('POST', '/api/v1/' + path)!, {
              userId: 'u1',
              ecoleId: ECOLE_ID,
            });
            return of({ ok: true });
          },
        }),
      );
      expect(logs.logAudit).not.toHaveBeenCalled();
    },
  );

  it('distingue la mise à jour d’un acquis de sa première saisie', async () => {
    const logs = makeLogsService();
    const ctx = makeContext({
      method: 'POST',
      url: '/api/v1/acquis',
      user: { userId: 'u1', ecoleId: ECOLE_ID },
    });
    const handler = makeHandler({
      createdAt: new Date(1),
      updatedAt: new Date(2),
    });
    await firstValueFrom(
      new AuditInterceptor(logs as never).intercept(ctx, handler),
    );
    expect(logs.logAudit.mock.calls[0][0]).toBe(ActionLog.UPDATE_ACQUIS);
  });
  it('ne compte pas une consultation en plus de l’export école déjà tracé', async () => {
    const logs = makeLogsService();
    const actor = { userId: 'u1', ecoleId: ECOLE_ID };
    const ctx = makeContext({ method: 'GET', url: '/api/v1/logs/' + ECOLE_ID + '/export?success=false', user: actor });
    await firstValueFrom(new AuditInterceptor(logs as never).intercept(ctx, {
      handle: () => {
        markDomainLog(ActionLog.EXPORT, actor);
        return of('csv');
      },
    }));
    expect(logs.logConsultation).not.toHaveBeenCalled();
    expect(logs.logAudit).not.toHaveBeenCalled();
  });
});
