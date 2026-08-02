/**
 * Test d'intégration — chemin transactionnel des paiements contre une vraie
 * base MongoDB (replica set à un nœud, via mongodb-memory-server).
 *
 * Les tests unitaires (frais.service.spec.ts) mockent tous les modèles
 * Mongoose : ils valident la logique appelée, mais ne peuvent PAS exercer
 * de vraies transactions (`session.withTransaction`), ni le pipeline update
 * `$expr`/`$switch` de `enregistrerPaiement`, ni l'index unique sur
 * `Paiement.numeroRecu` — exactement les mécanismes ajoutés pour fermer la
 * race condition sur `montantPaye`. C'était, avant ce test, le premier
 * usage de transactions Mongo de tout le codebase, jamais vérifié contre un
 * vrai serveur. `MongoMemoryServer` (standalone) ne suffit pas : les
 * transactions exigent un replica set, d'où `MongoMemoryReplSet`.
 */
import mongoose, { Model, Types } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { FraisService } from './frais.service';
import { Frais, FraisDocument, FraisSchema } from './frais.schema';
import { Paiement, PaiementDocument, PaiementSchema } from './paiement.schema';
import { Counter, CounterDocument, CounterSchema } from './counter.schema';
import {
  FraisIntegriteCache,
  FraisIntegriteCacheDocument,
  FraisIntegriteCacheSchema,
} from './frais-integrite-cache.schema';
import { Eleve, EleveDocument, EleveSchema } from '../eleves/eleve.schema';
import { School, SchoolDocument, SchoolSchema } from '../schools/school.schema';
import {
  Section,
  SectionDocument,
  SectionSchema,
} from '../sections/section.schema';

