/**
 * Test d'intégration — pré-agrégation des statistiques d'usage.
 *
 * Le risque de cette optimisation n'est pas la performance mais la JUSTESSE :
 * un tableau de bord servi depuis des pré-agrégats doit dire exactement la
 * même chose qu'un calcul direct sur le journal. Ce test l'exerce sur une
 * vraie base, en comparant les deux chemins sur le même jeu de données.
 */
import mongoose, { Model, Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import {
  JournalAccesSchema,
  ActionLog,
  AuditCategorie,
} from './journal-acces.schema';
import { JournalStatsJourSchema } from './journal-stats-jour.schema';
import { LogsRollupService } from './logs-rollup.service';

describe('Pré-agrégation des statistiques (intégration)', () => {
  let mongo: MongoMemoryServer;
  let journalModel: Model<Record<string, unknown>>;
  let statsModel: Model<Record<string, unknown>>;
  let service: LogsRollupService;

  const ecoleA = new Types.ObjectId();
  const ecoleB = new Types.ObjectId();
  const HIER = '2026-08-17';

  const entree = (
    ecoleId: Types.ObjectId,
    userId: string,
    action: ActionLog,
    heureUtc: number,
    extra: Record<string, unknown> = {},
  ) => ({
    ecoleId,
    userId,
    userEmail: `${userId}@doniso.ci`,
    roles: ['ENSEIGNANT'],
    action,
    ressource: '/api/v1/eleves',
    categorie:
      action === ActionLog.READ
        ? AuditCategorie.CONSULTATION
        : AuditCategorie.STANDARD,
    success: true,
    module: 'eleves',
    timestamp: new Date(
      `${HIER}T${String(heureUtc).padStart(2, '0')}:00:00.000Z`,
    ),
    ...extra,
  });

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create({
      instance: { launchTimeout: 60_000 },
    });
    await mongoose.connect(mongo.getUri());
    journalModel = mongoose.model(
      'JournalAcces',
      JournalAccesSchema,
    ) as unknown as Model<Record<string, unknown>>;
    statsModel = mongoose.model(
      'JournalStatsJour',
      JournalStatsJourSchema,
    ) as unknown as Model<Record<string, unknown>>;
    await statsModel.createIndexes();

    service = new LogsRollupService(journalModel as never, statsModel as never);

    await journalModel.insertMany([
      entree(ecoleA, 'u1', ActionLog.LOGIN, 7),
      entree(ecoleA, 'u1', ActionLog.READ, 8),
      entree(ecoleA, 'u1', ActionLog.READ, 8),
      entree(ecoleA, 'u2', ActionLog.LOGIN, 7),
      entree(ecoleA, 'u2', ActionLog.CREATE_ELEVE, 9),
      entree(ecoleA, 'u2', ActionLog.UPDATE_ELEVE, 10, { success: false }),
      entree(ecoleA, 'u3', ActionLog.LOGIN_FAILED, 12),
      // Autre établissement : ne doit jamais fuir dans le pré-agrégat de A.
      entree(ecoleB, 'autre', ActionLog.LOGIN, 7),
      entree(ecoleB, 'autre', ActionLog.READ, 7),
    ]);
  }, 120_000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongo) await mongo.stop();
  });

  it('fige la journée sans mélanger les établissements', async () => {
    const rollup = await service.calculerJour(ecoleA, HIER);

    expect(rollup.evenements).toBe(7);
    expect(rollup.connexions).toBe(2);
    expect(rollup.connexionsEchouees).toBe(1);
    expect(rollup.echecs).toBe(1);
    expect(rollup.parHeure[7]).toBe(2);
    expect(rollup.parHeure[8]).toBe(0);
    expect(rollup.utilisateurs.map((u) => u.userId).sort()).toEqual([
      'u1',
      'u2',
      'u3',
    ]);
    expect(rollup.actions.find((a) => a.cle === ActionLog.READ)?.count).toBe(2);
    expect(rollup.echecsParAction).toEqual([
      { cle: ActionLog.UPDATE_ELEVE, count: 1 },
    ]);
  });

  it('donne exactement le même résultat que le calcul direct', async () => {
    await service.rattraper(HIER, HIER);

    const figes = await service.assurerJours(ecoleA, HIER, HIER);
    const direct = await service.calculerJour(ecoleA, HIER);

    const depuisFige = LogsRollupService.fusionner(figes, {
      from: null,
      to: null,
    });
    const depuisDirect = LogsRollupService.fusionner([direct], {
      from: null,
      to: null,
    });

    // C'est l'assertion qui compte : le raccourci ne change pas la réponse.
    expect(depuisFige).toEqual(depuisDirect);
    expect(depuisFige.totaux.utilisateursActifs).toBe(3);
    expect(depuisFige.crud.lecture).toBe(2);
  });

  it('est idempotent : un rattrapage rejoué ne duplique rien', async () => {
    await service.rattraper(HIER, HIER);
    await service.rattraper(HIER, HIER);

    const docs = await statsModel.find({ ecoleId: ecoleA, jour: HIER }).exec();
    expect(docs).toHaveLength(1);

    // Les deux établissements actifs ce jour-là ont bien chacun leur ligne.
    const total = await statsModel.countDocuments({ jour: HIER }).exec();
    expect(total).toBe(2);
  });

  it('n’écrit rien pour une plage où aucun établissement n’a bougé', async () => {
    await service.rattraper('2026-08-15', '2026-08-16');
    const vides = await statsModel
      .countDocuments({ jour: { $in: ['2026-08-15', '2026-08-16'] } })
      .exec();
    expect(vides).toBe(0);
  });

  describe('rattrapage paresseux à la lecture', () => {
    it('calcule et fige les journées absentes du pré-agrégat', async () => {
      await statsModel.deleteMany({}).exec();

      const rollups = await service.assurerJours(ecoleA, HIER, HIER);

      expect(rollups).toHaveLength(1);
      expect(rollups[0].evenements).toBe(7);
      // Le rattrapage persiste : la lecture suivante n'a plus rien à calculer.
      const figes = await statsModel.countDocuments({ ecoleId: ecoleA }).exec();
      expect(figes).toBe(1);
    });

    it('fige aussi les journées vides, pour ne pas les recalculer sans fin', async () => {
      await statsModel.deleteMany({}).exec();

      await service.assurerJours(ecoleA, '2026-08-16', HIER);

      const jours = await statsModel
        .find({ ecoleId: ecoleA })
        .sort({ jour: 1 })
        .lean<Array<{ jour: string; evenements: number }>>()
        .exec();
      expect(jours.map((j) => j.jour)).toEqual(['2026-08-16', HIER]);
      expect(jours[0].evenements).toBe(0);
    });

    it('borne le rattrapage déclenché par une lecture', async () => {
      await statsModel.deleteMany({}).exec();

      // 120 jours demandés, mais une lecture ne doit pas devenir un batch.
      const rollups = await service.assurerJours(
        ecoleA,
        '2026-04-20',
        '2026-08-17',
      );
      expect(rollups.length).toBeLessThanOrEqual(40);
    });
  });
});
