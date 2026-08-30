import { PurgeService } from './purge.service';
import { Types } from 'mongoose';

const ECOLE_ID = new Types.ObjectId();
const ELEVE_ID = new Types.ObjectId();
const PARENT_ID = new Types.ObjectId();

function makeDeleteMany(count = 0) {
  return jest.fn().mockResolvedValue({ deletedCount: count });
}

function makePresenceModel(count = 0) {
  return { deleteMany: makeDeleteMany(count) };
}

function makeEleveModel(eleves: unknown[] = []) {
  return {
    exists: jest.fn().mockResolvedValue(null),
    find: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(eleves),
    }),
    findByIdAndUpdate: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
  };
}

function makePortfolioModel(items: unknown[] = []) {
  return {
    find: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(items),
    }),
    deleteMany: makeDeleteMany(),
  };
}

function makeSimple() {
  return { deleteMany: makeDeleteMany() };
}

function makeJournal() {
  return { create: jest.fn().mockResolvedValue(undefined) };
}

function makeUpload() {
  return { deletePhoto: jest.fn().mockResolvedValue(undefined) };
}

function makeAnimations() {
  return {};
}

function chainResolve<T>(value: T) {
  return {
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(value),
  };
}

function makeDossierModel(dossiers: unknown[] = []) {
  return {
    find: jest.fn().mockReturnValue(chainResolve(dossiers)),
    exists: jest.fn().mockResolvedValue(null),
  };
}

function makeUserModel(user: unknown = null) {
  return {
    findOne: jest.fn().mockReturnValue(chainResolve(user)),
    deleteOne: jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ deletedCount: user ? 1 : 0 }),
    }),
  };
}

function makeService(
  overrides: { presenceCount?: number; eleves?: unknown[] } = {},
) {
  return new PurgeService(
    makeEleveModel(overrides.eleves ?? []) as never,
    makePresenceModel(overrides.presenceCount ?? 0) as never,
    makePortfolioModel() as never,
    makeSimple() as never,
    makeJournal() as never,
    makeUpload() as never,
    makeAnimations() as never,
    makeDossierModel() as never,
    makeUserModel() as never,
  );
}

