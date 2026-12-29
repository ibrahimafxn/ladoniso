import { CampagneInscription, CampagneInscriptionDocument, CampagneInscriptionSchema } from '../inscriptions/campagne-inscription.schema';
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
import { BadRequestException } from '@nestjs/common';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { FraisService } from './frais.service';
import { Frais, FraisDocument, FraisSchema } from './frais.schema';
import { Paiement, PaiementDocument, PaiementSchema } from './paiement.schema';
import { Counter, CounterDocument, CounterSchema } from './counter.schema';
import {
  GrilleTarifaire,
  GrilleTarifaireDocument,
  GrilleTarifaireSchema,
} from './grille-tarifaire.schema';
import { Foyer, FoyerDocument, FoyerSchema } from './foyer.schema';
import {
  EngagementFinancier,
  EngagementFinancierDocument,
  EngagementFinancierSchema,
} from './engagement-financier.schema';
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
  let grilleModel: Model<GrilleTarifaireDocument>;
  let engagementModel: Model<EngagementFinancierDocument>;
  let eleveModel: Model<EleveDocument>;
  let sectionModel: Model<SectionDocument>;

  const ECOLE_ID = new Types.ObjectId();
  const ELEVE_ID = new Types.ObjectId();
  const ACTEUR_ID = new Types.ObjectId();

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
    grilleModel = mongoose.model<GrilleTarifaireDocument>(
      GrilleTarifaire.name,
      GrilleTarifaireSchema,
    );
    const foyerModel = mongoose.model<FoyerDocument>(Foyer.name, FoyerSchema);
    engagementModel = mongoose.model<EngagementFinancierDocument>(
      EngagementFinancier.name,
      EngagementFinancierSchema,
    );
    const integriteCacheModel = mongoose.model<FraisIntegriteCacheDocument>(
      FraisIntegriteCache.name,
      FraisIntegriteCacheSchema,
    );
    eleveModel = mongoose.model<EleveDocument>(Eleve.name, EleveSchema);
    const schoolModel = mongoose.model<SchoolDocument>(
      School.name,
      SchoolSchema,
    );
    sectionModel = mongoose.model<SectionDocument>(Section.name, SectionSchema);

    const campagnes = mongoose.model<CampagneInscriptionDocument>(CampagneInscription.name, CampagneInscriptionSchema);
    service = new FraisService(
      fraisModel,
      paiementModel,
      counterModel,
      grilleModel,
      foyerModel,
      engagementModel,
      integriteCacheModel,
      eleveModel,
      schoolModel,
      sectionModel,
      mongoose.connection,
      {
        verifierAvantPaiement: jest.fn().mockResolvedValue(undefined),
      } as never,
      campagnes,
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
      eleveModel.deleteMany({}),
      sectionModel.deleteMany({}),
      mongoose.connection.collection('counters').deleteMany({}),
      mongoose.connection.collection('grilles_tarifaires').deleteMany({}),
      mongoose.connection.collection('foyers').deleteMany({}),
      mongoose.connection.collection('engagements_financiers').deleteMany({}),
      mongoose.connection.collection('frais_integrite_cache').deleteMany({}),
    ]);
  });

  it('isole la grille TPS par école, version et année, y compris après publication', async () => {
    const ecole = String(ECOLE_ID),
      acteur = String(ACTEUR_ID),
      annee = '2027-2028';
    const autre = String(new Types.ObjectId());
    await mongoose.connection.collection('schools').insertMany([
      { _id: ECOLE_ID, typeEtablissement: 'maternelle_primaire', adminEmail: 'a@example.invalid' },
      { _id: new Types.ObjectId(autre), typeEtablissement: 'primaire', adminEmail: 'b@example.invalid' },
    ]);
    await mongoose.connection.collection('campagnes_inscription').insertOne({
      ecoleId: ECOLE_ID, anneeScol: annee, niveauxOuverts: ['CP1', 'CP2'],
    });
    const initial = await service.editionGrille(ecole, annee);
    expect(initial.niveauxProposes).toContain('CP2');
    expect(initial.niveauxProposes).not.toContain('CP');
    expect((await service.editionGrille(autre, annee)).niveauxProposes).toContain('CP');
    expect((await service.editionGrille(ecole, '2028-2029')).niveauxProposes).toContain('CP');
    expect(initial.niveaux).toEqual([]);
    expect(initial.remiseFratrie.active).toBe(false);
    expect(initial.penaliteRetard.active).toBe(false);
    const tps = initial.modele.find((n) => n.niveau === 'TPS')!;
    const nido = initial.modele.find((n) => n.niveau === 'NIDO')!;
    tps.inscription = 135000;
    tps.reinscription = 99000;
    const formule = tps.formules.find(
      (f) => f.formule === 'BEBE_12_MOIS_PLUS_AVEC_CANTINE',
    )!;
    formule.juinInscription = false;
    const juin = formule.echeances.find((e) => e.code === 'MOIS_JUIN')!;
    juin.dateLimite = '2028-06-05';
    juin.montant = 71000;
    const dto = {
      anneeScol: annee,
      versionBase: 0,
      publier: false,
      niveaux: [tps, nido],
      remiseFratrie: initial.remiseFratrie,
      penaliteRetard: initial.penaliteRetard,
    };
    await expect(
      service.enregistrerGrille(ecole, acteur, dto),
    ).resolves.toEqual({ version: 1, statut: 'BROUILLON' });
    await expect(
      service.getDroitEntreeAttendu(ecole, annee, 'TPS', 'INSCRIPTION'),
    ).resolves.toBeNull();
    await expect(
      service.enregistrerGrille(ecole, acteur, { ...dto, publier: true }),
    ).rejects.toThrow('nouvelle version');
    await service.enregistrerGrille(ecole, acteur, {
      ...dto,
      versionBase: 1,
      publier: true,
    });
    expect((await service.editionGrille(autre, annee)).historique).toEqual([]);
    await expect(service.editionGrille(autre, annee, '1')).rejects.toThrow(
      'introuvable',
    );
    await service.enregistrerGrille(autre, acteur, {
      ...dto,
      publier: true,
      niveaux: [{ ...tps, inscription: 42000 }],
    });
    await expect(
      service.getDroitEntreeAttendu(autre, annee, 'TPS', 'INSCRIPTION'),
    ).resolves.toMatchObject({ montant: 42000 });
    await expect(
      service.getDroitEntreeAttendu(ecole, annee, 'TPS', 'INSCRIPTION'),
    ).resolves.toMatchObject({ montant: 135000 });
    await expect(
      service.getDroitEntreeAttendu(ecole, annee, 'TPS', 'REINSCRIPTION'),
    ).resolves.toMatchObject({ montant: 99000 });
    await expect(
      service.getDroitEntreeAttendu(ecole, annee, 'PS', 'INSCRIPTION'),
    ).resolves.toBeNull();
    await expect(
      service.getDroitEntreeAttendu(ecole, '2026-2027', 'TPS', 'INSCRIPTION'),
    ).resolves.toBeNull();
    const classe = await sectionModel.create({
      ecoleId: ECOLE_ID,
      anneeScol: annee,
      nom: 'TPS A',
      niveau: 'TPS',
      active: true,
    });
    await eleveModel.create({
      sectionId: classe._id,
      _id: ELEVE_ID,
      ecoleId: ECOLE_ID,
      prenom: 'Awa',
      nom: 'Test',
      dateNaissance: new Date('2025-01-01'),
      genre: 'Fille',
      parentIds: [],
    });
    await expect(
      service.genererEngagementFinancier(ecole, acteur, {
        anneeScol: annee,
        eleveId: String(ELEVE_ID),
        niveauCode: 'NIDO',
        typeDemande: 'INSCRIPTION',
        formule: formule.formule,
        planPaiement: 'MENSUEL',
      }),
    ).rejects.toThrow('classe');
    const engagement = await service.genererEngagementFinancier(ecole, acteur, {
      anneeScol: annee,
      eleveId: String(ELEVE_ID),
      niveauCode: 'TPS',
      typeDemande: 'INSCRIPTION',
      formule: formule.formule,
      planPaiement: 'MENSUEL',
    });
    expect(engagement?.grilleVersion).toBe(2);
    expect(
      engagement?.echeancier.find((e) => e.code === 'MOIS_JUIN'),
    ).toMatchObject({
      montantNet: 71000,
      dateEcheance: new Date('2028-06-05'),
    });
    tps.inscription = 125000;
    await service.enregistrerGrille(ecole, acteur, {
      ...dto,
      versionBase: 2,
      publier: true,
    });
    const edition = await service.editionGrille(ecole, annee);
    expect(edition.historique.map((h) => h.statut)).toEqual([
      'PUBLIEE',
      'ARCHIVEE',
      'BROUILLON',
    ]);
    expect(edition.niveaux.find((n) => n.niveau === 'TPS')?.inscription).toBe(
      125000,
    );
    expect(
      (await service.editionGrille(ecole, annee, '2')).niveaux.find(
        (n) => n.niveau === 'TPS',
      )?.inscription,
    ).toBe(135000);
    expect(
      (await engagementModel.findById(engagement?._id))?.grilleVersion,
    ).toBe(2);
  });

  it("publie la grille Ladoniso et génère l'échéancier trimestriel sans doubler juin", async () => {
    await eleveModel.create({
      _id: ELEVE_ID,
      ecoleId: ECOLE_ID,
      prenom: 'Awa',
      nom: 'Kone',
      dateNaissance: new Date('2016-01-10T00:00:00.000Z'),
      genre: 'Fille',
      parentIds: [],
    });

    await service.creerGrilleLadoniso(
      ECOLE_ID.toHexString(),
      ACTEUR_ID.toHexString(),
      { anneeScol: '2026-2027', publier: true },
    );

    const engagement = await service.genererEngagementFinancier(
      ECOLE_ID.toHexString(),
      ACTEUR_ID.toHexString(),
      {
        eleveId: ELEVE_ID.toHexString(),
        anneeScol: '2026-2027',
        typeDemande: 'REINSCRIPTION',
        niveauCode: 'CM2',
        formule: 'JOURNEE_COMPLETE_CANTINE',
        planPaiement: 'TRIMESTRIEL',
        moyenPaiementPrefere: 'ESPECES',
      },
    );

    expect(engagement).toMatchObject({
      totalBrut: 1_215_000,
      totalNet: 1_215_000,
      totalRemises: 0,
      grilleVersion: 1,
    });
    expect(engagement?.echeancier.map((ligne) => ligne.code)).toEqual([
      'DROITS_ENTREE',
      'T1',
      'T2',
      'T3',
    ]);

    const frais = await fraisModel
      .find({ engagementId: engagement?._id })
      .sort({ echeanceCode: 1 })
      .lean();
    expect(frais).toHaveLength(4);
    expect(frais.map((f) => f.echeanceCode).sort()).toEqual([
      'DROITS_ENTREE',
      'T1',
      'T2',
      'T3',
    ]);
    expect(await grilleModel.countDocuments({ statut: 'PUBLIEE' })).toBe(1);
    expect(await engagementModel.countDocuments({})).toBe(1);
  });

  it('rejette en 400 une formule tarifaire incompatible avec le niveau', async () => {
    await eleveModel.create({
      _id: ELEVE_ID,
      ecoleId: ECOLE_ID,
      prenom: 'Awa',
      nom: 'Kone',
      dateNaissance: new Date('2023-01-10T00:00:00.000Z'),
      genre: 'Fille',
      parentIds: [],
    });
    await service.creerGrilleLadoniso(
      ECOLE_ID.toHexString(),
      ACTEUR_ID.toHexString(),
      { anneeScol: '2026-2027', publier: true },
    );

    await expect(
      service.genererEngagementFinancier(
        ECOLE_ID.toHexString(),
        ACTEUR_ID.toHexString(),
        {
          eleveId: ELEVE_ID.toHexString(),
          anneeScol: '2026-2027',
          typeDemande: 'INSCRIPTION',
          niveauCode: 'PS',
          formule: 'BEBE_12_MOIS_PLUS_AVEC_CANTINE',
          planPaiement: 'MENSUEL',
        },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("rejette un payeur principal qui n'est pas rattaché à l'élève", async () => {
    const parentRattacheId = new Types.ObjectId();
    await eleveModel.create({
      _id: ELEVE_ID,
      ecoleId: ECOLE_ID,
      prenom: 'Awa',
      nom: 'Kone',
      dateNaissance: new Date('2023-01-10T00:00:00.000Z'),
      genre: 'Fille',
      parentIds: [parentRattacheId],
    });
    await service.creerGrilleLadoniso(
      ECOLE_ID.toHexString(),
      ACTEUR_ID.toHexString(),
      { anneeScol: '2026-2027', publier: true },
    );

    await expect(
      service.genererEngagementFinancier(
        ECOLE_ID.toHexString(),
        ACTEUR_ID.toHexString(),
        {
          eleveId: ELEVE_ID.toHexString(),
          anneeScol: '2026-2027',
          typeDemande: 'INSCRIPTION',
          niveauCode: 'PS',
          formule: 'MATERNELLE_MI_TEMPS',
          planPaiement: 'MENSUEL',
          payeurPrincipalId: new Types.ObjectId().toHexString(),
        },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(await engagementModel.countDocuments({})).toBe(0);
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
