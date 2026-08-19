import { LogsService } from './logs.service';
import { ActionLog, GENESIS_HASH } from './journal-acces.schema';
import { Types } from 'mongoose';

/** Stub du service de pré-agrégation : seul `stats()` s'en sert. */
function rollupsStub() {
  return {
    rollupsPour: jest.fn().mockResolvedValue([]),
    calculerPlage: jest.fn(),
  };
}

const ECOLE_A = new Types.ObjectId();
const ECOLE_B = new Types.ObjectId();

type Entry = {
  _id: Types.ObjectId;
  ecoleId: Types.ObjectId;
  action: string;
  ressource: string;
  userId: string;
  timestamp: Date;
  resourceId?: string | null;
  details?: string | null;
  prevHash?: string | null;
  currentHash?: string | null;
};

function mockJournalModelWith(entries: Entry[]) {
  return {
    create: jest
      .fn()
      .mockImplementation((doc: unknown) => Promise.resolve(doc)),
    findOne: jest
      .fn()
      .mockImplementation((filter: { ecoleId?: Types.ObjectId }) => ({
        sort: () => ({
          lean: () => ({
            exec: () =>
              Promise.resolve(
                entries
                  .filter(
                    (e) => !filter.ecoleId || e.ecoleId.equals(filter.ecoleId),
                  )
                  .sort(
                    (a, b) => b.timestamp.getTime() - a.timestamp.getTime(),
                  )[0] ?? null,
              ),
          }),
        }),
      })),
    find: jest
      .fn()
      .mockImplementation(
        (filter: {
          ecoleId?: Types.ObjectId;
          timestamp?: { $gte?: Date; $lte?: Date };
        }) => ({
          sort: () => ({
            lean: () => ({
              exec: () =>
                Promise.resolve(
                  entries
                    .filter(
                      (e) =>
                        !filter.ecoleId || e.ecoleId.equals(filter.ecoleId),
                    )
                    .sort((a, b) => {
                      const cmp = a.ecoleId
                        .toString()
                        .localeCompare(b.ecoleId.toString());
                      return cmp !== 0
                        ? cmp
                        : a.timestamp.getTime() - b.timestamp.getTime();
                    }),
                ),
            }),
          }),
        }),
      ),
  };
}

function buildEntry(args: {
  ecoleId: Types.ObjectId;
  prevHash: string;
  action?: ActionLog;
  ressource?: string;
  userId?: string;
  timestamp?: Date;
}): Entry {
  const timestamp = args.timestamp ?? new Date();
  const ecoleId = args.ecoleId;
  const e = {
    _id: new Types.ObjectId(),
    ecoleId,
    action: args.action ?? ActionLog.ACCESS_SANTE,
    ressource: args.ressource ?? 'eleve:test',
    userId: args.userId ?? 'user-x',
    timestamp,
    resourceId: null,
    details: null,
    prevHash: args.prevHash,
    currentHash: '',
  };
  e.currentHash = LogsService.computeHash(args.prevHash, {
    action: e.action,
    ressource: e.ressource,
    userId: e.userId,
    ecoleId: ecoleId.toString(),
    timestamp: e.timestamp,
    resourceId: e.resourceId,
    details: e.details,
  });
  return e;
}