describe('FraisService — paiements transactionnels (intégration)', () => {
  jest.setTimeout(60_000);

  let replSet: MongoMemoryReplSet;
  let service: FraisService;
  let fraisModel: Model<FraisDocument>;
  let paiementModel: Model<PaiementDocument>;

  const ECOLE_ID = new Types.ObjectId();
  const ELEVE_ID = new Types.ObjectId();

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(replSet.getUri(), { dbName: 'frais-int-test' });

    fraisModel = mongoose.model<FraisDocument>(Frais.name, FraisSchema);
    paiementModel = mongoose.model<PaiementDocument>(
      Paiement.name,
      PaiementSchema,
    );
    const counterModel = mongoose.model<CounterDocument>(
      Counter.name,
      CounterSchema,
    );
    const integriteCacheModel = mongoose.model<FraisIntegriteCacheDocument>(
      FraisIntegriteCache.name,
      FraisIntegriteCacheSchema,
    );
    const eleveModel = mongoose.model<EleveDocument>(Eleve.name, EleveSchema);
    const schoolModel = mongoose.model<SchoolDocument>(
      School.name,
      SchoolSchema,
    );
    const sectionModel = mongoose.model<SectionDocument>(
      Section.name,
      SectionSchema,
    );

    service = new FraisService(
      fraisModel,
      paiementModel,
      counterModel,
      integriteCacheModel,
      eleveModel,
      schoolModel,
      sectionModel,
      mongoose.connection,
    );
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await replSet.stop();
  });

  afterEach(async () => {
    await Promise.all([
      fraisModel.deleteMany({}),
      paiementModel.deleteMany({}),
      mongoose.connection.collection('counters').deleteMany({}),
      mongoose.connection.collection('frais_integrite_cache').deleteMany({}),
    ]);
  });

  it('enregistre un paiement et met à jour montantPaye/statut de façon atomique', async () => {
    const frais = await fraisModel.create({
      ecoleId: ECOLE_ID,
      eleveId: ELEVE_ID,
      libelle: 'Frais de scolarité',
      type: 'MENSUALITE',
      montantDu: 1000,
      montantPaye: 0,
      statut: 'IMPAYE',
      anneeScol: '2025-2026',
    });

    const paiement = await service.enregistrerPaiement(
      ECOLE_ID.toHexString(),
      'user-1',
      { fraisId: frais._id.toString(), montant: 400, modePaiement: 'ESPECES' },
    );

    expect(paiement).toMatchObject({
      montant: 400,
      numeroRecu: 'REC-2026-00001',
    });

    const updated = await fraisModel.findById(frais._id).lean();
    expect(updated?.montantPaye).toBe(400);
    expect(updated?.statut).toBe('PARTIEL');
  });

  it('refuse un paiement qui dépasserait le restant dû sans jamais laisser montantPaye > montantDu', async () => {
    const frais = await fraisModel.create({
      ecoleId: ECOLE_ID,
      eleveId: ELEVE_ID,
      libelle: 'Frais de scolarité',
      type: 'MENSUALITE',
      montantDu: 1000,
      montantPaye: 800,
      statut: 'PARTIEL',
      anneeScol: '2025-2026',
    });

    await expect(
      service.enregistrerPaiement(ECOLE_ID.toHexString(), 'user-1', {
        fraisId: frais._id.toString(),
        montant: 500,
        modePaiement: 'ESPECES',
      }),
    ).rejects.toThrow('Montant dépasse le restant dû (200 FCFA)');

    const unchanged = await fraisModel.findById(frais._id).lean();
    expect(unchanged?.montantPaye).toBe(800);

    const paiements = await paiementModel.find({ fraisId: frais._id }).lean();
    expect(paiements).toHaveLength(0);
  });

  it('deux paiements concurrents qui, ensemble, dépassent le montant dû : un seul passe, jamais de dépassement', async () => {
    // Prouve la garde $expr contre la race condition qui motive ce chantier :
    // deux paiements de 600 sur un frais de 1000 ne doivent jamais aboutir
    // tous les deux (un lost-update ferait sinon perdre l'un des paiements
    // du total, ou laisserait passer un dépassement).
    const frais = await fraisModel.create({
      ecoleId: ECOLE_ID,
      eleveId: ELEVE_ID,
      libelle: 'Frais de scolarité',
      type: 'MENSUALITE',
      montantDu: 1000,
      montantPaye: 0,
      statut: 'IMPAYE',
      anneeScol: '2025-2026',
    });

    const dto = {
      fraisId: frais._id.toString(),
      montant: 600,
      modePaiement: 'ESPECES' as const,
    };

    const resultats = await Promise.allSettled([
      service.enregistrerPaiement(ECOLE_ID.toHexString(), 'user-1', dto),
      service.enregistrerPaiement(ECOLE_ID.toHexString(), 'user-2', dto),
    ]);

    const succes = resultats.filter((r) => r.status === 'fulfilled');
    const echecs = resultats.filter((r) => r.status === 'rejected');
    expect(succes).toHaveLength(1);
    expect(echecs).toHaveLength(1);

    const fraisFinal = await fraisModel.findById(frais._id).lean();
    expect(fraisFinal?.montantPaye).toBe(600);
    expect(fraisFinal!.montantPaye).toBeLessThanOrEqual(fraisFinal!.montantDu);

    const paiements = await paiementModel.find({ fraisId: frais._id }).lean();
    expect(paiements).toHaveLength(1);

    // La somme réelle des paiements doit rester en tout point cohérente
    // avec le cache : c'est exactement ce que verifyFraisIntegrity vérifie.
    const anomalies = await service.verifyFraisIntegrity(
      ECOLE_ID.toHexString(),
      '2025-2026',
    );
    expect(anomalies).toEqual([]);
  });

  it('génère des numéros de reçu séquentiels et uniques sous concurrence', async () => {
    const frais = await fraisModel.create({
      ecoleId: ECOLE_ID,
      eleveId: ELEVE_ID,
      libelle: 'Frais de scolarité',
      type: 'MENSUALITE',
      montantDu: 10_000,
      montantPaye: 0,
      statut: 'IMPAYE',
      anneeScol: '2025-2026',
    });

    const paiements = await Promise.all(
      Array.from({ length: 5 }, () =>
        service.enregistrerPaiement(ECOLE_ID.toHexString(), 'user-1', {
          fraisId: frais._id.toString(),
          montant: 100,
          modePaiement: 'ESPECES',
        }),
      ),
    );

    const numeros = paiements.map((p) => p!.numeroRecu);
    expect(new Set(numeros).size).toBe(5);
  });

  it('détecte une dérive introduite hors du chemin applicatif (correction manuelle en base)', async () => {
    const frais = await fraisModel.create({
      ecoleId: ECOLE_ID,
      eleveId: ELEVE_ID,
      libelle: 'Cantine',
      type: 'CANTINE',
      montantDu: 500,
      montantPaye: 0,
      statut: 'IMPAYE',
      anneeScol: '2025-2026',
    });

    await service.enregistrerPaiement(ECOLE_ID.toHexString(), 'user-1', {
      fraisId: frais._id.toString(),
      montant: 300,
      modePaiement: 'ESPECES',
    });

    // Simule une intervention hors chemin applicatif : le cache dérive du
    // paiement réel sans passer par enregistrerPaiement.
    await fraisModel.findByIdAndUpdate(frais._id, {
      $set: { montantPaye: 999, statut: 'SOLDE' },
    });

    const anomalies = await service.verifyFraisIntegrity(
      ECOLE_ID.toHexString(),
      '2025-2026',
    );
    expect(anomalies).toHaveLength(1);
    expect(anomalies[0]).toMatchObject({
      montantPayeEnregistre: 999,
      montantPayeReel: 300,
      statutEnregistre: 'SOLDE',
      statutAttendu: 'PARTIEL',
    });
  });

  it('deleteFrais supprime le frais et ses paiements de façon atomique', async () => {
    const frais = await fraisModel.create({
      ecoleId: ECOLE_ID,
      eleveId: ELEVE_ID,
      libelle: 'Sortie scolaire',
      type: 'SORTIE',
      montantDu: 200,
      montantPaye: 0,
      statut: 'IMPAYE',
      anneeScol: '2025-2026',
    });
    await service.enregistrerPaiement(ECOLE_ID.toHexString(), 'user-1', {
      fraisId: frais._id.toString(),
      montant: 200,
      modePaiement: 'ESPECES',
    });

    await service.deleteFrais(ECOLE_ID.toHexString(), frais._id.toString());

    expect(await fraisModel.findById(frais._id).lean()).toBeNull();
    expect(
      await paiementModel.find({ fraisId: frais._id }).lean(),
    ).toHaveLength(0);
  });
});
