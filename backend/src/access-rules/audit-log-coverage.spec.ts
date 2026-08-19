import 'reflect-metadata';
import { of, firstValueFrom } from 'rxjs';
import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { AppModule } from '../app.module';
import { AuditInterceptor } from '../logs/audit.interceptor';
import { collectControllers, enumerateRoutes, routeKey } from './route-graph';

/**
 * COMPLÉTUDE DE L'AUDIT LOG — « toute mutation authentifiée est journalisée ».
 *
 * `AuditInterceptor.resolveAction()` retourne silencieusement `null` pour
 * toute route qu'aucune règle regex ne reconnaît (cf. `audit.interceptor.ts`) :
 * l'action n'est alors jamais journalisée, sans avertissement. Contrairement
 * au cloisonnement tenant (voir `tenant-route-coverage.spec.ts`), rien ne
 * faisait échouer un test quand une nouvelle route mutante était ajoutée sans
 * règle d'audit correspondante — relevé par l'audit de sécurité interne
 * (AUDIT-INTERNE-2026-001, point 5).
 *
 * Ce test découvre TOUTES les routes authentifiées et mutantes (POST/PATCH/
 * PUT/DELETE derrière JwtAuthGuard) à partir du graphe de modules réel, puis
 * exige que CHACUNE soit soit journalisée par `AuditInterceptor`, soit
 * explicitement listée dans `NOT_AUDITED` avec une justification. Une route
 * non couverte et non listée fait ÉCHOUER le test.
 */

function makeContext(req: Record<string, unknown>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

function makeHandler(): CallHandler {
  return { handle: () => of({ ok: true }) } as CallHandler;
}

/**
 * Routes mutantes authentifiées volontairement hors du périmètre de
 * `AuditInterceptor` — chacune est déjà tracée par un autre mécanisme :
 *  - Auth (login/refresh/logout/MFA) : hors de portée de l'interceptor, qui
 *    lit `req.user` — absent sur `/auth/login` (route publique). Ces
 *    évènements sont journalisés depuis `AuthService` lui-même
 *    (ActionLog.LOGIN / LOGIN_FAILED / LOGOUT), qui dispose du compte et de
 *    son `ecoleId`. Le reste (refresh, MFA setup) ne modifie pas de donnée
 *    métier.
 *  - Routes réservées SUPER_ADMIN (plateforme, hors tenant) : tracées par
 *    `AdminAuditService` (chaîne de hachage dédiée), pas par ce mécanisme
 *    par-`ecoleId`.
 */
const NOT_AUDITED = new Set<string>([]);

describe('Complétude de la journalisation (SEC — audit log)', () => {
  const controllers = collectControllers(AppModule as never);
  const allRoutes = enumerateRoutes(controllers);

  const mutatingAuthRoutes = allRoutes.filter(
    (r) =>
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.method) &&
      r.guards.includes('JwtAuthGuard'),
  );

  it('découvre un nombre substantiel de routes mutantes authentifiées', () => {
    expect(mutatingAuthRoutes.length).toBeGreaterThan(80);
  });

  it("chaque route mutante authentifiée est reconnue par l'audit log OU explicitement exemptée", async () => {
    const logsService = { logAudit: jest.fn().mockResolvedValue(undefined) };
    const interceptor = new AuditInterceptor(logsService as never);

    // Normalise vers une clé unique par route (v1/v2 confondus).
    const uniques = new Map(mutatingAuthRoutes.map((r) => [routeKey(r), r]));

    const nonCouvertes: string[] = [];
    for (const [uniqueKey, route] of uniques) {
      if (NOT_AUDITED.has(uniqueKey)) continue;

      logsService.logAudit.mockClear();
      const url = '/' + route.fullPath.replace(/:[^/]+/g, 'x');
      const ctx = makeContext({
        method: route.method,
        url,
        user: { userId: 'u1', email: 'test@doniso.ci', ecoleId: 'ecole-x' },
        ip: '1.2.3.4',
        headers: { 'user-agent': 'jest' },
      });
      await firstValueFrom(interceptor.intercept(ctx, makeHandler()));

      if (logsService.logAudit.mock.calls.length === 0) {
        nonCouvertes.push(uniqueKey);
      }
    }

    expect(nonCouvertes).toEqual([]);
  });

  it('chaque exemption de NOT_AUDITED correspond à une route qui existe réellement', () => {
    const existing = new Set(mutatingAuthRoutes.map(routeKey));
    for (const exempted of NOT_AUDITED) {
      expect(existing.has(exempted)).toBe(true);
    }
  });
});