describe('LogsService.computeHash', () => {
  const base = {
    action: 'ACCESS_SANTE',
    ressource: 'eleve:1',
    userId: 'u1',
    ecoleId: ECOLE_A.toString(),
    timestamp: new Date('2026-05-30T10:00:00.000Z'),
    resourceId: null,
    details: null,
  };

  it('produit un hash SHA-256 hex 64 caractères', () => {
    const h = LogsService.computeHash(GENESIS_HASH, base);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
  });

  it('est déterministe pour le même payload + prevHash', () => {
    expect(LogsService.computeHash(GENESIS_HASH, base)).toBe(
      LogsService.computeHash(GENESIS_HASH, base),
    );
  });

  it('change si un seul champ signifiant change', () => {
    const h1 = LogsService.computeHash(GENESIS_HASH, base);
    const h2 = LogsService.computeHash(GENESIS_HASH, {
      ...base,
      action: 'UPDATE_SANTE',
    });
    const h3 = LogsService.computeHash(GENESIS_HASH, { ...base, userId: 'u2' });
    const h4 = LogsService.computeHash(GENESIS_HASH, {
      ...base,
      timestamp: new Date('2026-05-30T10:00:00.001Z'),
    });
    expect(new Set([h1, h2, h3, h4]).size).toBe(4);
  });

  it("préserve l'ancien format hors incarnation et inclut l'incarnation si présente", () => {
    const hNormal = LogsService.computeHash(GENESIS_HASH, base);
    const hNormalExplicitNulls = LogsService.computeHash(GENESIS_HASH, {
      ...base,
      impersonationSessionId: null,
      impersonatedByUserId: null,
      impersonatedByEmail: null,
    });
    const hImpersonated = LogsService.computeHash(GENESIS_HASH, {
      ...base,
      impersonationSessionId: 'imp-session-1',
      impersonatedByUserId: 'super-1',
      impersonatedByEmail: 'super@doniso.test',
    });

    expect(hNormalExplicitNulls).toBe(hNormal);
    expect(hImpersonated).not.toBe(hNormal);
  });

  it('change si le prevHash change (chaînage)', () => {
    const h1 = LogsService.computeHash(GENESIS_HASH, base);
    const h2 = LogsService.computeHash('a'.repeat(64), base);
    expect(h1).not.toBe(h2);
  });
});

describe('LogsService.verifyChain', () => {
  it('retourne ok=true sur une chaîne saine mono-tenant', async () => {
    const t0 = new Date('2026-05-30T10:00:00.000Z');
    const e1 = buildEntry({
      ecoleId: ECOLE_A,
      prevHash: GENESIS_HASH,
      timestamp: t0,
    });
    const e2 = buildEntry({
      ecoleId: ECOLE_A,
      prevHash: e1.currentHash!,
      timestamp: new Date(t0.getTime() + 1000),
    });
    const e3 = buildEntry({
      ecoleId: ECOLE_A,
      prevHash: e2.currentHash!,
      timestamp: new Date(t0.getTime() + 2000),
    });
    const model = mockJournalModelWith([e1, e2, e3]);
    const service = new LogsService(
      model as never,
      {} as never,
      rollupsStub() as never,
    );

    const result = await service.verifyChain({ ecoleId: ECOLE_A.toString() });

    expect(result.ok).toBe(true);
    expect(result.totalEntries).toBe(3);
    expect(result.brokenEntries).toEqual([]);
    expect(result.format).toBe('DONISO-AUDIT-CHAIN-v1');
  });

  it("isole les chaînes par tenant (pas d'interférence A↔B)", async () => {
    const a1 = buildEntry({ ecoleId: ECOLE_A, prevHash: GENESIS_HASH });
    const a2 = buildEntry({
      ecoleId: ECOLE_A,
      prevHash: a1.currentHash!,
      timestamp: new Date(a1.timestamp.getTime() + 1000),
    });
    const b1 = buildEntry({ ecoleId: ECOLE_B, prevHash: GENESIS_HASH });
    const b2 = buildEntry({
      ecoleId: ECOLE_B,
      prevHash: b1.currentHash!,
      timestamp: new Date(b1.timestamp.getTime() + 1000),
    });

    const model = mockJournalModelWith([a1, a2, b1, b2]);
    const service = new LogsService(
      model as never,
      {} as never,
      rollupsStub() as never,
    );

    const result = await service.verifyChain({});

    expect(result.ok).toBe(true);
    expect(result.totalEntries).toBe(4);
  });

  it('détecte une mutation a posteriori (currentHash recalculé diverge)', async () => {
    const t0 = new Date('2026-05-30T10:00:00.000Z');
    const e1 = buildEntry({
      ecoleId: ECOLE_A,
      prevHash: GENESIS_HASH,
      timestamp: t0,
    });
    const e2 = buildEntry({
      ecoleId: ECOLE_A,
      prevHash: e1.currentHash!,
      timestamp: new Date(t0.getTime() + 1000),
    });
    // L'attaquant modifie l'action après coup mais ne recalcule pas currentHash.
    const tampered: Entry = { ...e2, action: 'CREATE_SANTE' };

    const model = mockJournalModelWith([e1, tampered]);
    const service = new LogsService(
      model as never,
      {} as never,
      rollupsStub() as never,
    );

    const result = await service.verifyChain({ ecoleId: ECOLE_A.toString() });

    expect(result.ok).toBe(false);
    expect(result.brokenEntries).toHaveLength(1);
    expect(result.brokenEntries[0].id).toBe(tampered._id.toString());
    expect(result.brokenEntries[0].reason).toMatch(/currentHash recalcul/);
  });

  it('détecte un prevHash falsifié (rupture de chaîne)', async () => {
    const t0 = new Date('2026-05-30T10:00:00.000Z');
    const e1 = buildEntry({
      ecoleId: ECOLE_A,
      prevHash: GENESIS_HASH,
      timestamp: t0,
    });
    // e2 prétend chaîner depuis un hash qui n'est pas celui de e1
    const e2 = buildEntry({
      ecoleId: ECOLE_A,
      prevHash: 'b'.repeat(64),
      timestamp: new Date(t0.getTime() + 1000),
    });

    const model = mockJournalModelWith([e1, e2]);
    const service = new LogsService(
      model as never,
      {} as never,
      rollupsStub() as never,
    );

    const result = await service.verifyChain({ ecoleId: ECOLE_A.toString() });

    expect(result.ok).toBe(false);
    expect(
      result.brokenEntries.some((b) => /prevHash divergent/.test(b.reason)),
    ).toBe(true);
  });

  it('compte les entrées legacy (currentHash null) sans casser la chaîne', async () => {
    const legacy: Entry = {
      _id: new Types.ObjectId(),
      ecoleId: ECOLE_A,
      action: ActionLog.LOGIN,
      ressource: 'auth',
      userId: 'u-legacy',
      timestamp: new Date('2026-01-01T00:00:00.000Z'),
      resourceId: null,
      details: null,
      prevHash: null,
      currentHash: null,
    };
    const chained = buildEntry({
      ecoleId: ECOLE_A,
      prevHash: GENESIS_HASH,
      timestamp: new Date('2026-05-30T10:00:00.000Z'),
    });

    const model = mockJournalModelWith([legacy, chained]);
    const service = new LogsService(
      model as never,
      {} as never,
      rollupsStub() as never,
    );

    const result = await service.verifyChain({ ecoleId: ECOLE_A.toString() });

    expect(result.ok).toBe(true);
    expect(result.legacyEntries).toBe(1);
    expect(result.totalEntries).toBe(2);
  });
});

