import { ForbiddenException } from '@nestjs/common';
import { BreachNotificationService } from './breach-notification.service';
import { Role } from '../common/enums/roles.enum';

function makeIncidentDoc(overrides: Record<string, unknown> = {}) {
  const doc: Record<string, unknown> = {
    _id: { toString: () => 'incident-1' },
    ecoleId: 'ecole-A',
    description: 'Fuite de données',
    gravite: 'ELEVEE',
    statut: 'OUVERTE',
    artciNotifieeLe: null,
    personnesNotifieesLe: null,
    alerteRetardEnvoyee: false,
    echeanceArtci: new Date(Date.now() + 1000),
    save: jest.fn().mockResolvedValue(undefined),
    toObject: jest.fn().mockReturnThis(),
    ...overrides,
  };
  return doc;
}

function makeModel(
  created: Record<string, unknown>,
  found?: Record<string, unknown> | null,
) {
  return {
    create: jest.fn().mockResolvedValue(created),
    findById: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(found) }),
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
  };
}

function makeConfig(values: Record<string, unknown> = {}) {
  return { get: (key: string, fallback?: unknown) => values[key] ?? fallback };
}

const CALLER = {
  userId: 'u1',
  email: 'directeur@ecole-a.ci',
  roles: [Role.DIRECTEUR],
  ecoleId: 'ecole-A',
};

describe('BreachNotificationService', () => {
  it("déclare un incident, calcule l'échéance à 72h et alerte le DPO", async () => {
    const incident = makeIncidentDoc();
    const model = makeModel(incident);
    const adminAudit = { log: jest.fn().mockResolvedValue(undefined) };
    const mail = { sendBreachAlert: jest.fn().mockResolvedValue(undefined) };
    const service = new BreachNotificationService(
      model as never,
      adminAudit as never,
      mail as never,
      makeConfig({ DPO_EMAIL: 'dpo@doniso.ci' }) as never,
    );

    await service.declarer(
      { description: 'Fuite de données', gravite: 'ELEVEE' },
      CALLER,
    );

    expect(model.create).toHaveBeenCalledWith(
      expect.objectContaining({ ecoleId: 'ecole-A', gravite: 'ELEVEE' }),
    );
    expect(adminAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'SECURITY.BREACH_DECLARED' }),
    );
    expect(mail.sendBreachAlert).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'dpo@doniso.ci', kind: 'DECLARATION' }),
    );
  });

  it("refuse à un DIRECTEUR d'agir sur un incident d'une autre école", async () => {
    const incident = makeIncidentDoc({ ecoleId: 'ecole-B' });
    const model = makeModel(incident, incident);
    const service = new BreachNotificationService(
      model as never,
      { log: jest.fn() } as never,
      { sendBreachAlert: jest.fn() } as never,
      makeConfig() as never,
    );

    await expect(service.notifierArtci('incident-1', CALLER)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('un SUPER_ADMIN peut agir sur un incident de toute école', async () => {
    const incident = makeIncidentDoc({ ecoleId: 'ecole-B' });
    const model = makeModel(incident, incident);
    const adminAudit = { log: jest.fn().mockResolvedValue(undefined) };
    const service = new BreachNotificationService(
      model as never,
      adminAudit as never,
      { sendBreachAlert: jest.fn() } as never,
      makeConfig() as never,
    );

    await service.notifierArtci('incident-1', {
      userId: 'u2',
      email: 'super@doniso.ci',
      roles: [Role.SUPER_ADMIN],
      ecoleId: null,
    });

    expect(incident.statut).toBe('ARTCI_NOTIFIEE');
    expect(adminAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'SECURITY.BREACH_ARTCI_NOTIFIED' }),
    );
  });

  it('escalade et alerte quand une échéance ARTCI est dépassée sans notification', async () => {
    const overdue = makeIncidentDoc({
      echeanceArtci: new Date(Date.now() - 1000),
    });
    const model = {
      find: jest
        .fn()
        .mockReturnValue({ exec: jest.fn().mockResolvedValue([overdue]) }),
    };
    const adminAudit = { log: jest.fn().mockResolvedValue(undefined) };
    const mail = { sendBreachAlert: jest.fn().mockResolvedValue(undefined) };
    const service = new BreachNotificationService(
      model as never,
      adminAudit as never,
      mail as never,
      makeConfig() as never,
    );

    await service.checkOverdueDeadlines();

    expect(mail.sendBreachAlert).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'ECHEANCE_DEPASSEE' }),
    );
    expect(overdue.alerteRetardEnvoyee).toBe(true);
    expect(adminAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'SECURITY.BREACH_DEADLINE_EXCEEDED' }),
    );
  });
});
