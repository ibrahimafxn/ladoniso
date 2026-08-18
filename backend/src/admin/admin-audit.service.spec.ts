import { AdminAuditService } from './admin-audit.service';
import { GENESIS_HASH } from '../logs/journal-acces.schema';

function makeModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    create: jest.fn().mockResolvedValue(undefined),
    findOne: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    countDocuments: jest.fn().mockResolvedValue(0),
    ...overrides,
  };
}

describe('AdminAuditService', () => {
  describe('log', () => {
    it('chaîne le hash à partir du GENESIS_HASH pour la première entrée', async () => {
      const model = makeModel();
      const service = new AdminAuditService(model as never);
      await service.log({
        actorEmail: 'admin@doniso.ci',
        actorId: 'a1',
        action: 'SCHOOL.CREATE',
      });
      expect(model.create).toHaveBeenCalledWith(
        expect.objectContaining({
          prevHash: GENESIS_HASH,
          currentHash: expect.any(String),
          actorRoles: [],
          targetId: null,
          targetLabel: null,
          metadata: {},
        }),
      );
    });

    it('chaîne au hash précédent quand une entrée existe déjà', async () => {
      const model = makeModel({
        findOne: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({ currentHash: 'prev-hash-abc' }),
        }),
      });
      const service = new AdminAuditService(model as never);
      await service.log({
        actorEmail: 'admin@doniso.ci',
        actorId: 'a1',
        action: 'SCHOOL.UPDATE',
      });
      expect(model.create).toHaveBeenCalledWith(
        expect.objectContaining({ prevHash: 'prev-hash-abc' }),
      );
    });

    it('utilise GENESIS_HASH si findOne est indisponible sur le modèle', async () => {
      const model = { create: jest.fn().mockResolvedValue(undefined) };
      const service = new AdminAuditService(model as never);
      await service.log({
        actorEmail: 'admin@doniso.ci',
        actorId: 'a1',
        action: 'SCHOOL.CREATE',
      });
      expect(model.create).toHaveBeenCalledWith(
        expect.objectContaining({ prevHash: GENESIS_HASH }),
      );
    });

    it("n'échoue jamais même si l'écriture en base échoue", async () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
      const model = makeModel({
        create: jest.fn().mockRejectedValue(new Error('mongo down')),
      });
      const service = new AdminAuditService(model as never);
      await expect(
        service.log({
          actorEmail: 'admin@doniso.ci',
          actorId: 'a1',
          action: 'SCHOOL.CREATE',
        }),
      ).resolves.toBeUndefined();
      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    it('applique les valeurs par défaut pour targetId/targetLabel/metadata/ip/userAgent', async () => {
      const model = makeModel();
      const service = new AdminAuditService(model as never);
      await service.log({
        actorEmail: 'admin@doniso.ci',
        actorId: 'a1',
        action: 'SCHOOL.CREATE',
        targetId: 'ecole-1',
        targetLabel: 'École X',
        metadata: { foo: 'bar' },
        ip: '1.2.3.4',
        userAgent: 'jest',
        actorRoles: ['SUPER_ADMIN'],
      });
      expect(model.create).toHaveBeenCalledWith(
        expect.objectContaining({
          targetId: 'ecole-1',
          targetLabel: 'École X',
          metadata: { foo: 'bar' },
          ip: '1.2.3.4',
          userAgent: 'jest',
          actorRoles: ['SUPER_ADMIN'],
        }),
      );
    });
  });

  describe('computeHash', () => {
    it('est déterministe pour les mêmes entrées', () => {
      const timestamp = new Date('2026-01-01T00:00:00.000Z');
      const entry = {
        action: 'SCHOOL.CREATE',
        actorId: 'a1',
        actorEmail: 'admin@doniso.ci',
        targetId: 'ecole-1',
        targetLabel: 'École X',
        metadata: { foo: 'bar' },
        timestamp,
      };
      const h1 = AdminAuditService.computeHash(GENESIS_HASH, entry);
      const h2 = AdminAuditService.computeHash(GENESIS_HASH, entry);
      expect(h1).toBe(h2);
      expect(h1).toHaveLength(64); // sha256 hex
    });

    it('change si le prevHash change (chaînage)', () => {
      const timestamp = new Date('2026-01-01T00:00:00.000Z');
      const entry = {
        action: 'SCHOOL.CREATE',
        actorId: 'a1',
        actorEmail: 'admin@doniso.ci',
        targetId: null,
        targetLabel: null,
        metadata: {},
        timestamp,
      };
      const h1 = AdminAuditService.computeHash(GENESIS_HASH, entry);
      const h2 = AdminAuditService.computeHash('autre-prev-hash', entry);
      expect(h1).not.toBe(h2);
    });

    it('change si un champ métier change (intégrité)', () => {
      const timestamp = new Date('2026-01-01T00:00:00.000Z');
      const base = {
        action: 'SCHOOL.CREATE',
        actorId: 'a1',
        actorEmail: 'admin@doniso.ci',
        targetId: null,
        targetLabel: null,
        metadata: {},
        timestamp,
      };
      const h1 = AdminAuditService.computeHash(GENESIS_HASH, base);
      const h2 = AdminAuditService.computeHash(GENESIS_HASH, {
        ...base,
        action: 'SCHOOL.SUSPEND',
      });
      expect(h1).not.toBe(h2);
    });
  });

  describe('list', () => {
    it('applique les valeurs par défaut de pagination', async () => {
      const model = makeModel();
      const service = new AdminAuditService(model as never);
      const result = await service.list();
      expect(result).toEqual({ items: [], total: 0, page: 1, pageSize: 50 });
    });

    it('borne pageSize à 200 max', async () => {
      const model = makeModel();
      const service = new AdminAuditService(model as never);
      const findChain = model.find();
      await service.list({ pageSize: 5000 });
      expect(findChain.limit).toHaveBeenCalledWith(200);
    });

    it('force page à 1 minimum', async () => {
      const model = makeModel();
      const service = new AdminAuditService(model as never);
      const result = await service.list({ page: -3 });
      expect(result.page).toBe(1);
    });

    it('filtre par préfixe action (regex échappée)', async () => {
      const model = makeModel();
      const service = new AdminAuditService(model as never);
      await service.list({ action: 'SCHOOL.' });
      expect(model.find).toHaveBeenCalledWith(
        expect.objectContaining({ action: { $regex: '^SCHOOL\\.' } }),
      );
    });

    it('filtre par actorEmail en minuscules', async () => {
      const model = makeModel();
      const service = new AdminAuditService(model as never);
      await service.list({ actorEmail: 'ADMIN@Doniso.ci' });
      expect(model.find).toHaveBeenCalledWith(
        expect.objectContaining({ actorEmail: 'admin@doniso.ci' }),
      );
    });

    it('filtre par targetId', async () => {
      const model = makeModel();
      const service = new AdminAuditService(model as never);
      await service.list({ targetId: 'ecole-1' });
      expect(model.find).toHaveBeenCalledWith(
        expect.objectContaining({ targetId: 'ecole-1' }),
      );
    });
  });
});