describe('LogsService.log chaînage', () => {
  it('insère une nouvelle entrée avec prevHash = GENESIS_HASH au premier log', async () => {
    const model = mockJournalModelWith([]);
    const service = new LogsService(
      model as never,
      {} as never,
      rollupsStub() as never,
    );

    await service.log(ActionLog.ACCESS_SANTE, 'eleve:42', {
      userId: 'u-1',
      ecoleId: ECOLE_A.toString(),
    });

    expect(model.create).toHaveBeenCalledWith(
      expect.objectContaining({
        prevHash: GENESIS_HASH,
        categorie: 'disi',
      }),
    );
    const created = model.create.mock.calls[0][0];
    expect(created.currentHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('chaîne au currentHash de la dernière entrée du même tenant', async () => {
    const prev = buildEntry({ ecoleId: ECOLE_A, prevHash: GENESIS_HASH });
    const model = mockJournalModelWith([prev]);
    const service = new LogsService(
      model as never,
      {} as never,
      rollupsStub() as never,
    );

    await service.log(ActionLog.LOGIN, 'auth', {
      userId: 'u-2',
      ecoleId: ECOLE_A.toString(),
    });

    expect(model.create).toHaveBeenCalledWith(
      expect.objectContaining({
        prevHash: prev.currentHash,
      }),
    );
  });

  it('catégorise standard les actions non sensibles (CREATE_ELEVE)', async () => {
    const model = mockJournalModelWith([]);
    const service = new LogsService(
      model as never,
      {} as never,
      rollupsStub() as never,
    );

    await service.log(ActionLog.CREATE_ELEVE, 'eleve:99', {
      userId: 'u-3',
      ecoleId: ECOLE_A.toString(),
    });

    expect(model.create).toHaveBeenCalledWith(
      expect.objectContaining({
        categorie: 'standard',
      }),
    );
  });
});
