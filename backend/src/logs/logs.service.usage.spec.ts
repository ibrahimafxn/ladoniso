import { LogsService } from './logs.service';
import {
  ActionLog,
  AuditCategorie,
  CONSULTATION_TTL_DAYS,
} from './journal-acces.schema';
import { Types } from 'mongoose';

/** Stub du service de pré-agrégation : seul `stats()` s'en sert. */
function rollupsStub() {
  return {
    assurerJours: jest.fn().mockResolvedValue([]),
    calculerPlage: jest.fn(),
  };
}

const ECOLE_ID = new Types.ObjectId().toString();

function makeModel(overrides: Record<string, unknown> = {}) {
  return {
    create: jest.fn().mockResolvedValue(undefined),
    insertMany: jest.fn().mockResolvedValue(undefined),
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
    countDocuments: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(0) }),
    ...overrides,
  };
}

describe('LogsService — traçabilité d’usage', () => {
  describe('logConsultation', () => {
    it('écrit par lot, hors chaîne de hachage, avec une échéance de purge', async () => {
      const model = makeModel();
      const service = new LogsService(
        model as never,
        {} as never,
        rollupsStub() as never,
      );

      service.logConsultation({
        userId: 'u1',
        userEmail: 'parent@doniso.ci',
        roles: ['PARENT'],
        ecoleId: ECOLE_ID,
        ressource: '/api/v1/bulletins',
        module: 'bulletins',
        statusCode: 200,
        durationMs: 42,
      });

      // Rien n'est écrit tant que le tampon n'est pas vidé.
      expect(model.insertMany).not.toHaveBeenCalled();

      await service.flushConsultations();

      expect(model.insertMany).toHaveBeenCalledTimes(1);
      const [batch, opts] = model.insertMany.mock.calls[0];
      expect(opts).toEqual({ ordered: false });
      expect(batch).toHaveLength(1);
      expect(batch[0]).toMatchObject({
        userId: 'u1',
        action: ActionLog.READ,
        categorie: AuditCategorie.CONSULTATION,
        module: 'bulletins',
        durationMs: 42,
        // Hors chaîne : une lecture n'altère rien, la valeur probante
        // recherchée porte sur les écritures.
        prevHash: null,
        currentHash: null,
      });
      const ttlMs = batch[0].expiresAt.getTime() - batch[0].timestamp.getTime();
      expect(Math.round(ttlMs / 86_400_000)).toBe(CONSULTATION_TTL_DAYS);
    });

    it('accepte une consultation sans ecoleId (acteur institutionnel)', async () => {
      const model = makeModel();
      const service = new LogsService(
        model as never,
        {} as never,
        rollupsStub() as never,
      );
      service.logConsultation({
        userId: 'disi-1',
        ecoleId: null,
        ressource: '/api/v2/pilotage-national',
      });
      await service.flushConsultations();
      expect(model.insertMany.mock.calls[0][0][0].ecoleId).toBeNull();
    });

    it('vide le tampon automatiquement au-delà du seuil', async () => {
      const model = makeModel();
      const service = new LogsService(
        model as never,
        {} as never,
        rollupsStub() as never,
      );
      for (let i = 0; i < 200; i++) {
        service.logConsultation({ userId: 'u1', ressource: `/r/${i}` });
      }
      await Promise.resolve();
      expect(model.insertMany).toHaveBeenCalledTimes(1);
      expect(model.insertMany.mock.calls[0][0]).toHaveLength(200);
    });

    it('ne propage pas une erreur d’écriture', async () => {
      const model = makeModel({
        insertMany: jest.fn().mockRejectedValue(new Error('mongo down')),
      });
      const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const service = new LogsService(
        model as never,
        {} as never,
        rollupsStub() as never,
      );
      service.logConsultation({ userId: 'u1', ressource: '/r' });
      await expect(service.flushConsultations()).resolves.toBeUndefined();
      spy.mockRestore();
    });
  });

  describe('isolation des consultations vis-à-vis de la chaîne', () => {
    it('getLastHash ne remonte que les catégories chaînées', async () => {
      const model = makeModel();
      const service = new LogsService(
        model as never,
        {} as never,
        rollupsStub() as never,
      );
      await service.logAudit(ActionLog.CREATE_ELEVE, '/eleves', {
        userId: 'u1',
        ecoleId: ECOLE_ID,
      });
      // `$in` et non `$ne` : sur ce chemin chaud, un `$ne` sur la 2e clé de
      // l'index force un tri en mémoire à chaque mutation.
      expect(model.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          categorie: {
            $in: [AuditCategorie.STANDARD, AuditCategorie.DISI],
          },
        }),
      );
    });

    it('verifyChain exclut les consultations du périmètre vérifié', async () => {
      const model = makeModel();
      const service = new LogsService(
        model as never,
        {} as never,
        rollupsStub() as never,
      );
      await service.verifyChain({ ecoleId: ECOLE_ID });
      expect(model.find).toHaveBeenCalledWith(
        expect.objectContaining({
          categorie: { $ne: AuditCategorie.CONSULTATION },
        }),
      );
    });
  });

  describe('appendChained — sérialisation par tenant', () => {
    it('n’entrelace pas deux écritures concurrentes du même établissement', async () => {
      let enCours = 0;
      let maxSimultane = 0;
      const model = makeModel({
        findOne: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockImplementation(async () => {
            enCours++;
            maxSimultane = Math.max(maxSimultane, enCours);
            await new Promise((r) => setTimeout(r, 5));
            return null;
          }),
        }),
        create: jest.fn().mockImplementation(async () => {
          await new Promise((r) => setTimeout(r, 5));
          enCours--;
          return undefined;
        }),
      });
      const service = new LogsService(
        model as never,
        {} as never,
        rollupsStub() as never,
      );

      await Promise.all([
        service.logAudit(ActionLog.CREATE_ELEVE, '/eleves', {
          userId: 'u1',
          ecoleId: ECOLE_ID,
        }),
        service.logAudit(ActionLog.CREATE_ELEVE, '/eleves', {
          userId: 'u2',
          ecoleId: ECOLE_ID,
        }),
      ]);

      // Sans sérialisation, les deux lectures de prevHash se chevauchent
      // et les deux entrées reçoivent le même prevHash → chaîne cassée.
      expect(maxSimultane).toBe(1);
      expect(model.create).toHaveBeenCalledTimes(2);
    });
  });

  describe('stats — orchestration pré-agrégats / journée en cours', () => {
    const JOUR_MS = 86_400_000;
    const jourDe = (d: Date) => d.toISOString().slice(0, 10);

    function rollup(jour: string, connexions = 1) {
      return {
        jour,
        evenements: connexions,
        echecs: 0,
        connexions,
        connexionsEchouees: 0,
        parHeure: new Array<number>(24).fill(0),
        actions: [{ cle: 'LOGIN', count: connexions }],
        modules: [],
        echecsParAction: [],
        utilisateurs: [
          {
            userId: 'u1',
            userEmail: 'u1@doniso.ci',
            roles: ['DIRECTEUR'],
            evenements: connexions,
            connexions,
            derniereActivite: new Date(`${jour}T08:00:00.000Z`),
          },
        ],
      };
    }

    it('ne recalcule que la journée en cours, jamais les journées closes', async () => {
      const hier = jourDe(new Date(Date.now() - JOUR_MS));
      const aujourdHui = jourDe(new Date());
      const rollups = {
        assurerJours: jest.fn().mockResolvedValue([rollup(hier, 3)]),
        calculerPlage: jest.fn().mockResolvedValue(rollup(aujourdHui, 2)),
      };
      const service = new LogsService(
        makeModel() as never,
        {} as never,
        rollups as never,
      );

      const stats = await service.stats(ECOLE_ID, {
        from: new Date(`${hier}T00:00:00.000Z`),
      });

      // Les journées closes viennent du figé, la journée courante du calcul.
      expect(rollups.assurerJours).toHaveBeenCalledWith(
        expect.anything(),
        hier,
        hier,
      );
      expect(rollups.calculerPlage).toHaveBeenCalledTimes(1);
      expect(stats.totaux.connexions).toBe(5);
      // Deux jours distincts, mais un seul utilisateur.
      expect(stats.connexionsParJour).toHaveLength(2);
      expect(stats.totaux.utilisateursActifs).toBe(1);
    });

    it('ne touche pas à la journée en cours si la période s’arrête avant', async () => {
      const rollups = {
        assurerJours: jest.fn().mockResolvedValue([]),
        calculerPlage: jest.fn(),
      };
      const service = new LogsService(
        makeModel() as never,
        {} as never,
        rollups as never,
      );

      await service.stats(ECOLE_ID, {
        from: new Date('2026-01-01T00:00:00.000Z'),
        to: new Date('2026-01-31T23:59:59.999Z'),
      });

      expect(rollups.calculerPlage).not.toHaveBeenCalled();
    });

    it('rend une structure vide sur un ecoleId invalide', async () => {
      const rollups = {
        assurerJours: jest.fn(),
        calculerPlage: jest.fn(),
      };
      const service = new LogsService(
        makeModel() as never,
        {} as never,
        rollups as never,
      );

      const stats = await service.stats('pas-un-objectid');
      expect(stats.totaux.evenements).toBe(0);
      expect(rollups.assurerJours).not.toHaveBeenCalled();
    });
  });
});
