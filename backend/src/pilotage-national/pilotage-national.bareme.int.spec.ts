/**
 * Test d'intégration — robustesse du KPI national face à un barème invalide.
 *
 * Les tests unitaires (pilotage-national.service.spec.ts) mockent les modèles
 * Mongoose : ils ne peuvent donc PAS exercer le pipeline d'agrégation réel, et
 * notamment la division `note / bareme`. Or un `bareme = 0` provoque, côté Mongo,
 * l'erreur « can't $divide by zero » qui ferait échouer tout l'endpoint /resultats.
 *
 * Ce test utilise `mongodb-memory-server` (vraie base) pour prouver que le garde
 * `bareme > 0` empêche le crash ET exclut la note invalide des moyennes.
 *
 * Spec autonome : aucune dépendance Redis / Vault / MinIO, on instancie le
 * service directement avec des modèles Mongoose branchés sur la base mémoire.
 */
import mongoose, { Model, Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { PilotageNationalService } from './pilotage-national.service';
import { SchoolSchema } from '../schools/school.schema';
import { EleveSchema } from '../eleves/eleve.schema';
import { SectionSchema } from '../sections/section.schema';
import { UserSchema } from '../auth/user.schema';
import { EvaluationSchema } from '../evaluations/evaluation.schema';
import { FraisSchema } from '../frais/frais.schema';
import { PaiementSchema } from '../frais/paiement.schema';
import { FacilitySchema } from '../facility/facility.schema';

describe('PilotageNationalService — robustesse barème (intégration)', () => {
  let mongo: MongoMemoryServer;
  let service: PilotageNationalService;
  let evaluationModel: Model<Record<string, unknown>>;
  let schoolModel: Model<Record<string, unknown>>;

  const ANNEE = '2025-2026';
  const ecoleId = new Types.ObjectId();

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create({
      instance: { launchTimeout: 60_000 },
    });
    await mongoose.connect(mongo.getUri());

    const m = (
      name: string,
      schema: mongoose.Schema,
    ): Model<Record<string, unknown>> =>
      mongoose.model(name, schema) as unknown as Model<Record<string, unknown>>;

    schoolModel = m('School', SchoolSchema);
    evaluationModel = m('Evaluation', EvaluationSchema);

    service = new PilotageNationalService(
      schoolModel as never,
      m('Eleve', EleveSchema) as never,
      m('Section', SectionSchema) as never,
      m('User', UserSchema) as never,
      evaluationModel as never,
      m('Frais', FraisSchema) as never,
      m('Paiement', PaiementSchema) as never,
      m('Facility', FacilitySchema) as never,
      { format: jest.fn() } as never,
    );

    // Insertion via `.collection` pour injecter des documents bruts (dont la
    // note au barème 0) sans passer par la validation Mongoose — c'est l'état
    // réel des données que l'agrégation doit savoir encaisser.
    await schoolModel.collection.insertOne({
      _id: ecoleId,
      nom: 'École Test',
      ville: 'Abidjan',
      regionDrena: 'Abidjan 1',
      typeEtablissement: 'primaire',
      statut: 'active',
    });

    // 10 notes valides à 14/20 (≥ SEUIL_NOTES_FIABLES = 10 → moyenne régionale
    // affichée) + 1 note au barème 0 (poison) qui ferait crasher le $divide.
    await evaluationModel.collection.insertMany([
      ...Array.from({ length: 10 }, () => ({
        ecoleId,
        anneeScol: ANNEE,
        matiere: 'Maths',
        note: 14,
        bareme: 20,
      })),
      { ecoleId, anneeScol: ANNEE, matiere: 'Maths', note: 5, bareme: 0 },
      // Français : prouve la pondération par coefficient.
      // Interro 8/20 coef 1 + Composition 18/20 coef 3.
      // Moyenne simple = 13 ; moyenne pondérée = (8×1 + 18×3) / 4 = 15.5.
      {
        ecoleId,
        anneeScol: ANNEE,
        matiere: 'Français',
        note: 8,
        bareme: 20,
        coefficient: 1,
      },
      {
        ecoleId,
        anneeScol: ANNEE,
        matiere: 'Français',
        note: 18,
        bareme: 20,
        coefficient: 3,
      },
    ]);
  }, 120_000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongo) await mongo.stop();
  });

  it('getResultats ne crashe pas malgré un barème = 0 et exclut la note invalide', async () => {
    const res = await service.getResultats(ANNEE);
    const maths = res.parMatiere.find((p) => p.matiere === 'Maths');
    expect(maths).toBeDefined();
    // 10 notes valides comptées (la note bareme=0 est écartée), pas 11.
    expect(maths?.nbNotes).toBe(10);
    // Moyenne = 14/20 * 20 = 14 sur les 10 notes valides.
    expect(maths?.moyenne).toBe(14);
  });

  it('getResultats pondère par coefficient (composition coef 3 > interro coef 1)', async () => {
    const res = await service.getResultats(ANNEE);
    const fr = res.parMatiere.find((p) => p.matiere === 'Français');
    expect(fr).toBeDefined();
    expect(fr?.nbNotes).toBe(2);
    // Pondérée = (8×1 + 18×3) / 4 = 15.5 — et NON la moyenne simple 13.
    expect(fr?.moyenne).toBe(15.5);
  });

  it('getCarteScolaire agrège la moyenne régionale pondérée sans crash (barème = 0 écarté)', async () => {
    const carte = await service.getCarteScolaire(ANNEE);
    const region = carte.regions.find((r) => r.region === 'Abidjan 1');
    expect(region).toBeDefined();
    // Région = Maths (10×14, coef 1) + Français (8 coef1, 18 coef3) :
    // Σpond = 140 + 62 = 202 ; Σcoef = 10 + 4 = 14 ; moyenne = 202/14 ≈ 14.43.
    expect(region?.moyenneAcademique).toBe(14.43);
  });
});