describe('PurgeService', () => {
  describe('runPurgePresencesManuel', () => {
    it('retourne 0 si aucune présence ancienne', async () => {
      const service = makeService({ presenceCount: 0 });
      const result = await service.runPurgePresencesManuel(new Date());
      expect(result.deleted).toBe(0);
    });

    it('retourne le nombre de présences supprimées', async () => {
      const service = makeService({ presenceCount: 42 });
      const result = await service.runPurgePresencesManuel(new Date());
      expect(result.deleted).toBe(42);
    });
  });

  describe('purgeOldPresences', () => {
    it('appelle deleteMany avec une date de coupure à 2 ans', async () => {
      const presenceModel = makePresenceModel(5);
      const service = new PurgeService(
        makeEleveModel() as never,
        presenceModel as never,
        makePortfolioModel() as never,
        makeSimple() as never,
        makeJournal() as never,
        makeUpload() as never,
        makeAnimations() as never,
        makeDossierModel() as never,
        makeUserModel() as never,
      );
      await service.purgeOldPresences();
      const arg = presenceModel.deleteMany.mock.calls[0][0] as {
        date: { $lt: Date };
      };
      const cutoff = arg.date.$lt;
      const twoYearsAgo = new Date();
      twoYearsAgo.setFullYear(twoYearsAgo.getFullYear() - 2);
      // La date de coupure doit être proche de il y a 2 ans (±60s)
      expect(Math.abs(cutoff.getTime() - twoYearsAgo.getTime())).toBeLessThan(
        60_000,
      );
    });
  });

  describe('purgeArchivedEleves', () => {
    it("ne fait rien s'il n'y a pas d'élèves archivés anciens", async () => {
      const eleveModel = makeEleveModel([]);
      const journal = makeJournal();
      const service = new PurgeService(
        eleveModel as never,
        makePresenceModel() as never,
        makePortfolioModel() as never,
        makeSimple() as never,
        journal as never,
        makeUpload() as never,
        makeAnimations() as never,
        makeDossierModel() as never,
        makeUserModel() as never,
      );
      await service.purgeArchivedEleves();
      expect(journal.create).not.toHaveBeenCalled();
    });

    it('anonymise et trace chaque élève archivé ancien', async () => {
      const archivedEleve = {
        _id: ELEVE_ID,
        ecoleId: ECOLE_ID,
        prenom: 'Ancien',
        nom: 'Dossier',
        actif: false,
        updatedAt: new Date('2018-01-01'),
      };
      const eleveModel = makeEleveModel([archivedEleve]);
      const journalModel = makeJournal();
      const presenceModel = makePresenceModel();
      const acquisModel = makeSimple();
      const portfolioModel = makePortfolioModel();

      const service = new PurgeService(
        eleveModel as never,
        presenceModel as never,
        portfolioModel as never,
        acquisModel as never,
        journalModel as never,
        makeUpload() as never,
        makeAnimations() as never,
        makeDossierModel() as never,
        makeUserModel() as never,
      );

      await service.purgeArchivedEleves();

      expect(eleveModel.findByIdAndUpdate).toHaveBeenCalledWith(
        ELEVE_ID,
        expect.objectContaining({ prenom: 'ARCHIVÉ', nom: 'ARCHIVÉ' }),
      );
      expect(journalModel.create).toHaveBeenCalledTimes(1);
      const logArg = journalModel.create.mock.calls[0][0] as {
        ressource: string;
      };
      expect(logArg.ressource).toContain('purge-annuelle');
    });
  });

  describe('purgeOldAcquis', () => {
    it('appelle deleteMany avec un filtre sur la période', async () => {
      const acquisModel = makeSimple();
      const service = new PurgeService(
        makeEleveModel() as never,
        makePresenceModel() as never,
        makePortfolioModel() as never,
        acquisModel as never,
        makeJournal() as never,
        makeUpload() as never,
        makeAnimations() as never,
        makeDossierModel() as never,
        makeUserModel() as never,
      );
      await service.purgeOldAcquis();
      expect(acquisModel.deleteMany).toHaveBeenCalled();
      const arg = acquisModel.deleteMany.mock.calls[0][0] as {
        periode: { $regex: RegExp };
      };
      expect(arg.periode.$regex).toBeInstanceOf(RegExp);
    });
  });

  describe('runPurgeComptesParentsDossiersTermines', () => {
    it('supprime seulement un compte parent sans enfant ni autre dossier actif', async () => {
      const dossierModel = makeDossierModel([
        {
          _id: new Types.ObjectId(),
          ecoleId: ECOLE_ID,
          comptesFamille: [PARENT_ID],
        },
      ]);
      const userModel = makeUserModel({
        _id: PARENT_ID,
        ecoleId: ECOLE_ID.toHexString(),
        email: 'parent@example.test',
      });
      const journal = makeJournal();
      const service = new PurgeService(
        makeEleveModel() as never,
        makePresenceModel() as never,
        makePortfolioModel() as never,
        makeSimple() as never,
        journal as never,
        makeUpload() as never,
        makeAnimations() as never,
        dossierModel as never,
        userModel as never,
      );

      const result = await service.runPurgeComptesParentsDossiersTermines(
        new Date('2026-07-01T00:00:00.000Z'),
      );

      expect(result.deleted).toBe(1);
      expect(userModel.deleteOne).toHaveBeenCalledWith({
        _id: PARENT_ID,
        ecoleId: ECOLE_ID.toHexString(),
        roles: 'PARENT',
      });
      expect(journal.create).toHaveBeenCalledWith(
        expect.objectContaining({
          ecoleId: ECOLE_ID.toHexString(),
          userId: PARENT_ID.toHexString(),
          ressource: `purge-compte-parent-inscription:${PARENT_ID.toHexString()}`,
        }),
      );
    });

    it("conserve le parent s'il a encore un enfant rattaché", async () => {
      const eleveModel = makeEleveModel();
      eleveModel.exists.mockResolvedValue({ _id: ELEVE_ID });
      const dossierModel = makeDossierModel([
        { ecoleId: ECOLE_ID, comptesFamille: [PARENT_ID] },
      ]);
      const userModel = makeUserModel({
        _id: PARENT_ID,
        ecoleId: ECOLE_ID.toHexString(),
      });
      const service = new PurgeService(
        eleveModel as never,
        makePresenceModel() as never,
        makePortfolioModel() as never,
        makeSimple() as never,
        makeJournal() as never,
        makeUpload() as never,
        makeAnimations() as never,
        dossierModel as never,
        userModel as never,
      );

      const result = await service.runPurgeComptesParentsDossiersTermines(
        new Date('2026-07-01T00:00:00.000Z'),
      );

      expect(result.deleted).toBe(0);
      expect(userModel.deleteOne).not.toHaveBeenCalled();
    });
  });
});
