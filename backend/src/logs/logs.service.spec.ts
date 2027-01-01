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

const ECOLE_ID = new Types.ObjectId().toString();
const USER_ID = 'user-abc';

function makeModel() {
  const docs: unknown[] = [];
  return {
    create: jest.fn().mockImplementation((doc: unknown) => {
      docs.push(doc);
      return Promise.resolve(doc);
    }),
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    findOne: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    countDocuments: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(0) }),
    _docs: docs,
  };
}

function makeJournalModel(entries: unknown[] = []) {
  return {
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(entries),
    }),
    countDocuments: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(entries.length) }),
    findOne: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(entries[0] ?? null),
    }),
  } as any;
}

describe('LogsService', () => {
  describe('log', () => {
    it('crée un document JournalAcces', async () => {
      const model = makeModel();
      const service = new LogsService(
        model as never,
        {} as never,
        rollupsStub() as never,
      );
      await service.log(ActionLog.ACCESS_SANTE, 'eleve:123', {
        userId: USER_ID,
        ecoleId: ECOLE_ID,
        ipAddress: '127.0.0.1',
        userAgent: 'jest-test',
      });
      expect(model.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: USER_ID,
          action: ActionLog.ACCESS_SANTE,
          ressource: 'eleve:123',
          ipAddress: '127.0.0.1',
          userAgent: 'jest-test',
        }),
      );
    });

    it('stocke null pour ipAddress et userAgent absents', async () => {
      const model = makeModel();
      const service = new LogsService(
        model as never,
        {} as never,
        rollupsStub() as never,
      );
      await service.log(ActionLog.UPDATE_SANTE, 'eleve:456', {
        userId: USER_ID,
        ecoleId: ECOLE_ID,
      });
      expect(model.create).toHaveBeenCalledWith(
        expect.objectContaining({
          ipAddress: null,
          userAgent: null,
        }),
      );
    });

    it('ne fait rien si l’ecoleId est invalide', async () => {
      const model = makeModel();
      const service = new LogsService(
        model as never,
        {} as never,
        rollupsStub() as never,
      );
      await expect(
        service.log(ActionLog.LOGIN, 'user:1', {
          userId: USER_ID,
          ecoleId: 'invalid-id',
        }),
      ).resolves.toBeUndefined();
      expect(model.create).not.toHaveBeenCalled();
    });
  });

  describe('logAudit', () => {
    it('ajoute resourceId et details dans l’entrée', async () => {
      const model = makeModel();
      const service = new LogsService(
        model as never,
        {} as never,
        rollupsStub() as never,
      );
      await service.logAudit(ActionLog.LOGIN, 'user:1', {
        userId: USER_ID,
        ecoleId: ECOLE_ID,
        resourceId: 'res-1',
        details: 'Connexion réussie',
      });
      expect(model.create).toHaveBeenCalledWith(
        expect.objectContaining({
          resourceId: 'res-1',
          details: 'Connexion réussie',
        }),
      );
    });

    it("conserve le super-admin à l'origine d'une action incarnée", async () => {
      const model = makeModel();
      const service = new LogsService(
        model as never,
        {} as never,
        rollupsStub() as never,
      );
      await service.logAudit(ActionLog.UPDATE_ELEVE, 'eleve:1', {
        userId: 'admin-ecole-1',
        userEmail: 'direction@ecole.test',
        ecoleId: ECOLE_ID,
        impersonated: true,
        impersonationSessionId: 'imp-session-1',
        impersonatedByUserId: 'super-1',
        impersonatedByEmail: 'super@doniso.test',
        impersonatedByRoles: ['SUPER_ADMIN'],
      });

      expect(model.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'admin-ecole-1',
          impersonated: true,
          impersonationSessionId: 'imp-session-1',
          impersonatedByUserId: 'super-1',
          impersonatedByEmail: 'super@doniso.test',
          impersonatedByRoles: ['SUPER_ADMIN'],
        }),
      );
    });
  });

  describe('findAll', () => {
    it('filtre les résultats et retourne pagination', async () => {
      const entries = [{ action: ActionLog.LOGIN, userId: USER_ID }];
      const model = makeJournalModel(entries);
      const service = new LogsService(
        model as never,
        {} as never,
        rollupsStub() as never,
      );
      const result = await service.findAll(ECOLE_ID, {
        action: ActionLog.LOGIN,
        userId: USER_ID,
        from: new Date('2026-01-01'),
        to: new Date('2026-12-31'),
        page: 2,
        limit: 10,
      });

      expect(model.find).toHaveBeenCalled();
      expect(result).toEqual({
        items: entries,
        total: 1,
        page: 2,
        limit: 10,
        pages: 1,
      });
    });
  });

  describe('findByEcole', () => {
    it('retourne items, total, page, limit', async () => {
      const model = makeModel();
      model.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(42),
      });
      model.find.mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([{ action: ActionLog.LOGIN }]),
      });
      const service = new LogsService(
        model as never,
        {} as never,
        rollupsStub() as never,
      );
      const result = await service.findByEcole(ECOLE_ID, 1, 50);
      expect(result.total).toBe(42);
      expect(result.items).toHaveLength(1);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(50);
    });
  });

  describe('findByUser', () => {
    it('filtre par userId', async () => {
      const model = makeModel();
      model.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(5),
      });
      const service = new LogsService(
        model as never,
        {} as never,
        rollupsStub() as never,
      );
      await service.findByUser(ECOLE_ID, USER_ID, 1, 20);
      expect(model.countDocuments).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID }),
      );
    });
  });

  describe('verifyChain', () => {
    it('marque legacyEntries et ok si la chaîne est valide', async () => {
      const ecoleObjId = new Types.ObjectId(ECOLE_ID);
      const first = {
        _id: new Types.ObjectId(),
        ecoleId: ecoleObjId,
        action: ActionLog.LOGIN,
        ressource: 'user:1',
        userId: USER_ID,
        timestamp: new Date('2026-01-01T00:00:00.000Z'),
        resourceId: null,
        details: null,
        prevHash: null,
        currentHash: null,
      };
      const second = {
        _id: new Types.ObjectId(),
        ecoleId: ecoleObjId,
        action: ActionLog.UPDATE_SANTE,
        ressource: 'eleve:1',
        userId: USER_ID,
        timestamp: new Date('2026-01-02T00:00:00.000Z'),
        resourceId: null,
        details: null,
        prevHash: undefined,
        currentHash: LogsService.computeHash(GENESIS_HASH, {
          action: ActionLog.UPDATE_SANTE,
          ressource: 'eleve:1',
          userId: USER_ID,
          ecoleId: ECOLE_ID,
          timestamp: new Date('2026-01-02T00:00:00.000Z'),
          resourceId: null,
          details: null,
        }),
      };
      const model = makeJournalModel([first, second]);
      const service = new LogsService(
        model as never,
        {} as never,
        rollupsStub() as never,
      );
      const result = await service.verifyChain({ ecoleId: ECOLE_ID });
      expect(result.ok).toBe(true);
      expect(result.legacyEntries).toBe(1);
      expect(result.brokenEntries).toEqual([]);
      expect(result.totalEntries).toBe(2);
    });

    it('détecte une entrée cassée quand prevHash diverge', async () => {
      const ecoleObjId = new Types.ObjectId(ECOLE_ID);
      const bad = {
        _id: new Types.ObjectId(),
        ecoleId: ecoleObjId,
        action: ActionLog.LOGIN,
        ressource: 'user:1',
        userId: USER_ID,
        timestamp: new Date('2026-01-03T00:00:00.000Z'),
        resourceId: null,
        details: null,
        prevHash: 'badhash',
        currentHash: LogsService.computeHash('badhash', {
          action: ActionLog.LOGIN,
          ressource: 'user:1',
          userId: USER_ID,
          ecoleId: ECOLE_ID,
          timestamp: new Date('2026-01-03T00:00:00.000Z'),
          resourceId: null,
          details: null,
        }),
      };
      const model = makeJournalModel([bad]);
      const service = new LogsService(
        model as never,
        {} as never,
        rollupsStub() as never,
      );
      const result = await service.verifyChain({ ecoleId: ECOLE_ID });
      expect(result.ok).toBe(false);
      expect(result.brokenEntries[0].reason).toContain('prevHash divergent');
    });
  });

  it('refuse un export école trop volumineux sans produire un fichier tronqué', async () => {
    const model = makeJournalModel(new Array(10001).fill({}));
    const query = model.find();
    query.select = jest.fn().mockReturnThis();
    const service = new LogsService(model, {} as never, rollupsStub() as never);
    await expect(service.exportSchoolJournal(ECOLE_ID, {})).rejects.toMatchObject({status: 413});
    expect(query.limit).toHaveBeenCalledWith(10001);
  });

  describe('exportDisi', () => {
    it('merge journal et admin audit et retourne du CSV compatible', async () => {
      const journalEntry = {
        timestamp: new Date('2026-02-01T12:00:00.000Z'),
        action: ActionLog.LOGIN,
        userId: USER_ID,
        userEmail: 'parent@example.com',
        ecoleId: new Types.ObjectId(ECOLE_ID),
        ressource: 'user:1',
        resourceId: 'res-1',
        details: 'OK',
        ipAddress: '1.2.3.4',
        userAgent: 'jest',
      };
      const adminEntry = {
        createdAt: new Date('2026-02-01T12:05:00.000Z'),
        actorId: 'admin-1',
        actorEmail: 'admin@example.com',
        actorRoles: ['ADMIN'],
        action: 'ADMIN_UPDATE',
        targetLabel: 'user',
        targetId: 'user:1',
        metadata: { foo: 'bar' },
        ip: '5.6.7.8',
        userAgent: 'admin-agent',
      };
      const journalModel = makeJournalModel([journalEntry]);
      const adminAuditModel = {
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          limit: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([adminEntry]),
        }),
      } as any;
      const service = new LogsService(journalModel as never, adminAuditModel);
      const result = await service.exportDisi({
        ecoleId: ECOLE_ID,
        action: 'LOGIN',
        limit: 2,
      });
      expect(result.meta.format).toBe('DONISO-DISI-AUDIT-v2');
      expect(result.meta.total).toBe(2);
      expect(result.items[0].source).toBe('admin_audit');
      expect(result.items[1].source).toBe('journal_acces');
      const csv = service.toDisiCsv(result);
      expect(csv).toContain('ADMIN_UPDATE');
      expect(csv).toContain('user:1');
      expect(csv).toContain('foo');
    });
  });
});
