import { InscriptionsService } from './inscriptions.service';
import { DossierFamillePrefillService } from './dossier-famille-prefill.service';
import { FinancesDossierService } from './finances-dossier.service';
/**
 * Test d'intégration — dossiers de scolarité contre une VRAIE base MongoDB.
 *
 * Les tests unitaires (`dossiers.service.spec.ts`) mockent tous les modèles
 * Mongoose. Ils valident la logique appelée, mais ne peuvent PAS exercer :
 *  - les index uniques `(ecoleId, numeroDossier)` et l'index partiel
 *    `(ecoleId, idempotencyKey)` ;
 *  - le compteur atomique de numérotation sous concurrence.
 *
 * Or c'est exactement là que se jouent les courses que le code prétend
 * fermer : un mock renvoie toujours ce qu'on lui a dit de renvoyer, il ne
 * peut pas perdre une course. D'où ce test.
 */
import mongoose, { Model, Types } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { DossiersService } from './dossiers.service';
import {
  DossierScolarite,
  DossierScolariteDocument,
  DossierScolariteSchema,
} from './dossier-scolarite.schema';
import {
  CampagneInscription,
  CampagneInscriptionDocument,
  CampagneInscriptionSchema,
} from './campagne-inscription.schema';
import {
  Counter,
  CounterDocument,
  CounterSchema,
} from '../frais/counter.schema';
import { FraisService } from '../frais/frais.service';
import {
  Paiement,
  PaiementDocument,
  PaiementSchema,
} from '../frais/paiement.schema';
import { Frais, FraisDocument, FraisSchema } from '../frais/frais.schema';
import { Eleve, EleveDocument, EleveSchema } from '../eleves/eleve.schema';
import { User, UserDocument, UserSchema } from '../auth/user.schema';
import { ComptesParentsService } from './comptes-parents.service';
import { NotificationsFamilleService } from './notifications-famille.service';
import { NotificationRulesService } from '../notifications/notification-rules.service';
import { CompletudeService } from '../completude/completude.service';
import { School, SchoolDocument, SchoolSchema } from '../schools/school.schema';
import {
  Section,
  SectionDocument,
  SectionSchema,
} from '../sections/section.schema';
import {
  PieceJustificative,
  PieceJustificativeDocument,
  PieceJustificativeSchema,
} from './piece-justificative.schema';
import { PiecesService } from './pieces.service';
import {
  Consentement,
  ConsentementDocument,
  ConsentementSchema,
} from '../consentements/consentement.schema';
import {
  DocumentEcole,
  DocumentEcoleDocument,
  DocumentEcoleSchema,
} from '../consentements/document-ecole.schema';
import { RegistreConsentementsService } from '../consentements/registre-consentements.service';
import { CryptoService } from '../crypto/crypto.service';
import { FamilleService } from '../famille/famille.service';

describe('DossiersService — intégration MongoDB', () => {
  jest.setTimeout(90_000);

  let replSet: MongoMemoryReplSet;
  let service: DossiersService;
  let crypto: CryptoService;
  let completudeService: CompletudeService;
  let dossierModel: Model<DossierScolariteDocument>;
  let campagneModel: Model<CampagneInscriptionDocument>;
  let eleveModel: Model<EleveDocument>;
  let schoolModel: Model<SchoolDocument>;
  let sectionModel: Model<SectionDocument>;
  let pieceModel: Model<PieceJustificativeDocument>;
  let pieces: PiecesService;
  let consentementModel: Model<ConsentementDocument>;
  let documentEcoleModel: Model<DocumentEcoleDocument>;
  let consentements: RegistreConsentementsService;
  let userModel: Model<UserDocument>;
  let fraisModel: Model<FraisDocument>;
  let paiementModel: Model<PaiementDocument>;
  let registre: FraisService;

  /**
   * MinIO n'a rien à faire dans un test d'index : le stockage est remplacé
   * par un double en mémoire, ce qui laisse s'exercer ce qui nous intéresse
   * — l'unicité des pièces et le report d'une année sur l'autre.
   */
  const stockage = {
    objets: new Map<string, Buffer>(),
    uploadFile: jest.fn(async (chemin: string, buffer: Buffer) => {
      stockage.objets.set(chemin, buffer);
      return chemin;
    }),
    getSignedUrl: jest.fn(async (chemin: string) => `https://minio/${chemin}`),
    deletePhoto: jest.fn(async (chemin: string) => {
      stockage.objets.delete(chemin);
    }),
  };

  const ECOLE_A = new Types.ObjectId();
  const ECOLE_B = new Types.ObjectId();

  const notificationRules = { dispatch: jest.fn(async () => undefined) };

  /**
   * Frontière financière de cette suite.
   *
   * Cette suite teste DossiersService avec une vraie base Mongo, mais pas les
   * internals de FraisService. Le double reproduit les effets observables :
   * affichage du barème campagne avant inscription, préflight financier,
   * création d'une vraie ligne Frais et imputation du premier versement.
   */
  let tarifFinancierActif: number | null = null;
  const engagementVersFrais = new Map<string, Types.ObjectId>();

  const fraisService = {
    enregistrerPaiementInterne: (
      ...args: Parameters<FraisService['enregistrerPaiementInterne']>
    ) => registre.enregistrerPaiementInterne(...args),
    getDroitEntreeAttendu: jest.fn(async () =>
      tarifFinancierActif == null
        ? null
        : {
            montant: tarifFinancierActif,
            libelle: "Droits d'entrée — test d'intégration",
          },
    ),
    genererEngagementFinancier: jest.fn(
      async (
        ecoleId: string,
        _acteur: string,
        dto: {
          eleveId: string;
          anneeScol: string;
          typeDemande: 'INSCRIPTION' | 'REINSCRIPTION';
        },
      ) => {
        const montant = tarifFinancierActif ?? 120_000;
        const engagementId = new Types.ObjectId();
        const frais = await fraisModel.create({
          ecoleId: new Types.ObjectId(ecoleId),
          eleveId: new Types.ObjectId(dto.eleveId),
          libelle: "Droits d'entrée",
          type: 'INSCRIPTION',
          montantDu: montant,
          montantPaye: 0,
          statut: 'IMPAYE',
          anneeScol: dto.anneeScol,
          dateEcheance: null,
          engagementId,
          echeanceCode: 'DROITS_ENTREE',
          planPaiement: 'MENSUEL',
          source: 'ENGAGEMENT_FINANCIER',
        });
        engagementVersFrais.set(engagementId.toString(), frais._id);
        return {
          _id: engagementId,
          eleveId: new Types.ObjectId(dto.eleveId),
          echeancier: [
            {
              code: 'DROITS_ENTREE',
              fraisId: frais._id,
              montantNet: montant,
            },
          ],
        };
      },
    ),
    imputerPremierVersementEngagement: jest.fn(
      async (
        _ecoleId: string,
        _acteur: string,
        engagementId: string,
        montantVerse: number,
      ) => {
        const fraisId = engagementVersFrais.get(engagementId);
        if (!fraisId) return { impute: 0, creditDisponible: montantVerse };
        const frais = await fraisModel.findById(fraisId);
        if (!frais) return { impute: 0, creditDisponible: montantVerse };

        const reste = Math.max(0, frais.montantDu - frais.montantPaye);
        const impute = Math.min(reste, montantVerse);
        frais.montantPaye += impute;
        frais.statut =
          frais.montantPaye >= frais.montantDu ? 'SOLDE' : 'PARTIEL';
        await frais.save();

        return {
          impute,
          creditDisponible: Math.max(0, montantVerse - impute),
        };
      },
    ),
  };

  /**
   * Rend un dossier complet, comme le ferait la direction en validant chaque
   * pièce. Raccourci assumé : ces tests portent sur l'inscription, pas sur le
   * parcours documentaire — qui a ses propres tests, plus haut.
   */
  /**
   * Mène l'entretien de présentation, prérequis bloquant de l'inscription.
   * Passe par le VRAI service : c'est lui qui écrit consentements, santé et
   * engagement sur le dossier.
   */
  async function menerEntretien(
    dossierId: string,
    overrides: Record<string, unknown> = {},
  ) {
    const dossier = await dossierModel.findById(dossierId).lean();
    const campagne = dossier
      ? await campagneModel
          .findOne({
            ecoleId: dossier.ecoleId,
            anneeScol: dossier.anneeScol,
          })
          .lean()
      : null;
    const montantCampagne =
      dossier && campagne?.fraisInscription
        ? campagne.fraisInscription[dossier.typeDemande]
        : null;

    tarifFinancierActif =
      typeof montantCampagne === 'number' && montantCampagne > 0
        ? montantCampagne
        : 120_000;

    await service.enregistrerEntretien(
      ECOLE_A.toString(),
      dossierId,
      'dir@l.ml',
      {
        droitImage: true,
        initiationIslamique: false,
        activitesSorties: true,
        retraitParPersonnesAutorisees: true,
        reglementInterieurAccepte: true,
        vaccinationsAJour: true,
        autorisationDoliprane: true,
        modePaiement: 'mensuel',
        engagementAccepte: true,
        valide: true,
        ...overrides,
      } as never,
    );
  }

  async function preparerAdmission(
    id: string,
    entretien: Record<string, unknown> = {},
  ) {
    await menerEntretien(id, entretien);
    await service.enregistrerVersement(
      String(ECOLE_A),
      id,
      { montant: 10000, moyen: 'especes' },
      'direction',
    );
  }

  async function validerToutesLesPieces(dossierId: string) {
    await pieceModel.updateMany(
      { dossierId: new Types.ObjectId(dossierId) },
      { statut: 'VALIDEE' },
    );
  }

  /**
   * Envoi simulé. Ce qu'on éprouve ici, ce n'est pas nodemailer : c'est que
   * la bonne adresse soit résolue (elle est chiffrée en base), au bon moment,
   * et que la trace suive.
   */
  const mail = {
    sendDossierRecu: jest.fn(async () => undefined),
    sendDossierEnInstruction: jest.fn(async () => undefined),
    sendDossierPiecesManquantes: jest.fn(async () => undefined),
    sendDossierAccepte: jest.fn(async () => undefined),
    sendDossierListeAttente: jest.fn(async () => undefined),
    sendDossierRefuse: jest.fn(async () => undefined),
    sendDossierAnnule: jest.fn(async () => undefined),
    sendDossierInscrit: jest.fn(async () => undefined),
    sendDossierRelancePaiement: jest.fn(async () => undefined),
    sendIdentifiantsParent: jest.fn(async () => undefined),
  };
  let notificationsFamille: NotificationsFamilleService;

  /**
   * Notifications réellement créées.
   *
   * Le service de règles est le VRAI : lui seul sait qu'un type d'événement
   * ne vise pas forcément l'audience qu'on lui passe. Un double aurait laissé
   * passer une règle qui ne cible personne — c'est précisément l'erreur
   * commise ici une première fois, invisible avec un mock complaisant.
   */
  const notificationsCreees = {
    create: jest.fn(async (n: Record<string, unknown>) => n),
  };

  /**
   * Dossier de Petite Section. Le niveau n'y figure PAS : il est déduit de
   * la date de naissance (2023 → PS à la rentrée 2026), et c'est justement
   * ce que le service doit calculer.
   */
  function dossierPS(overrides: Record<string, unknown> = {}) {
    return {
      niveauDemande: 'PS',
      formuleHoraire: 'demi_journee_sans_cantine',
      enfant: {
        prenom: 'Awa',
        nom: 'Coulibaly',
        dateNaissance: '2023-04-12',
        genre: 'Fille',
        villeNaissance: 'Bamako',
        paysNaissance: 'Mali',
        nationalite: 'Malienne',
      },
      parents: {
        pere: {
          prenom: 'Adama',
          nom: 'Coulibaly',
          telephone: '+22370000001',
        },
        mere: { prenom: 'Mariam', nom: 'Traoré', telephone: '+22370000002' },
      },
      // Facultatif : quand une personne est renseignée avec identité et numéro,
      // elle sera autorisée au retrait sur la fiche élève.
      contactsUrgence: [
        { nomComplet: 'Salif Keïta', lien: 'Oncle', telephone: '+22370000010' },
      ],
      autorisations: {
        droitImage: true,
        reglementInterieurAccepte: true,
        vaccinationsAJour: true,
        autorisationUrgenceDoliprane: true,
      },
      financier: {
        modePaiement: 'mensuel',
        engagementAccepte: true,
      },
      ...overrides,
    } as never;
  }

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(replSet.getUri(), { dbName: 'dossiers-int-test' });

    dossierModel = mongoose.model<DossierScolariteDocument>(
      DossierScolarite.name,
      DossierScolariteSchema,
    );
    campagneModel = mongoose.model<CampagneInscriptionDocument>(
      CampagneInscription.name,
      CampagneInscriptionSchema,
    );
    const counterModel = mongoose.model<CounterDocument>(
      Counter.name,
      CounterSchema,
    );
    fraisModel = mongoose.model<FraisDocument>(Frais.name, FraisSchema);
    eleveModel = mongoose.model<EleveDocument>(Eleve.name, EleveSchema);
    userModel = mongoose.model<UserDocument>(User.name, UserSchema);
    schoolModel = mongoose.model<SchoolDocument>(School.name, SchoolSchema);
    sectionModel = mongoose.model<SectionDocument>(Section.name, SectionSchema);
    pieceModel = mongoose.model<PieceJustificativeDocument>(
      PieceJustificative.name,
      PieceJustificativeSchema,
    );
    consentementModel = mongoose.model<ConsentementDocument>(
      Consentement.name,
      ConsentementSchema,
    );
    documentEcoleModel = mongoose.model<DocumentEcoleDocument>(
      DocumentEcole.name,
      DocumentEcoleSchema,
    );

    // Les index ne sont pas construits tout seuls sur une base neuve : sans
    // cet appel, les tests d'unicité passeraient « au vert » sans rien
    // vérifier du tout.
    await Promise.all([
      dossierModel.syncIndexes(),
      campagneModel.syncIndexes(),
      pieceModel.syncIndexes(),
      consentementModel.syncIndexes(),
      documentEcoleModel.syncIndexes(),
      userModel.syncIndexes(),
    ]);

    crypto = new CryptoService({
      getOrThrow: () => 'a'.repeat(64),
    } as never);

    // Construit avant PiecesService, qui s'en sert pour prévenir la famille
    // quand la complétude des pièces fait basculer le dossier.
    notificationsFamille = new NotificationsFamilleService(
      dossierModel,
      schoolModel,
      mail as never,
      crypto,
      new NotificationRulesService(notificationsCreees as never),
      stockage as never,
    );

    pieces = new PiecesService(
      pieceModel,
      dossierModel,
      campagneModel,
      schoolModel,
      stockage as never,
      notificationsFamille,
    );

    consentements = new RegistreConsentementsService(
      consentementModel,
      documentEcoleModel,
      eleveModel,
      stockage as never,
    );

    paiementModel = mongoose.model<PaiementDocument>(
      Paiement.name,
      PaiementSchema,
    );
    registre = new FraisService(
      fraisModel,
      paiementModel,
      counterModel,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      eleveModel,
      schoolModel,
      sectionModel,
      mongoose.connection,
      {} as never,
      campagneModel,
    );
    service = new DossiersService(
      dossierModel,
      campagneModel,
      eleveModel,
      // Collection réelle mais vide : aucun destinataire de notification,
      // et le provisionnement des comptes parents s'exécute pour de vrai.
      userModel,
      sectionModel,
      schoolModel,
      counterModel,
      crypto,
      pieces,
      consentements,
      notificationRules as never,
      new ComptesParentsService(userModel, eleveModel),
      notificationsFamille,
      // Le VRAI service : on veut vérifier que le score est réellement écrit
      // sur la fiche au moment de l'inscription.
      (completudeService = new CompletudeService(
        eleveModel,
        sectionModel,
        pieceModel,
        dossierModel,
        fraisService as never,
      )),
      stockage as never,
      new FinancesDossierService(
        fraisModel,
        campagneModel,
        fraisService as never,
      ),
    );
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await replSet.stop();
  });

  beforeEach(async () => {
    await Promise.all([
      dossierModel.deleteMany({}),
      campagneModel.deleteMany({}),
      eleveModel.deleteMany({}),
      schoolModel.deleteMany({}),
      sectionModel.deleteMany({}),
      pieceModel.deleteMany({}),
      consentementModel.deleteMany({}),
      documentEcoleModel.deleteMany({}),
      userModel.deleteMany({}),
      paiementModel.deleteMany({}),
      fraisModel.deleteMany({}),
      mongoose.connection.collection('counters').deleteMany({}),
    ]);
    stockage.objets.clear();
    tarifFinancierActif = null;
    engagementVersFrais.clear();
    jest.clearAllMocks();

    await schoolModel.create([
      {
        _id: ECOLE_A,
        nom: 'Ladonisô',
        slug: 'ladoniso',
    typeEtablissement: 'maternelle_primaire',
        ville: 'Bamako',
        adminEmail: 'a@ladoniso.ml',
        anneeScolaireActive: '2026-2027',
      },
      {
        _id: ECOLE_B,
        nom: 'Autre école',
        slug: 'autre-ecole',
        ville: 'Bamako',
        adminEmail: 'b@autre.ml',
      },
    ]);
    await campagneModel.create([
      { ecoleId: ECOLE_A, anneeScol: '2026-2027', ouverte: true },
      { ecoleId: ECOLE_B, anneeScol: '2026-2027', ouverte: true },
    ]);
  });

  describe('Rentrée automatique', () => {
    const anneeScol = '2026-2027';
    const ecoleId = ECOLE_A;
    const lancement = () => service.rentree(String(ecoleId), anneeScol, 'direction');

    it('répartit 180 élèves sur une rentrée primaire avec deux CE1 de capacités différentes', async () => {
      await schoolModel.updateOne({ _id: ecoleId }, { $unset: { cpEnDeuxAns: 1 } });
      const effectifs = { TPS: 12, PS: 14, MS: 17, GS: 17, CP1: 22, CP2: 21, CE1: 18, CE2: 22, CM1: 19, CM2: 18 };
      for (const [niveau, nombre] of Object.entries(effectifs)) {
        const classe = { ecoleId, niveau, nom: niveau + ' A', capacite: 30 };
        const ancienne = await sectionModel.create({ ...classe, anneeScol: '2025-2026' });
        await sectionModel.create({ ...classe, anneeScol });
        await eleveModel.collection.insertMany(Array.from({ length: nombre }, () => ({
          ecoleId, sectionId: ancienne._id, actif: true,
        })));
      }
      await sectionModel.create({ ecoleId, anneeScol, niveau: 'CE1', nom: 'CE1 B', capacite: 25 });
      expect(await lancement()).toMatchObject({ promus: 162, aVerifier: 18, creees: [] });
      const repartition: Record<string, number> = {};
      for (const c of await sectionModel.find({ ecoleId, anneeScol })) {
        repartition[c.nom] = await eleveModel.countDocuments({ ecoleId, sectionId: c._id, actif: true });
      }
      expect(repartition).toEqual({
        'TPS A': 0, 'PS A': 12, 'MS A': 14, 'GS A': 17, 'CP1 A': 17, 'CP2 A': 22,
        'CE1 A': 11, 'CE1 B': 10, 'CE2 A': 18, 'CM1 A': 22, 'CM2 A': 19,
      });
    });

    it('retrouve la classe après clôture et garde les élèves déjà inactifs archivés', async () => {
      const annee = '2025-2026';
      const source = await sectionModel.create({ ecoleId, nom: 'MS A', niveau: 'MS', anneeScol: annee });
      await eleveModel.collection.insertMany([true, false].map(actif => ({ ecoleId, sectionId: source._id, actif })));
      const cloture = new InscriptionsService(
        eleveModel, sectionModel, schoolModel, undefined as never, undefined as never,
        { assertAnneeCloturable: jest.fn(), basculerApresCloture: jest.fn().mockResolvedValue({ anneeActivee: anneeScol }) } as never,
        undefined as never, undefined as never,
      );
      await cloture.clotureAnnee(String(ecoleId), { anneeScol: annee });
      expect(await eleveModel.countDocuments({ sectionAvantCloture: source._id })).toBe(1);
      expect(await lancement()).toMatchObject({ promus: 1, creees: ['GS A'] });
      const gs = await sectionModel.findOne({ ecoleId, anneeScol, nom: 'GS A' }).orFail();
      expect(gs.localId).toBeDefined();
      expect(await sectionModel.db.collection('facilities').findOne({ _id: gs.localId!, ecoleId }))
        .toMatchObject({ nom: 'Salle GS A', aCompleter: true, actif: true });
      expect(await eleveModel.countDocuments({ ecoleId, actif: false })).toBe(1);
    });

    it('répartit les anciens CE1, crée CE2 C, admet un dossier validé et ne double pas la rentrée', async () => {
      const origine = await sectionModel.create({
        ecoleId, nom: 'CE1 A', niveau: 'CE1', anneeScol: '2025-2026',
      });
      const a = await sectionModel.create({ ecoleId, anneeScol, niveau: 'CE2', nom: 'CE2 A', capacite: 2 });
      const b = await sectionModel.create({ ecoleId, anneeScol, niveau: 'CE2', nom: 'CE2 B', capacite: 3 });
      await eleveModel.collection.insertMany([
        { ecoleId, actif: true, sectionId: a._id },
        { ecoleId, actif: false, sectionAvantCloture: origine._id },
        ...Array.from({ length: 4 }, () => ({ ecoleId, actif: true, sectionId: origine._id })),
        { ecoleId: ECOLE_B, actif: true, sectionId: origine._id },
      ]);
      const depot = await service.deposer('ladoniso', dossierPS());
      await service.changerStatut(String(ecoleId), depot.id, 'EN_INSTRUCTION', 'direction');
      await service.changerStatut(String(ecoleId), depot.id, 'ACCEPTE_SOUS_RESERVE_PAIEMENT', 'direction');
      await validerToutesLesPieces(depot.id);
      await preparerAdmission(depot.id);
      const bilan = await lancement();
      expect(bilan).toMatchObject({ promus: 5, admissions: 1, creees: ['PS A', 'CE2 C'], dossiersBloques: 0 });
      const c = await sectionModel.findOne({ ecoleId, anneeScol, nom: 'CE2 C' }).orFail();
      const effectifs = await Promise.all([a, b, c].map(s => eleveModel.countDocuments({ ecoleId, sectionId: s._id, actif: true })));
      expect(effectifs).toEqual([2, 3, 1]);
      expect(c.capacite).toBe(2);
      expect(await dossierModel.findById(depot.id)).toMatchObject({ statut: 'INSCRIT' });
      expect(await eleveModel.countDocuments({ ecoleId: ECOLE_B, sectionId: origine._id })).toBe(1);
      expect(await lancement()).toMatchObject({ promus: 0, admissions: 0, creees: [] });
    });

    it('respecte les dossiers en attente, les fins de cycle et l’année active', async () => {
      const source = await sectionModel.create({ ecoleId, nom: 'CP1 A', niveau: 'CP1', anneeScol: '2025-2026' });
      const fin = await sectionModel.create({ ecoleId, nom: 'CM2 A', niveau: 'CM2', anneeScol: '2025-2026' });
      const attente = new Types.ObjectId();
      await eleveModel.collection.insertMany([
        { _id: attente, ecoleId, actif: true, sectionId: source._id },
        { ecoleId, actif: true, sectionId: source._id },
        { ecoleId, actif: true, sectionId: fin._id },
      ]);
      const depot = await service.deposer('ladoniso', dossierPS());
      await dossierModel.updateOne({ _id: depot.id }, { $set: { eleveReinscriptionId: attente } });
      await expect(service.rentree(String(ecoleId), '2025-2026', 'direction')).rejects.toThrow();
      expect(await lancement()).toMatchObject({ promus: 1, aVerifier: 2, creees: ['CP2 A'] });
      expect(String((await eleveModel.findById(attente))?.sectionId)).toBe(String(source._id));
    });
  });

  it('bascule les dépôts vers une année antérieure sans toucher aux autres écoles ni aux réglages', async () => {
    const ecole = String(ECOLE_A);
    await service.definirCampagne(ecole, '2027-2028', {ouverte:true,typesDemandeOuverts:['REINSCRIPTION'],fraisInscription:{REINSCRIPTION:25000}});
    expect((await service.campagnePublique('ladoniso')).anneeScol).toBe('2027-2028');
    await service.definirCampagne(ecole, '2026-2027', {ouverte:true});
    expect((await service.campagnePublique('ladoniso')).anneeScol).toBe('2026-2027');
    expect((await service.campagnes(ecole)).find(c=>c.anneeScol==='2027-2028')).toMatchObject({
      ouverte:false, typesDemandeOuverts:['REINSCRIPTION'], fraisInscription:{REINSCRIPTION:25000},
    });
    await service.definirCampagne(ecole,'2027-2028',{ouverte:false});
    expect((await service.deposer('ladoniso',dossierPS())).anneeScol).toBe('2026-2027');
    expect((await service.campagnePublique('autre-ecole')).anneeScol).toBe('2026-2027');
  });

  it('annule une bascule invalide et sérialise deux ouvertures concurrentes', async () => {
    const ecole = String(ECOLE_A);
    await expect(service.definirCampagne(ecole,'2027-2028',{ouverte:true,typesDemandeOuverts:['INVALIDE' as never]})).rejects.toThrow();
    expect((await service.campagnePublique('ladoniso')).anneeScol).toBe('2026-2027');
    await service.definirCampagne(ecole,'2026-2027',{ouverte:false});
    await Promise.all(['2027-2028','2026-2027'].map(annee=>service.definirCampagne(ecole,annee,{ouverte:true})));
    expect((await service.campagnes(ecole)).filter(c=>c.ouverte)).toHaveLength(1);
  });

  // ── Numérotation ───────────────────────────────────────────────────────

  it('numérote sans trou et sans collision sous dépôts séquentiels', async () => {
    const numeros: string[] = [];
    for (let i = 0; i < 5; i++) {
      const res = await service.deposer('ladoniso', dossierPS());
      numeros.push(res.numeroDossier);
    }
    expect(numeros).toEqual([
      'INS-2026-00001',
      'INS-2026-00002',
      'INS-2026-00003',
      'INS-2026-00004',
      'INS-2026-00005',
    ]);
  });

  it('deux écoles émettent chacune leur INS-2026-00001', async () => {
    const a = await service.deposer('ladoniso', dossierPS());
    const b = await service.deposer('autre-ecole', dossierPS());

    expect(a.numeroDossier).toBe('INS-2026-00001');
    expect(b.numeroDossier).toBe('INS-2026-00001');
    // C'est précisément ce qu'un index unique GLOBAL casserait — l'incident
    // déjà rencontré sur `numeroRecu`.
    expect(await dossierModel.countDocuments({})).toBe(2);
  });

  it('ne réémet jamais deux fois le même numéro sous concurrence', async () => {
    const resultats = await Promise.all(
      Array.from({ length: 10 }, () =>
        service.deposer('ladoniso', dossierPS()),
      ),
    );
    const numeros = resultats.map((r) => r.numeroDossier);
    expect(new Set(numeros).size).toBe(10);
    expect(await dossierModel.countDocuments({})).toBe(10);
  });

  // ── Idempotence ────────────────────────────────────────────────────────

  it('deux dépôts concurrents avec la même clé ne créent qu’un dossier', async () => {
    const dto = dossierPS({ idempotencyKey: 'reprise-reseau-42' });

    const resultats = await Promise.allSettled([
      service.deposer('ladoniso', dto),
      service.deposer('ladoniso', dto),
      service.deposer('ladoniso', dto),
    ]);

    const reussis = resultats.filter((r) => r.status === 'fulfilled');
    expect(reussis).toHaveLength(3);
    // Un seul document, et tout le monde reçoit le même numéro.
    expect(await dossierModel.countDocuments({})).toBe(1);
    const numeros = new Set(
      reussis.map(
        (r) =>
          (r as PromiseFulfilledResult<{ numeroDossier: string }>).value
            .numeroDossier,
      ),
    );
    expect(numeros.size).toBe(1);
  });

  it('enregistre une terminale exclusivement dans le lycée qui ouvre ce niveau', async () => {
    await schoolModel.updateOne({ _id: ECOLE_B }, {
      $set: { typeEtablissement: 'lycee', cycles: ['lycee'] },
    });
    await service.definirCampagne(String(ECOLE_B), '2026-2027', { niveauxOuverts: ['Tle'] });
    const dto = dossierPS({ niveauDemande: 'Tle' });
    dto.enfant.dateNaissance = '2009-04-12';
    await expect(service.deposer('ladoniso', dto)).rejects.toThrow(/pas ouvert/);
    const depot = await service.deposer('autre-ecole', dto);
    expect(await dossierModel.findById(depot.id).lean()).toMatchObject({
      ecoleId: ECOLE_B, categorie: 'LYCEE', niveauDemande: 'Tle',
    });
  });

  it('la même clé dans deux écoles reste deux dossiers distincts', async () => {
    const dto = dossierPS({ idempotencyKey: 'meme-cle' });
    await service.deposer('ladoniso', dto);
    await service.deposer('autre-ecole', dto);

    expect(await dossierModel.countDocuments({})).toBe(2);
  });

  // ── Chiffrement réellement écrit en base ───────────────────────────────

  it('n’écrit aucune donnée sensible en clair dans la collection', async () => {
    await service.deposer('ladoniso', dossierPS());

    const brut = await mongoose.connection
      .collection('dossiers_scolarite')
      .findOne({});
    const json = JSON.stringify(brut);

    expect(json).not.toContain('+22370000002');
    // Ce qui doit rester requêtable l'est.
    expect(json).toContain('Awa');
    expect(json).toContain('Coulibaly');
    expect(brut!.categorie).toBe('MATERNELLE');
    expect(brut!.autorisations.vaccinationsAJour).toBe(true);
  });

  /**
   * Le dossier ne collecte plus de donnée de santé : il n'y a donc plus rien
   * à chiffrer de ce côté, et un champ médical envoyé par un client bricolé
   * ne doit surtout pas se retrouver stocké en clair.
   */
  it('ignore tout bloc médical envoyé par un client hors formulaire', async () => {
    await service.deposer(
      'ladoniso',
      dossierPS({ medical: { allergies: 'Arachide' } }),
    );

    const brut = await mongoose.connection
      .collection('dossiers_scolarite')
      .findOne({});
    expect(JSON.stringify(brut)).not.toContain('Arachide');
    expect(brut!.medical).toBeUndefined();
  });

  it('filtre et compte sans jamais déchiffrer', async () => {
    await service.deposer('ladoniso', dossierPS());
    await service.deposer(
      'ladoniso',
      dossierPS({
        enfant: {
          prenom: 'Moussa',
          nom: 'Traoré',
          dateNaissance: '2019-04-12',
          genre: 'Garçon',
          villeNaissance: 'Bamako',
          paysNaissance: 'Mali',
          nationalite: 'Malienne',
        },
      }),
    );

    const liste = await service.lister(ECOLE_A.toHexString(), {
      anneeScol: '2026-2027',
    });
    expect(liste.total).toBe(2);
    expect(liste.compteurs.SOUMIS).toBe(2);
    // Même année, même école et deux types de demande dans deux statuts.
    await dossierModel.updateOne(
      { _id: liste.items[0]._id },
      { $set: { typeDemande: 'REINSCRIPTION', statut: 'LISTE_ATTENTE' } },
    );
    for (const statut of [undefined, 'SOUMIS'] as const) {
      const choix = await service.lister(ECOLE_A.toHexString(), {
        anneeScol: '2026-2027', typeDemande: 'REINSCRIPTION', statut,
      });
      expect(choix.total).toBe(statut ? 0 : 1);
      expect(choix.compteurs).toEqual({ LISTE_ATTENTE: 1 });
    }
    const premiers = await service.lister(ECOLE_A.toHexString(), {
      anneeScol: '2026-2027', typeDemande: 'INSCRIPTION',
    });
    expect(premiers.compteurs).toEqual({ SOUMIS: 1 });
    // La projection de liste ne doit exposer ni consentements ni coordonnées.
    const json = JSON.stringify(liste.items);
    expect(json).not.toContain('autorisations');
    expect(json).not.toContain('responsables');
  });

  // ── Cloisonnement ──────────────────────────────────────────────────────

  it('une école ne voit ni ne modifie le dossier d’une autre', async () => {
    const depot = await service.deposer('ladoniso', dossierPS());

    await expect(
      service.detail(ECOLE_B.toHexString(), depot.id),
    ).rejects.toThrow(/introuvable/);
    await expect(
      service.changerStatut(
        ECOLE_B.toHexString(),
        depot.id,
        'REFUSE',
        'intrus@autre.ml',
      ),
    ).rejects.toThrow(/introuvable/);

    const liste = await service.lister(ECOLE_B.toHexString(), {});
    expect(liste.total).toBe(0);

    // Le dossier de l'école A est resté intact.
    const inchange = await dossierModel.findById(depot.id).lean();
    expect(inchange!.statut).toBe('SOUMIS');
  });

  // ── Machine à états persistée ──────────────────────────────────────────

  it('persiste les transitions et refuse celles qui ne sont pas déclarées', async () => {
    const depot = await service.deposer('ladoniso', dossierPS());
    const ecole = ECOLE_A.toHexString();

    await service.changerStatut(ecole, depot.id, 'EN_INSTRUCTION', 'dir@l.ml');
    await service.changerStatut(
      ecole,
      depot.id,
      'PIECES_MANQUANTES',
      'dir@l.ml',
      'Extrait de naissance manquant',
    );

    const apres = await dossierModel.findById(depot.id).lean();
    expect(apres!.statut).toBe('PIECES_MANQUANTES');
    // Historique cumulatif : dépôt + 2 transitions.
    expect(apres!.historique).toHaveLength(3);
    expect(apres!.historique[2]).toMatchObject({
      de: 'EN_INSTRUCTION',
      vers: 'PIECES_MANQUANTES',
      par: 'dir@l.ml',
      motif: 'Extrait de naissance manquant',
    });

    await service.changerStatut(ecole, depot.id, 'REFUSE', 'dir@l.ml');
    await expect(
      service.changerStatut(ecole, depot.id, 'EN_INSTRUCTION', 'dir@l.ml'),
    ).rejects.toThrow(/Transition interdite/);

    const final = await dossierModel.findById(depot.id).lean();
    expect(final!.statut).toBe('REFUSE');
  });

  // ── Inscription effective ──────────────────────────────────────────────

  it('refuse une admission hors année active avant toute affectation, même avec dérogation', async () => {
    const depot = await service.deposer('ladoniso', dossierPS());
    const ecole = String(ECOLE_A);
    await service.changerStatut(ecole, depot.id, 'EN_INSTRUCTION', 'dir@l.ml');
    await service.changerStatut(
      ecole,
      depot.id,
      'ACCEPTE_SOUS_RESERVE_PAIEMENT',
      'dir@l.ml',
    );
    await schoolModel.updateOne(
      { _id: ECOLE_A },
      { anneeScolaireActive: '2027-2028' },
    );
    expect((await service.detail(ecole, depot.id)).anneeScolaireActive).toBe(
      '2027-2028',
    );
    await expect(
      service.inscrireDepuisDossier(
        ecole,
        depot.id,
        'dir@l.ml',
        undefined,
        undefined,
        true,
      ),
    ).rejects.toMatchObject({ response: { code: 'ANNEE_SCOLAIRE_INACTIVE' } });
    expect((await dossierModel.findById(depot.id))?.statut).toBe(
      'ACCEPTE_SOUS_RESERVE_PAIEMENT',
    );
  });

  it('crée la fiche élève, l’affecte et reporte les consentements', async () => {
    const section = await sectionModel.create({
      ecoleId: ECOLE_A,
      nom: 'PS A',
      niveau: 'PS',
      capacite: 25,
      anneeScol: '2026-2027',
      active: true,
    });
    const depot = await service.deposer(
      'ladoniso',
      dossierPS({
        contactsUrgence: [
          {
            nomComplet: 'Salif Keïta',
            lien: 'Oncle',
            telephone: '+22370000010',
          },
        ],
      }),
    );
    const ecole = ECOLE_A.toHexString();
    await service.changerStatut(ecole, depot.id, 'EN_INSTRUCTION', 'dir@l.ml');
    await service.changerStatut(
      ecole,
      depot.id,
      'ACCEPTE_SOUS_RESERVE_PAIEMENT',
      'dir@l.ml',
    );

    await validerToutesLesPieces(depot.id);
    await preparerAdmission(depot.id);
    const res = await service.inscrireDepuisDossier(
      ecole,
      depot.id,
      'dir@l.ml',
    );

    expect(res.sectionNom).toBe('PS A');
    const eleve = await eleveModel.findById(res.eleveId).lean();
    expect(eleve!.prenom).toBe('Awa');
    expect(eleve!.nom).toBe('Coulibaly');
    expect(eleve!.sectionId!.toString()).toBe(section._id.toString());
    // Le contact d'urgence redevient lisible côté fiche élève.
    expect(eleve!.contactsUrgence[0].telephone).toBe('+22370000010');
    // Le dossier n'écrit plus que les deux consentements qu'il collecte.
    expect(eleve!.sante!.vaccinationsAJour).toBe(true);
    expect(eleve!.sante!.seuilTemperatureDoliprane).toBe(38.5);
    expect(eleve!.sante!.allergies).toBeNull();

    const dossier = await dossierModel.findById(depot.id).lean();
    expect(dossier!.statut).toBe('INSCRIT');
  });

  /**
   * Régression : le dossier ne porte plus de fiche médicale. S'il continuait
   * à remplacer le sous-document `sante` en bloc, la réinscription écraserait
   * chaque année les allergies, pathologies et traitements que l'équipe a
   * saisis en cours d'année — avec des `null`, et sans que personne ne l'ait
   * demandé.
   */
  it('n’efface pas la santé saisie par l’équipe lors d’une réinscription', async () => {
    const section = await sectionModel.create({
      ecoleId: ECOLE_A,
      nom: 'PS A',
      niveau: 'PS',
      capacite: 25,
      anneeScol: '2026-2027',
      active: true,
    });
    const eleve = await eleveModel.create({
      ecoleId: ECOLE_A,
      prenom: 'Awa',
      nom: 'Coulibaly',
      dateNaissance: new Date('2023-04-12'),
      genre: 'Fille',
      actif: true,
      sante: {
        allergies: 'chiffré:Arachide',
        pathologies: 'chiffré:Asthme léger',
        traitements: 'chiffré:Ventoline',
        vaccinationsAJour: null,
        autorisationDoliprane: null,
      },
    });

    const depot = await service.deposer(
      'ladoniso',
      dossierPS({ typeDemande: 'REINSCRIPTION' }),
    );
    // Le dépôt ne rattache plus d'élève — le jeton nominatif a été retiré et
    // la politique de réinscription reste à définir. On pose le lien à la
    // main, comme le fera cette politique : ce qui est testé ici, c'est
    // l'écriture de la fiche santé, pas la façon dont le lien est établi.
    await dossierModel.updateOne(
      { _id: new Types.ObjectId(depot.id) },
      { eleveId: eleve._id },
    );
    const ecole = ECOLE_A.toHexString();
    await service.changerStatut(ecole, depot.id, 'EN_INSTRUCTION', 'dir@l.ml');
    await service.changerStatut(
      ecole,
      depot.id,
      'ACCEPTE_SOUS_RESERVE_PAIEMENT',
      'dir@l.ml',
    );
    await validerToutesLesPieces(depot.id);
    await preparerAdmission(depot.id);
    await service.inscrireDepuisDossier(ecole, depot.id, 'dir@l.ml');

    const apres = await eleveModel.findById(eleve._id).lean();
    expect(apres!.sectionId!.toString()).toBe(section._id.toString());
    // Ce que le dossier déclare est écrit…
    expect(apres!.sante!.vaccinationsAJour).toBe(true);
    expect(apres!.sante!.autorisationDoliprane).toBe(true);
    // …et ce qu'il ne déclare plus est INTACT.
    expect(apres!.sante!.allergies).toBe('chiffré:Arachide');
    expect(apres!.sante!.pathologies).toBe('chiffré:Asthme léger');
    expect(apres!.sante!.traitements).toBe('chiffré:Ventoline');
  });

  /**
   * Le niveau est celui que la famille a demandé. La direction reste seule
   * juge de la classe réelle — c'est ici que se règlent redoublements et
   * dérogations, puisque le dépôt ne les arbitre plus.
   */
  it('laisse la direction rectifier le niveau demandé, avec trace', async () => {
    const depot = await service.deposer(
      'ladoniso',
      dossierPS({
        niveauDemande: 'TPS',
        // Formule valide en TPS puis en NIDO+ : le test porte sur le
        // changement de niveau, pas sur le rejet d'une formule crèche.
        formuleHoraire: 'journee_complete_cantine',
        enfant: {
          prenom: 'Fanta',
          nom: 'Diarra',
          dateNaissance: '2024-04-12',
          genre: 'Fille',
          villeNaissance: 'Bamako',
          paysNaissance: 'Mali',
          nationalite: 'Malienne',
        },
      }),
    );
    // Le dossier porte exactement le niveau demandé par la famille.
    expect((await dossierModel.findById(depot.id).lean())!.niveauDemande).toBe(
      'TPS',
    );

    const ecole = ECOLE_A.toHexString();
    await service.changerStatut(ecole, depot.id, 'EN_INSTRUCTION', 'dir@l.ml');
    await service.changerStatut(
      ecole,
      depot.id,
      'ACCEPTE_SOUS_RESERVE_PAIEMENT',
      'dir@l.ml',
    );

    // Redoublant : la directrice le maintient en NIDO+.
    await sectionModel.create({
      ecoleId: ECOLE_A,
      nom: 'NIDO+ A',
      niveau: 'NIDO+',
      capacite: 25,
      anneeScol: '2026-2027',
      active: true,
    });
    await validerToutesLesPieces(depot.id);
    await preparerAdmission(depot.id);
    const res = await service.inscrireDepuisDossier(
      ecole,
      depot.id,
      'dir@l.ml',
      undefined,
      'NIDO_PLUS',
    );

    expect(res.sectionNom).toBe('NIDO+ A');
    const dossier = await dossierModel.findById(depot.id).lean();
    expect(dossier!.niveauDemande).toBe('NIDO_PLUS');
    expect(dossier!.historique.at(-1)!.motif).toContain('TPS → NIDO_PLUS');
  });

  it('refuse d’inscrire quand la classe est pleine', async () => {
    const section = await sectionModel.create({
      ecoleId: ECOLE_A,
      nom: 'PS A',
      niveau: 'PS',
      capacite: 1,
      anneeScol: '2026-2027',
      active: true,
    });
    await eleveModel.create({
      ecoleId: ECOLE_A,
      prenom: 'Déjà',
      nom: 'Là',
      dateNaissance: new Date('2023-01-01'),
      genre: 'Garçon',
      sectionId: section._id,
      actif: true,
    });

    const depot = await service.deposer('ladoniso', dossierPS());
    const ecole = ECOLE_A.toHexString();
    await service.changerStatut(ecole, depot.id, 'EN_INSTRUCTION', 'dir@l.ml');
    await service.changerStatut(
      ecole,
      depot.id,
      'ACCEPTE_SOUS_RESERVE_PAIEMENT',
      'dir@l.ml',
    );

    await validerToutesLesPieces(depot.id);
    await preparerAdmission(depot.id);
    await expect(
      service.inscrireDepuisDossier(ecole, depot.id, 'dir@l.ml'),
    ).rejects.toThrow(/complètes/);
    // Aucun élève actif ou affecté n'a été créé au passage : l'éventuelle
    // fiche provisoire ouverte pour les frais reste hors effectifs.
    expect(
      await eleveModel.countDocuments({
        prenom: 'Awa',
        actif: true,
      }),
    ).toBe(0);
    expect(
      await eleveModel.countDocuments({
        prenom: 'Awa',
        sectionId: { $exists: true, $ne: null },
      }),
    ).toBe(0);
  });

  // ── Suivi parent ───────────────────────────────────────────────────────

  it('ne rend le suivi que sur le bon couple numéro + date de naissance', async () => {
    const depot = await service.deposer('ladoniso', dossierPS());

    const suivi = await service.suivre(
      'ladoniso',
      depot.numeroDossier,
      '2023-04-12',
    );
    expect(suivi.statut).toBe('SOUMIS');

    // Numéro correct mais mauvaise date : pas d'énumération possible.
    await expect(
      service.suivre('ladoniso', depot.numeroDossier, '2000-01-01'),
    ).rejects.toThrow(/Aucun dossier/);
    // Bon numéro, mauvaise école.
    await expect(
      service.suivre('autre-ecole', depot.numeroDossier, '2023-04-12'),
    ).rejects.toThrow(/Aucun dossier/);
  });

  // ── Pièces justificatives (US-INS-09) ──────────────────────────────────

  const FICHIER = {
    buffer: Buffer.from('scan'),
    mimetype: 'image/jpeg',
    originalname: 'acte.jpg',
    size: 4,
  };

  it('instancie le référentiel de pièces dès le dépôt du dossier', async () => {
    const depot = await service.deposer('ladoniso', dossierPS());

    const liste = await pieces.listerPourDossier(ECOLE_A.toString(), depot.id);
    expect(liste.pieces.length).toBeGreaterThan(0);
    expect(liste.pieces.map((p) => p.code)).toContain('EXTRAIT_NAISSANCE');
    // Rien n'est fourni au dépôt : le dossier est nécessairement incomplet.
    expect(liste.complet).toBe(false);
  });

  it('démultiplie la pièce d’identité par personne habilitée, sans doublon', async () => {
    const depot = await service.deposer(
      'ladoniso',
      dossierPS({
        contactsUrgence: [
          {
            nomComplet: 'Awa Traoré',
            lien: 'Tante',
            telephone: '+22370000011',
          },
          {
            nomComplet: 'Sekou Camara',
            lien: 'Oncle',
            telephone: '+22370000012',
          },
        ],
      }),
    );
    const dossierId = new Types.ObjectId(depot.id);
    await pieces.genererPourDossier({
      _id: dossierId,
      ecoleId: ECOLE_A,
      anneeScol: '2026-2027',
      typeDemande: 'INSCRIPTION',
      categorie: 'MATERNELLE',
      responsables: [{ prenom: 'Adama', nom: 'Coulibaly' }],
      personnesAutorisees: [
        { nomComplet: 'Awa Traoré' },
        { nomComplet: 'Sekou Camara' },
      ],
    });

    // La génération est rejouable : l'index unique absorbe le second appel.
    const identites = await pieceModel
      .find({ dossierId: dossierId, code: 'PIECE_ID_PARENT' })
      .sort({ 'rattacheA.index': 1 })
      .lean();
    expect(identites).toHaveLength(2);
    expect(identites.map((p) => p.rattacheA.libelle)).toEqual([
      'Adama Coulibaly',
      'Mariam Traoré',
    ]);

    // Et une pièce d'identité par personne habilitée à récupérer l'enfant,
    // chacune nommée : « pièce d'identité » seul ne dirait pas qui relancer.
    const habilitees = await pieceModel
      .find({ dossierId: dossierId, code: 'PIECE_ID_PERSONNE_HABILITEE' })
      .sort({ 'rattacheA.index': 1 })
      .lean();
    expect(habilitees.map((p) => p.rattacheA.libelle)).toEqual([
      'Awa Traoré',
      'Sekou Camara',
    ]);
  });

  it('refuse deux pièces identiques sur le même dossier (index unique)', async () => {
    const depot = await service.deposer('ladoniso', dossierPS());

    await expect(
      pieceModel.create({
        ecoleId: ECOLE_A,
        dossierId: new Types.ObjectId(depot.id),
        anneeScol: '2026-2027',
        code: 'EXTRAIT_NAISSANCE',
        libelle: "Extrait d'acte de naissance",
        rattacheA: { type: 'DOSSIER', index: null, libelle: null },
      }),
    ).rejects.toThrow(/duplicate key/i);
  });

  it('parcourt le cycle dépôt → refus → nouveau dépôt → validation', async () => {
    const depot = await service.deposer('ladoniso', dossierPS());
    const ecole = ECOLE_A.toString();
    const liste = await pieces.listerPourDossier(ecole, depot.id);
    const acte = liste.pieces.find((p) => p.code === 'EXTRAIT_NAISSANCE')!;

    await pieces.deposerParDirection(ecole, acte.id, FICHIER, 'dir@l.ml');
    let relu = await pieceModel.findById(acte.id).lean();
    expect(relu!.statut).toBe('DEPOSEE');
    expect(stockage.objets.size).toBe(1);

    await pieces.refuser(ecole, acte.id, 'Document illisible', 'dir@l.ml');
    relu = await pieceModel.findById(acte.id).lean();
    expect(relu!.statut).toBe('ATTENDUE');
    expect(relu!.motifRefus).toBe('Document illisible');

    await pieces.deposerParDirection(ecole, acte.id, FICHIER, 'dir@l.ml');
    relu = await pieceModel.findById(acte.id).lean();
    // Le second dépôt REMPLACE : une seule pièce jointe, motif effacé.
    expect(relu!.fichiers).toHaveLength(1);
    expect(relu!.motifRefus).toBeNull();
    expect(stockage.objets.size).toBe(1);

    await pieces.valider(ecole, acte.id, 'dir@l.ml');
    relu = await pieceModel.findById(acte.id).lean();
    expect(relu!.statut).toBe('VALIDEE');
  });

  it('fait basculer le dossier en PIECES_MANQUANTES puis l’en fait ressortir', async () => {
    const depot = await service.deposer('ladoniso', dossierPS());
    const ecole = ECOLE_A.toString();
    const toutes = await pieceModel.find({
      dossierId: new Types.ObjectId(depot.id),
    });

    // Une pièce obligatoire refusée suffit à marquer le dossier.
    const premiere = toutes.find((p) => p.obligatoire)!;
    await pieces.deposerParDirection(
      ecole,
      premiere._id.toString(),
      FICHIER,
      'dir@l.ml',
    );
    await pieces.refuser(ecole, premiere._id.toString(), 'Flou', 'dir@l.ml');
    expect((await dossierModel.findById(depot.id).lean())!.statut).toBe(
      'PIECES_MANQUANTES',
    );

    // Toutes validées : le dossier repart en instruction tout seul.
    for (const piece of toutes.filter((p) => p.obligatoire)) {
      for (let i = 0; i < piece.quantiteAttendue; i++) {
        await pieces.deposerParDirection(
          ecole,
          piece._id.toString(),
          FICHIER,
          'dir@l.ml',
        );
      }
      await pieces.valider(ecole, piece._id.toString(), 'dir@l.ml');
    }
    expect((await dossierModel.findById(depot.id).lean())!.statut).toBe(
      'EN_INSTRUCTION',
    );
  });

  it('reporte l’extrait de naissance validé l’an dernier sur la réinscription', async () => {
    const eleveId = new Types.ObjectId();
    await pieceModel.create({
      ecoleId: ECOLE_A,
      dossierId: new Types.ObjectId(),
      eleveId,
      anneeScol: '2025-2026',
      code: 'EXTRAIT_NAISSANCE',
      libelle: "Extrait d'acte de naissance",
      statut: 'VALIDEE',
      fichiers: [{ minioPath: `${ECOLE_A}/dossiers/x/acte.jpg` }],
      reportableAnneeSuivante: true,
      rattacheA: { type: 'DOSSIER', index: null, libelle: null },
    });

    const dossierId = new Types.ObjectId();
    await pieces.genererPourDossier({
      _id: dossierId,
      ecoleId: ECOLE_A,
      anneeScol: '2026-2027',
      typeDemande: 'REINSCRIPTION',
      categorie: 'MATERNELLE',
      eleveId,
    });

    const acte = await pieceModel
      .findOne({ dossierId, code: 'EXTRAIT_NAISSANCE' })
      .lean();
    expect(acte!.statut).toBe('REPORTEE');
    expect(acte!.fichiers).toHaveLength(1);

    // Et la pièce reportée compte comme fournie dans la complétude.
    const photo = await pieceModel
      .findOne({ dossierId, code: 'PHOTO_IDENTITE' })
      .lean();
    expect(photo!.statut).toBe('ATTENDUE');
  });

  it('ne reporte jamais la pièce d’un élève d’une autre école', async () => {
    const eleveId = new Types.ObjectId();
    await pieceModel.create({
      ecoleId: ECOLE_B,
      dossierId: new Types.ObjectId(),
      eleveId,
      anneeScol: '2025-2026',
      code: 'EXTRAIT_NAISSANCE',
      libelle: "Extrait d'acte de naissance",
      statut: 'VALIDEE',
      fichiers: [{ minioPath: `${ECOLE_B}/dossiers/y/acte.jpg` }],
      reportableAnneeSuivante: true,
      rattacheA: { type: 'DOSSIER', index: null, libelle: null },
    });

    const dossierId = new Types.ObjectId();
    await pieces.genererPourDossier({
      _id: dossierId,
      ecoleId: ECOLE_A,
      anneeScol: '2026-2027',
      typeDemande: 'REINSCRIPTION',
      categorie: 'MATERNELLE',
      eleveId,
    });

    const acte = await pieceModel
      .findOne({ dossierId, code: 'EXTRAIT_NAISSANCE' })
      .lean();
    expect(acte!.statut).toBe('ATTENDUE');
    expect(acte!.fichiers).toHaveLength(0);
  });

  it('interdit à une école de toucher aux pièces d’une autre', async () => {
    const depot = await service.deposer('ladoniso', dossierPS());
    const piece = (await pieceModel.findOne({
      dossierId: new Types.ObjectId(depot.id),
    }))!;
    const autre = ECOLE_B.toString();

    await expect(
      pieces.deposerParDirection(autre, piece._id.toString(), FICHIER, 'x'),
    ).rejects.toThrow(/introuvable/i);
    await expect(
      pieces.valider(autre, piece._id.toString(), 'x'),
    ).rejects.toThrow(/introuvable/i);
    await expect(
      pieces.urlFichier(autre, piece._id.toString(), 0),
    ).rejects.toThrow(/introuvable/i);
    // Aucun objet n'a été écrit, aucune URL n'a été signée.
    expect(stockage.objets.size).toBe(0);
    expect(stockage.getSignedUrl).not.toHaveBeenCalled();
  });

  it('laisse la famille déposer avec son numéro, et pas avec celui d’un autre', async () => {
    const awa = await service.deposer('ladoniso', dossierPS());
    const sekou = await service.deposer(
      'ladoniso',
      dossierPS({
        enfant: {
          prenom: 'Sekou',
          nom: 'Camara',
          dateNaissance: '2023-09-09',
          genre: 'Garçon',
          villeNaissance: 'Bamako',
          paysNaissance: 'Mali',
          nationalite: 'Malienne',
        },
      }),
    );
    const pieceAwa = (await pieceModel.findOne({
      dossierId: new Types.ObjectId(awa.id),
    }))!;

    await expect(
      pieces.deposerParParent(
        'ladoniso',
        pieceAwa._id.toString(),
        { numeroDossier: awa.numeroDossier, dateNaissance: '2023-04-12' },
        FICHIER,
      ),
    ).resolves.toBeDefined();

    // Le numéro de Sekou ne donne aucun accès à la pièce d'Awa.
    await expect(
      pieces.deposerParParent(
        'ladoniso',
        pieceAwa._id.toString(),
        { numeroDossier: sekou.numeroDossier, dateNaissance: '2023-09-09' },
        FICHIER,
      ),
    ).rejects.toThrow(/introuvable/i);
  });

  it('remonte les dossiers incomplets, du plus ancien au plus récent', async () => {
    const vieux = await service.deposer('ladoniso', dossierPS());
    await dossierModel.collection.updateOne(
      { _id: new Types.ObjectId(vieux.id) },
      { $set: { createdAt: new Date(Date.now() - 30 * 86_400_000) } },
    );
    await service.deposer(
      'ladoniso',
      dossierPS({
        enfant: {
          prenom: 'Sekou',
          nom: 'Camara',
          dateNaissance: '2023-09-09',
          genre: 'Garçon',
          villeNaissance: 'Bamako',
          paysNaissance: 'Mali',
          nationalite: 'Malienne',
        },
      }),
    );
    // Le dossier d'une autre école ne doit pas apparaître.
    await service.deposer('autre-ecole', dossierPS());

    const relance = await pieces.listeRelance(ECOLE_A.toString(), '2026-2027');

    expect(relance.total).toBe(2);
    expect(relance.items[0].numeroDossier).toBe(vieux.numeroDossier);
    expect(relance.items[0].ancienneteJours).toBeGreaterThanOrEqual(29);
    expect(relance.items[0].manquantes.length).toBeGreaterThan(0);
  });

  // ── Consentements (US-INS-10) ──────────────────────────────────────────

  it('instancie les consentements déclarés à l’inscription effective, pas au dépôt', async () => {
    await sectionModel.create({
      ecoleId: ECOLE_A,
      nom: 'PS A',
      niveau: 'PS',
      capacite: 25,
      anneeScol: '2026-2027',
      active: true,
    });
    const depot = await service.deposer(
      'ladoniso',
      dossierPS({
        autorisations: {
          droitImage: true,
          initiationIslamique: false,
          activitesSorties: true,
          reglementInterieurAccepte: true,
          // Le Doliprane a quitté le bloc médical pour rejoindre les
          // autorisations : c'est un consentement, pas un fait de santé.
          autorisationUrgenceDoliprane: true,
        },
      }),
    );

    // Au dépôt, aucun élève n'existe encore : rien à indexer.
    expect(await consentementModel.countDocuments({})).toBe(0);

    await service.changerStatut(
      ECOLE_A.toString(),
      depot.id,
      'EN_INSTRUCTION',
      'dir@l.ml',
    );
    await service.changerStatut(
      ECOLE_A.toString(),
      depot.id,
      'ACCEPTE_SOUS_RESERVE_PAIEMENT',
      'dir@l.ml',
    );
    await validerToutesLesPieces(depot.id);
    await preparerAdmission(depot.id, {
      droitImage: true,
      initiationIslamique: false,
      activitesSorties: true,
      retraitParPersonnesAutorisees: false,
      reglementInterieurAccepte: true,
    });
    await service.inscrireDepuisDossier(
      ECOLE_A.toString(),
      depot.id,
      'dir@l.ml',
    );

    const enregistres = await consentementModel
      .find({ ecoleId: ECOLE_A })
      .lean();
    const parType = new Map(enregistres.map((c) => [c.type, c]));
    expect(parType.get('DROIT_IMAGE')!.accord).toBe(true);
    // Le refus est conservé comme une DÉCISION, pas comme une absence.
    expect(parType.get('INITIATION_RELIGIEUSE')!.accord).toBe(false);
    // Depuis que les consentements se recueillent à l'entretien, il n'y a
    // plus de « non renseigné » : chaque case est cochée ou refusée devant
    // la famille, et le registre porte la décision dans les deux sens.
    expect(parType.get('RETRAIT_PAR_TIERS')!.accord).toBe(false);
    // Le seuil de fièvre vit avec la décision qu'il qualifie.
    expect(parType.get('ADMINISTRATION_DOLIPRANE')!.parametres).toEqual({
      seuilTemperature: 38.5,
    });

    // Et la projection sur la fiche élève reste alimentée pour les lectures
    // existantes (pilotage national, export RGPD, dépôt de photo).
    const eleve = await eleveModel.findOne({ ecoleId: ECOLE_A }).lean();
    expect(eleve!.consentementImage!.accord).toBe(true);
  });

  it('ne modifie pas rétroactivement un consentement quand le règlement change', async () => {
    const eleve = await eleveModel.create({
      ecoleId: ECOLE_A,
      prenom: 'Awa',
      nom: 'Coulibaly',
      dateNaissance: new Date('2023-04-12'),
      genre: 'Fille',
    });
    await consentements.definirDocument(
      ECOLE_A.toString(),
      'REGLEMENT_INTERIEUR',
      'juin 2026',
    );
    await consentements.enregistrer({
      ecoleId: ECOLE_A,
      eleveId: eleve._id,
      type: 'REGLEMENT_INTERIEUR',
      accord: true,
      par: 'portail-public',
    });

    await consentements.definirDocument(
      ECOLE_A.toString(),
      'REGLEMENT_INTERIEUR',
      'septembre 2026',
    );

    const relu = await consentementModel
      .findOne({ eleveId: eleve._id, type: 'REGLEMENT_INTERIEUR' })
      .lean();
    // La version est COPIÉE à la signature : publier un nouveau règlement ne
    // peut pas modifier ce qu'une famille a déjà accepté.
    expect(relu!.documentVersion).toBe('juin 2026');

    // Et l'ancienne version reste consultable — sans elle, la preuve serait
    // invérifiable.
    const versions = await documentEcoleModel
      .find({ ecoleId: ECOLE_A, code: 'REGLEMENT_INTERIEUR' })
      .lean();
    expect(versions.map((v) => v.version).sort()).toEqual([
      'juin 2026',
      'septembre 2026',
    ]);
    expect(versions.find((v) => v.version === 'juin 2026')!.actif).toBe(false);
  });

  it('conserve les trois événements d’un accord retiré puis ré-accordé', async () => {
    const eleve = await eleveModel.create({
      ecoleId: ECOLE_A,
      prenom: 'Sekou',
      nom: 'Camara',
      dateNaissance: new Date('2023-09-09'),
      genre: 'Garçon',
    });

    await consentements.enregistrer({
      ecoleId: ECOLE_A,
      eleveId: eleve._id,
      type: 'DROIT_IMAGE',
      accord: true,
      par: 'dir@l.ml',
    });
    await consentements.retirer(ECOLE_A, eleve._id, 'DROIT_IMAGE', {
      par: 'dir@l.ml',
      motif: 'Demande de la famille',
    });
    await consentements.enregistrer({
      ecoleId: ECOLE_A,
      eleveId: eleve._id,
      type: 'DROIT_IMAGE',
      accord: true,
      par: 'dir@l.ml',
    });

    const relu = await consentementModel
      .findOne({ eleveId: eleve._id, type: 'DROIT_IMAGE' })
      .lean();
    expect(relu!.historique.map((e) => e.action)).toEqual([
      'ACCORD',
      'RETRAIT',
      'ACCORD',
    ]);
    // L'état courant est de nouveau actif, l'historique garde tout.
    expect(relu!.dateRetrait).toBeNull();
    expect(
      await consentements.estActif(ECOLE_A, eleve._id, 'DROIT_IMAGE'),
    ).toBe(true);
  });

  it('interdit d’enregistrer un consentement sur l’élève d’une autre école', async () => {
    const eleve = await eleveModel.create({
      ecoleId: ECOLE_A,
      prenom: 'Awa',
      nom: 'Coulibaly',
      dateNaissance: new Date('2023-04-12'),
      genre: 'Fille',
    });

    await expect(
      consentements.enregistrer({
        ecoleId: ECOLE_B,
        eleveId: eleve._id,
        type: 'DROIT_IMAGE',
        accord: true,
        par: 'intrus@autre.ml',
      }),
    ).rejects.toThrow(/introuvable/i);
    expect(await consentementModel.countDocuments({})).toBe(0);
  });

  it('n’expose au parent que les libellés et l’avancement de ses pièces', async () => {
    const depot = await service.deposer('ladoniso', dossierPS());

    const suivi = await service.suivre(
      'ladoniso',
      depot.numeroDossier,
      '2023-04-12',
    );

    expect(suivi.pieces.length).toBeGreaterThan(0);
    expect(JSON.stringify(suivi)).not.toContain('minioPath');
    expect(JSON.stringify(suivi)).not.toContain('dossiers/');
  });

  // ── Ouverture de l'accès famille (parentIds) ───────────────────────────

  /**
   * L'inscription créait un élève que personne ne pouvait voir : tout l'accès
   * parent est filtré sur `eleve.parentIds`, et rien n'écrivait ce champ.
   * Ces tests tiennent le chaînon.
   */
  describe('comptes parents', () => {
    async function classePS() {
      await sectionModel.create({
        ecoleId: ECOLE_A,
        nom: 'PS A',
        niveau: 'PS',
        capacite: 25,
        anneeScol: '2026-2027',
        active: true,
      });
    }

    /** Dépose puis mène le dossier jusqu'à l'inscription effective. */
    async function inscrire(overrides: Record<string, unknown> = {}) {
      const depot = await service.deposer('ladoniso', dossierPS(overrides));
      await service.changerStatut(
        ECOLE_A.toString(),
        depot.id,
        'EN_INSTRUCTION',
        'dir@l.ml',
      );
      await service.changerStatut(
        ECOLE_A.toString(),
        depot.id,
        'ACCEPTE_SOUS_RESERVE_PAIEMENT',
        'dir@l.ml',
      );
      await validerToutesLesPieces(depot.id);
      await preparerAdmission(depot.id);
      return service.inscrireDepuisDossier(
        ECOLE_A.toString(),
        depot.id,
        'dir@l.ml',
      );
    }

    const parentsAvecEmail = {
      pere: {
        prenom: 'Adama',
        nom: 'Coulibaly',
        telephone: '+22370000001',
        email: 'adama.coulibaly@example.ml',
      },
      mere: {
        prenom: 'Mariam',
        nom: 'Traoré',
        telephone: '+22370000002',
        email: 'mariam.traore@example.ml',
      },
    };

    it('ouvre un compte par parent et relie l’élève à chacun', async () => {
      await classePS();

      const res = await inscrire({ parents: parentsAvecEmail });

      const comptes = await userModel.find({}).lean();
      expect(comptes).toHaveLength(2);
      for (const compte of comptes) {
        expect(compte.roles).toContain('PARENT');
        expect(compte.ecoleId).toBe(ECOLE_A.toString());
        // Mot de passe imposé par l'école : il doit être changé à la
        // première connexion.
        expect(compte.mustChangePassword).toBe(true);
      }

      // Le lien RBAC, qui est tout l'objet de l'opération.
      const eleve = await eleveModel.findById(res.eleveId).lean();
      const relies = (eleve!.parentIds ?? []).map((p) => p.toString()).sort();
      expect(relies).toEqual(comptes.map((c) => c._id.toString()).sort());

      // Les identifiants ne sortent qu'ici, et une seule fois.
      const crees = res.comptesParents.filter((c) => c.statut === 'CREE');
      expect(crees).toHaveLength(2);
      for (const compte of crees) {
        // Politique maison : 10 caractères minimum, une majuscule, une
        // minuscule, un chiffre.
        expect(compte.motDePasseTemporaire).toMatch(
          /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{10,}$/,
        );
      }
    });

    it('ne stocke jamais le mot de passe temporaire en clair', async () => {
      await classePS();

      const res = await inscrire({ parents: parentsAvecEmail });
      const clair = res.comptesParents[0].motDePasseTemporaire!;

      const compte = await userModel
        .findOne({ email: 'adama.coulibaly@example.ml' })
        .lean();
      expect(compte!.passwordHash).not.toContain(clair);
      expect(JSON.stringify(compte)).not.toContain(clair);
    });

    /**
     * Le cadet arrive : le compte du parent existe déjà. Il doit être
     * rattaché au nouvel enfant, pas dupliqué — et surtout pas se voir
     * attribuer un nouveau mot de passe, qui invaliderait celui que la
     * famille utilise depuis un an.
     */
    it('rattache le compte existant au deuxième enfant de la fratrie', async () => {
      await classePS();
      await inscrire({ parents: parentsAvecEmail });
      const avant = await userModel
        .findOne({ email: 'adama.coulibaly@example.ml' })
        .lean();

      const cadet = await inscrire({
        parents: parentsAvecEmail,
        enfant: {
          prenom: 'Ibrahim',
          nom: 'Coulibaly',
          dateNaissance: '2023-09-30',
          genre: 'Garçon',
          villeNaissance: 'Bamako',
          paysNaissance: 'Mali',
          nationalite: 'Malienne',
        },
        idempotencyKey: 'cadet',
      });

      // Toujours deux comptes, pas quatre.
      expect(await userModel.countDocuments({})).toBe(2);

      const apres = await userModel
        .findOne({ email: 'adama.coulibaly@example.ml' })
        .lean();
      expect(apres!.passwordHash).toBe(avant!.passwordHash);
      expect(cadet.comptesParents.every((c) => c.statut === 'RATTACHE')).toBe(
        true,
      );
      expect(
        cadet.comptesParents.every((c) => c.motDePasseTemporaire === undefined),
      ).toBe(true);

      // Le parent voit bien ses DEUX enfants.
      const vus = await eleveModel
        .countDocuments({ parentIds: avant!._id })
        .exec();
      expect(vus).toBe(2);
    });

    /**
     * La même adresse crée un compte local indépendant : le compte de
     * l'autre école ne doit jamais être modifié ni lié à cet enfant.
     */
    it('ne détourne pas un compte appartenant à une autre école', async () => {
      await classePS();
      const etranger = await userModel.create({
        email: 'adama.coulibaly@example.ml',
        passwordHash: 'inchange',
        roles: ['ENSEIGNANT'],
        ecoleId: ECOLE_B.toString(),
      });

      const res = await inscrire({ parents: parentsAvecEmail });

      const intact = await userModel.findById(etranger._id).lean();
      expect(intact!.ecoleId).toBe(ECOLE_B.toString());
      expect(intact!.roles).toEqual(['ENSEIGNANT']);
      expect(intact!.passwordHash).toBe('inchange');

      const eleve = await eleveModel.findById(res.eleveId).lean();
      expect((eleve!.parentIds ?? []).map((p) => p.toString())).not.toContain(
        etranger._id.toString(),
      );

      const refus = res.comptesParents.find(
        (c) => c.email === 'adama.coulibaly@example.ml',
      );
      expect(refus!.statut).toBe('CREE');
      const local = await userModel.findOne({
        email: 'adama.coulibaly@example.ml',
        ecoleId: ECOLE_A.toString(),
      });
      expect(local).not.toBeNull();
      expect(local!.roles).toEqual(['PARENT']);
      expect((eleve!.parentIds ?? []).map((p) => p.toString())).toContain(
        local!.id,
      );
    });

    /**
     * Beaucoup de familles n'ont pas d'adresse e-mail. L'inscription doit
     * aboutir quand même — l'enfant a sa place — mais la direction doit
     * savoir que l'accès reste à ouvrir.
     */
    it('inscrit l’enfant même sans adresse, et le signale', async () => {
      await classePS();

      // `dossierPS` par défaut : des parents sans e-mail.
      const res = await inscrire();

      expect(res.eleveId).toBeDefined();
      expect(res.sectionNom).toBe('PS A');
      expect(await userModel.countDocuments({})).toBe(0);

      const eleve = await eleveModel.findById(res.eleveId).lean();
      expect(eleve!.parentIds ?? []).toHaveLength(0);
      expect(res.comptesParents.every((c) => c.statut === 'IGNORE')).toBe(true);
      expect(res.comptesParents[0].motif).toContain('Aucune adresse');
    });

    it('ne crée qu’un compte quand les deux parents partagent une adresse', async () => {
      await classePS();

      const res = await inscrire({
        parents: {
          pere: {
            prenom: 'Adama',
            nom: 'Coulibaly',
            telephone: '+22370000001',
            email: 'foyer@example.ml',
          },
          mere: {
            prenom: 'Mariam',
            nom: 'Traoré',
            telephone: '+22370000002',
            email: 'FOYER@example.ml',
          },
        },
      });

      // La casse ne fait pas deux foyers.
      expect(await userModel.countDocuments({})).toBe(1);
      expect(res.comptesParents).toHaveLength(1);
    });
  });

  /*
   * Joignabilité des parents.
   *
   * La règle ne vivait que dans le formulaire : un appel direct à l'API
   * déposait un dossier sans aucun parent. Une règle métier qui ne vit que
   * dans l'écran n'est pas une règle.
   */
  describe('parents exigés au dépôt', () => {
    it('refuse un dossier sans téléphone de la mère', async () => {
      await expect(
        service.deposer(
          'ladoniso',
          dossierPS({
            parents: {
              pere: {
                prenom: 'Adama',
                nom: 'Coulibaly',
                telephone: '+22370000001',
              },
              mere: { prenom: 'Mariam', nom: 'Traoré' },
            },
          }),
        ),
      ).rejects.toThrow(/mère/);
    });

    it('refuse un dossier sans père tant que son absence n’est pas déclarée', async () => {
      await expect(
        service.deposer(
          'ladoniso',
          dossierPS({
            parents: {
              pere: {},
              mere: {
                prenom: 'Mariam',
                nom: 'Traoré',
                telephone: '+22370000002',
              },
            },
          }),
        ),
      ).rejects.toThrow(/père/);
    });

    it('accepte l’absence du père quand la famille la déclare, et la consigne', async () => {
      // Père inconnu, décédé ou injoignable : exiger sans échappatoire aurait
      // fermé la porte à ces familles. La case rend l'absence explicite.
      const depot = await service.deposer(
        'ladoniso',
        dossierPS({
          parents: {
            pere: {},
            mere: {
              prenom: 'Mariam',
              nom: 'Traoré',
              telephone: '+22370000002',
            },
          },
          pereNonRenseigne: true,
        }),
      );

      const enBase = await dossierModel.findById(depot.id).lean();
      expect(
        (enBase!.historique ?? []).some((h) =>
          h.motif?.includes('père non connu'),
        ),
      ).toBe(true);
      // Un seul responsable : le référentiel de pièces s'aligne dessus.
      expect(enBase!.responsables).toHaveLength(1);
    });
  });

  describe('fratrie au dépôt', () => {
    it('crée deux dossiers autonomes reliés par un groupe serveur commun', async () => {
      const userId = new Types.ObjectId().toString();

      const reponse = await service.deposerFratrie(
        'ladoniso',
        {
          idempotencyKey: 'lot-fratrie-integration-0001',
          dossiers: [
            dossierPS({
              idempotencyKey: 'enfant-fratrie-integration-0001',
              enfant: {
                prenom: 'Awa',
                nom: 'Coulibaly',
                dateNaissance: '2023-04-12',
                genre: 'Fille',
                villeNaissance: 'Bamako',
                paysNaissance: 'Mali',
                nationalite: 'Malienne',
              },
            }),
            dossierPS({
              idempotencyKey: 'enfant-fratrie-integration-0002',
              enfant: {
                prenom: 'Moussa',
                nom: 'Coulibaly',
                dateNaissance: '2023-09-20',
                genre: 'Garçon',
                villeNaissance: 'Bamako',
                paysNaissance: 'Mali',
                nationalite: 'Malienne',
              },
            }),
          ],
        } as never,
        { userId, ecoleId: ECOLE_A.toString() },
      );

      expect(reponse.dossiers).toHaveLength(2);
      expect(reponse.dossiers[0].numeroDossier).not.toBe(
        reponse.dossiers[1].numeroDossier,
      );
      expect(reponse.groupeFratrieId).toMatch(/^FRT-[a-f0-9]{24}$/);

      const ids = reponse.dossiers.map(
        (dossier) => new Types.ObjectId(dossier.id),
      );
      const stockes = await dossierModel
        .find({ _id: { $in: ids } })
        .select('groupeFratrieId comptesFamille numeroDossier')
        .lean();

      expect(stockes).toHaveLength(2);
      expect(
        new Set(stockes.map((dossier) => dossier.groupeFratrieId)),
      ).toEqual(new Set([reponse.groupeFratrieId]));
      expect(
        stockes.every((dossier) =>
          dossier.comptesFamille.some((id) => id.toString() === userId),
        ),
      ).toBe(true);
    });

    it('rejette deux enfants portant la même clé d’idempotence', async () => {
      await expect(
        service.deposerFratrie(
          'ladoniso',
          {
            idempotencyKey: 'lot-fratrie-integration-0002',
            dossiers: [
              dossierPS({ idempotencyKey: 'meme-cle-enfant-fratrie' }),
              dossierPS({ idempotencyKey: 'meme-cle-enfant-fratrie' }),
            ],
          } as never,
          {
            userId: new Types.ObjectId().toString(),
            ecoleId: ECOLE_A.toString(),
          },
        ),
      ).rejects.toThrow("clé d'idempotence distincte");
    });
  });

  // ── Information de la famille ──────────────────────────────────────────

  /**
   * Avant l'inscription, la famille n'a AUCUN compte : la notification
   * interne n'a personne à viser, et le seul canal est l'adresse portée par
   * le dossier — qui est chiffrée en base. Ces tests tiennent la chaîne
   * complète : déchiffrement, bon moment, et trace lisible par la direction.
   */
  describe('notifications famille', () => {
    const parentsAvecEmail = {
      pere: {
        prenom: 'Adama',
        nom: 'Coulibaly',
        telephone: '+22370000001',
        email: 'adama.coulibaly@example.ml',
      },
      mere: {
        prenom: 'Mariam',
        nom: 'Traoré',
        telephone: '+22370000002',
        email: 'mariam.traore@example.ml',
      },
    };

    beforeEach(() => {
      mail.sendDossierRecu.mockClear();
      mail.sendDossierEnInstruction.mockClear();
      mail.sendDossierPiecesManquantes.mockClear();
      mail.sendDossierAccepte.mockClear();
      mail.sendDossierListeAttente.mockClear();
      mail.sendDossierRefuse.mockClear();
      mail.sendDossierAnnule.mockClear();
      mail.sendDossierInscrit.mockClear();
      notificationRules.dispatch.mockClear();
      notificationsCreees.create.mockClear();
    });

    /** Traces d'un moment précis — l'accusé de réception est toujours là. */
    function tracesDe(
      dossier: { notificationsFamille?: Array<{ moment: string }> } | null,
      moment: string,
    ) {
      return (dossier?.notificationsFamille ?? []).filter(
        (t) => t.moment === moment,
      );
    }

    /**
     * L'accusé de réception est volontairement hors du chemin critique du
     * dépôt. Les tests attendent donc son résultat EVENTUEL au lieu d'imposer
     * que le SMTP ait fini avant que `deposer()` rende le numéro de dossier.
     */
    async function attendreTraces(
      dossierId: string,
      moment: string,
      attendues: number,
      timeoutMs = 5_000,
    ) {
      const limite = Date.now() + timeoutMs;
      let relu = await dossierModel.findById(dossierId).lean();

      while (Date.now() < limite) {
        if (tracesDe(relu, moment).length >= attendues) return relu;
        await new Promise<void>((resolve) => setTimeout(resolve, 10));
        relu = await dossierModel.findById(dossierId).lean();
      }

      throw new Error(
        `Timeout: ${attendues} trace(s) ${moment} attendue(s) pour le dossier ${dossierId}, ` +
          `${tracesDe(relu, moment).length} reçue(s).`,
      );
    }

    async function deposerEtInstruire(overrides: Record<string, unknown> = {}) {
      const parents = (overrides.parents ?? parentsAvecEmail) as Record<
        string,
        { email?: string | null } | undefined
      >;
      const adresses = new Set(
        Object.values(parents)
          .map((parent) => parent?.email?.trim().toLowerCase())
          .filter((email): email is string => !!email),
      );

      // Une trace par adresse unique. Sans aucune adresse, le service écrit
      // quand même une trace d'échec globale (destinataire=null).
      const tracesRecuAttendues = Math.max(1, adresses.size);

      const depot = await service.deposer(
        'ladoniso',
        dossierPS({ parents: parentsAvecEmail, ...overrides }),
      );
      await attendreTraces(depot.id, 'RECU', tracesRecuAttendues);
      await service.changerStatut(
        ECOLE_A.toString(),
        depot.id,
        'EN_INSTRUCTION',
        'dir@l.ml',
      );
      return depot;
    }

    /**
     * Le message le plus important de la chaîne. Le numéro de dossier
     * n'était transmis nulle part : il s'affichait une fois à l'écran de
     * confirmation, et une famille qui fermait l'onglet perdait l'accès au
     * suivi de sa propre demande.
     */
    it('accuse réception au dépôt, avec le numéro et les pièces à fournir', async () => {
      const depot = await service.deposer(
        'ladoniso',
        dossierPS({ parents: parentsAvecEmail }),
      );
      const relu = await attendreTraces(depot.id, 'RECU', 2);

      expect(mail.sendDossierRecu).toHaveBeenCalledTimes(2);
      const envoi = mail.sendDossierRecu.mock.calls[0][0] as never as {
        to: string;
        numeroDossier: string;
        enfant: string;
        anneeScol: string;
        slug: string;
        aFournir: string[];
      };
      expect(envoi.numeroDossier).toBe(depot.numeroDossier);
      expect(envoi.enfant).toBe('Awa Coulibaly');
      expect(envoi.anneeScol).toBe('2026-2027');
      expect(envoi.slug).toBe('ladoniso');
      // Rien n'a encore été fourni : la famille doit lire tout de suite ce
      // qu'on attend d'elle, au lieu de l'apprendre par une relance.
      expect(envoi.aFournir).toContain("Extrait d'acte de naissance");

      const traces = tracesDe(relu, 'RECU');
      expect(traces).toHaveLength(2);
      expect(traces.every((t) => t.succes && t.canal === 'email')).toBe(true);
    });

    /**
     * Un double clic, ou une reprise de connexion, rejoue la soumission :
     * l'index d'idempotence rend le même dossier. Il ne doit pas produire un
     * second accusé.
     */
    it('ne casse pas le dépôt quand le SMTP échoue', async () => {
      mail.sendDossierRecu.mockRejectedValue(new Error('SMTP timeout'));

      // Le dépôt aboutit malgré l'échec SMTP : la décision est déjà
      // enregistrée, un serveur injoignable ne doit pas l'annuler.
      const depot = await service.deposer(
        'ladoniso',
        dossierPS({ parents: parentsAvecEmail }),
      );
      expect(depot.id).toBeDefined();

      // Les traces de notification sont enregistrées même en échec.
      const relu = await dossierModel.findById(depot.id).lean();
      const traces = tracesDe(relu, 'RECU');
      expect(traces.length).toBeGreaterThan(0);
      expect(traces.every((t) => !t.succes)).toBe(true);

      mail.sendDossierRecu.mockResolvedValue(undefined);
    });

    it('n’accuse pas réception deux fois d’une soumission rejouée', async () => {
      const dto = dossierPS({
        parents: parentsAvecEmail,
        idempotencyKey: 'double-clic',
      });
      const premier = await service.deposer('ladoniso', dto);
      await attendreTraces(premier.id, 'RECU', 2);
      mail.sendDossierRecu.mockClear();

      const second = await service.deposer('ladoniso', dto);

      expect(second.id).toBe(premier.id);
      expect(mail.sendDossierRecu).not.toHaveBeenCalled();
      const relu = await dossierModel.findById(premier.id).lean();
      expect(tracesDe(relu, 'RECU')).toHaveLength(2);
    });

    /**
     * La famille tient son numéro à l'écran de confirmation : un serveur de
     * courriel en panne ne peut pas faire échouer un dépôt déjà enregistré.
     */
    it('n’échoue pas le dépôt quand l’accusé ne part pas', async () => {
      mail.sendDossierRecu.mockRejectedValue(new Error('SMTP injoignable'));

      const depot = await service.deposer(
        'ladoniso',
        dossierPS({ parents: parentsAvecEmail }),
      );

      expect(depot.numeroDossier).toMatch(/^INS-/);
      const relu = await attendreTraces(depot.id, 'RECU', 2);
      expect(relu!.statut).toBe('SOUMIS');
      const traces = tracesDe(relu, 'RECU');
      expect(traces).toHaveLength(2);
      expect(traces.every((t) => !t.succes)).toBe(true);
      expect(traces[0].erreur).toContain('SMTP injoignable');

      mail.sendDossierRecu.mockResolvedValue(undefined);
    });

    it('adresse le refus motivé aux parents et le trace', async () => {
      const depot = await deposerEtInstruire();

      await service.changerStatut(
        ECOLE_A.toString(),
        depot.id,
        'REFUSE',
        'dir@l.ml',
        'Effectif complet en Petite Section.',
      );

      expect(mail.sendDossierRefuse).toHaveBeenCalledTimes(2);
      const envoi = mail.sendDossierRefuse.mock.calls[0][0] as never as {
        to: string;
        enfant: string;
        motif: string;
        numeroDossier: string;
      };
      // L'adresse est stockée chiffrée : la retrouver en clair prouve que le
      // déchiffrement a bien eu lieu côté notification.
      expect([
        'adama.coulibaly@example.ml',
        'mariam.traore@example.ml',
      ]).toContain(envoi.to);
      expect(envoi.enfant).toBe('Awa Coulibaly');
      expect(envoi.motif).toBe('Effectif complet en Petite Section.');

      const relu = await dossierModel.findById(depot.id).lean();
      const traces = tracesDe(relu, 'REFUSE');
      expect(traces).toHaveLength(2);
      expect(traces.every((t) => t.succes && t.canal === 'email')).toBe(true);
    });

    /**
     * L'adresse tracée est la MÊME que `responsables[].email`, qui est
     * chiffrée par ADR-018. La recopier en clair dans la trace annulerait le
     * chiffrement d'à côté pour la seule commodité d'un journal.
     */
    it('ne laisse pas l’adresse en clair dans la trace', async () => {
      const depot = await deposerEtInstruire();
      await service.changerStatut(
        ECOLE_A.toString(),
        depot.id,
        'REFUSE',
        'dir@l.ml',
        'Effectif complet.',
      );

      // En base : illisible.
      const brut = await dossierModel.findById(depot.id).lean();
      const traces = tracesDe(brut, 'REFUSE');
      expect(traces).toHaveLength(2);
      for (const trace of traces) {
        expect(trace.destinataire).not.toContain('@example.ml');
      }

      // À l'écran d'instruction : lisible.
      const detail = (await service.detail(ECOLE_A.toString(), depot.id)) as {
        notificationsFamille: Array<{
          moment: string;
          destinataire: string | null;
        }>;
      };
      const adresses = detail.notificationsFamille
        .filter((t) => t.moment === 'REFUSE')
        .map((t) => t.destinataire)
        .sort();
      expect(adresses).toEqual([
        'adama.coulibaly@example.ml',
        'mariam.traore@example.ml',
      ]);
    });

    it('annonce l’acceptation', async () => {
      const depot = await deposerEtInstruire();

      await service.changerStatut(
        ECOLE_A.toString(),
        depot.id,
        'ACCEPTE_SOUS_RESERVE_PAIEMENT',
        'dir@l.ml',
      );

      expect(mail.sendDossierAccepte).toHaveBeenCalledTimes(2);
      expect(mail.sendDossierRefuse).not.toHaveBeenCalled();
    });

    /**
     * Le passage en instruction est un mouvement léger qui notifie la
     * famille, sans déclencher les emails de décision (acceptation, refus,
     * pièces manquantes).
     */
    it('notifie la famille par email lors de la mise en instruction', async () => {
      const depot = await service.deposer(
        'ladoniso',
        dossierPS({ parents: parentsAvecEmail }),
      );
      await attendreTraces(depot.id, 'RECU', 2);

      await service.changerStatut(
        ECOLE_A.toString(),
        depot.id,
        'EN_INSTRUCTION',
        'dir@l.ml',
      );

      // La mise en instruction informe la famille que le dossier est pris
      // en charge, sans déclencher les emails de décision.
      expect(mail.sendDossierEnInstruction).toHaveBeenCalledTimes(2);
      expect(mail.sendDossierAccepte).not.toHaveBeenCalled();
      expect(mail.sendDossierRefuse).not.toHaveBeenCalled();
      expect(mail.sendDossierPiecesManquantes).not.toHaveBeenCalled();

      const relu = await dossierModel.findById(depot.id).lean();
      const moments = new Set(
        (relu!.notificationsFamille ?? []).map((t) => t.moment),
      );
      expect([...moments]).toEqual(
        expect.arrayContaining(['RECU', 'EN_INSTRUCTION']),
      );
    });

    /**
     * Le chemin le PLUS fréquent vers PIECES_MANQUANTES n'est pas une
     * décision manuelle : c'est le refus d'une pièce par la direction, qui
     * fait basculer le dossier tout seul.
     */
    it('prévient quand le refus d’une pièce fait basculer le dossier', async () => {
      const depot = await service.deposer(
        'ladoniso',
        dossierPS({ parents: parentsAvecEmail }),
      );
      const ecole = ECOLE_A.toString();
      const liste = await pieces.listerPourDossier(ecole, depot.id);
      const acte = liste.pieces.find((p) => p.code === 'EXTRAIT_NAISSANCE')!;

      await pieces.deposerParDirection(ecole, acte.id, FICHIER, 'dir@l.ml');
      await pieces.refuser(ecole, acte.id, 'Document illisible', 'dir@l.ml');

      const relu = await dossierModel.findById(depot.id).lean();
      expect(relu!.statut).toBe('PIECES_MANQUANTES');

      expect(mail.sendDossierPiecesManquantes).toHaveBeenCalledTimes(2);
      const envoi = mail.sendDossierPiecesManquantes.mock
        .calls[0][0] as never as { manquantes: string[] };
      // La famille doit lire CE qui manque, pas deviner.
      expect(envoi.manquantes.length).toBeGreaterThan(0);
      expect(envoi.manquantes.join(' ')).toContain('naissance');

      expect(tracesDe(relu, 'PIECES_MANQUANTES')).toHaveLength(2);
    });

    /**
     * La direction peut placer un dossier en « pièces manquantes » à la main,
     * pour un document que le référentiel ne connaît pas — un certificat
     * papier, par exemple. La liste est alors vide, et c'est son motif qui
     * porte l'information : sans repli, la famille recevait un
     * « Pièces attendues : » suivi de rien.
     */
    it('retombe sur le motif quand le référentiel ne voit rien à réclamer', async () => {
      const depot = await service.deposer(
        'ladoniso',
        dossierPS({ parents: parentsAvecEmail }),
      );
      await validerToutesLesPieces(depot.id);

      await service.changerStatut(
        ECOLE_A.toString(),
        depot.id,
        'PIECES_MANQUANTES',
        'dir@l.ml',
        'Il manque le certificat médical papier, à remettre au secrétariat.',
      );

      expect(mail.sendDossierPiecesManquantes).toHaveBeenCalledTimes(2);
      const envoi = mail.sendDossierPiecesManquantes.mock
        .calls[0][0] as never as { manquantes: string[]; motif: string };
      expect(envoi.manquantes).toHaveLength(0);
      expect(envoi.motif).toContain('certificat médical papier');
    });

    it('consigne l’absence d’adresse au lieu de faire silence', async () => {
      // `dossierPS` par défaut : des parents sans e-mail.
      const depot = await deposerEtInstruire({
        parents: {
          pere: {
            prenom: 'Adama',
            nom: 'Coulibaly',
            telephone: '+22370000001',
          },
          mere: { prenom: 'Mariam', nom: 'Traoré', telephone: '+22370000002' },
        },
      });

      await service.changerStatut(
        ECOLE_A.toString(),
        depot.id,
        'REFUSE',
        'dir@l.ml',
        'Dossier incomplet.',
      );

      expect(mail.sendDossierRefuse).not.toHaveBeenCalled();
      const relu = await dossierModel.findById(depot.id).lean();
      const traces = tracesDe(relu, 'REFUSE');
      expect(traces).toHaveLength(1);
      expect(traces[0].succes).toBe(false);
      expect(traces[0].erreur).toContain('Aucune adresse');
      // La décision, elle, est bien passée.
      expect(relu!.statut).toBe('REFUSE');
    });

    /**
     * Un serveur SMTP injoignable ne doit pas annuler une décision déjà
     * enregistrée — mais la direction doit pouvoir lire « non transmis ».
     */
    it('n’annule pas la décision quand l’envoi échoue, et le dit', async () => {
      const depot = await deposerEtInstruire();
      mail.sendDossierRefuse.mockRejectedValueOnce(
        new Error('SMTP injoignable'),
      );

      await expect(
        service.changerStatut(
          ECOLE_A.toString(),
          depot.id,
          'REFUSE',
          'dir@l.ml',
          'Effectif complet.',
        ),
      ).resolves.toMatchObject({ statut: 'REFUSE' });

      const relu = await dossierModel.findById(depot.id).lean();
      expect(relu!.statut).toBe('REFUSE');
      const traces = tracesDe(relu, 'REFUSE');
      const echec = traces.find((t) => !t.succes);
      expect(echec!.erreur).toContain('SMTP injoignable');
      // L'autre parent a bien été servi : un échec n'interrompt pas la boucle.
      expect(traces.filter((t) => t.succes)).toHaveLength(1);
    });

    it('notifie les parents en interne à l’inscription, avec la classe', async () => {
      await sectionModel.create({
        ecoleId: ECOLE_A,
        nom: 'PS A',
        niveau: 'PS',
        capacite: 25,
        anneeScol: '2026-2027',
        active: true,
      });
      const depot = await deposerEtInstruire();
      await service.changerStatut(
        ECOLE_A.toString(),
        depot.id,
        'ACCEPTE_SOUS_RESERVE_PAIEMENT',
        'dir@l.ml',
      );
      notificationRules.dispatch.mockClear();

      await validerToutesLesPieces(depot.id);
      await preparerAdmission(depot.id);
      await service.inscrireDepuisDossier(
        ECOLE_A.toString(),
        depot.id,
        'dir@l.ml',
      );

      // Une notification RÉELLEMENT créée par parent, et pas seulement un
      // appel au répartiteur : c'est la différence entre « la règle vise les
      // parents » et « on a demandé qu'elle les vise ».
      expect(notificationsCreees.create).toHaveBeenCalledTimes(2);
      const creee = notificationsCreees.create.mock.calls[0][0] as {
        destinataireId: string;
        type: string;
        corps: string;
      };
      expect(creee.type).toBe('DOSSIER_INSCRIT');
      expect(creee.corps).toContain('PS A');
      expect(creee.corps).toContain('Awa Coulibaly');

      // Les destinataires sont bien les comptes reliés à l'élève.
      const eleve = await eleveModel.findOne({ prenom: 'Awa' }).lean();
      const attendus = (eleve!.parentIds ?? []).map((p) => p.toString()).sort();
      const vises = notificationsCreees.create.mock.calls
        .map((c) => (c[0] as { destinataireId: string }).destinataireId)
        .sort();
      expect(vises).toEqual(attendus);

      const relu = await dossierModel.findById(depot.id).lean();
      const traces = (relu!.notificationsFamille ?? []).filter(
        (t) => t.moment === 'INSCRIT',
      );
      // L'inscription produit deux canaux : notification interne aux
      // comptes parents + email de confirmation aux adresses du dossier.
      const canaux = new Set(traces.map((t) => t.canal));
      expect(canaux).toContain('interne');
      expect(canaux).toContain('email');
      expect(mail.sendDossierInscrit).toHaveBeenCalled();
      expect(traces.filter((t) => t.succes).length).toBeGreaterThanOrEqual(2);
    });
  });

  // ── Garde de complétude à l'inscription ────────────────────────────────

  /**
   * Le trou : l'alignement automatique de l'état sur les pièces ne redescend
   * un dossier en PIECES_MANQUANTES que depuis SOUMIS ou EN_INSTRUCTION. Une
   * pièce refusée APRÈS l'acceptation ne faisait plus rien bouger, et
   * l'enfant entrait en classe avec un extrait de naissance refusé.
   */
  /*
   * Double inscription.
   *
   * Le passage à INSCRIT ne s'écrivait qu'à la toute fin : deux appels
   * concurrents — un double clic suffit — lisaient tous deux un dossier sans
   * `eleveId`, franchissaient la garde de statut, et créaient CHACUN une fiche
   * élève. Le dossier ne gardait que la dernière ; la première restait
   * orpheline mais rattachée aux parents, et la famille voyait deux fois le
   * même enfant. Constaté le 19/08/2026 sur INS-2026-00009.
   */
  describe('inscription concurrente', () => {
    async function pretAInscrire() {
      await sectionModel.create({
        ecoleId: ECOLE_A,
        nom: 'PS A',
        niveau: 'PS',
        capacite: 25,
        anneeScol: '2026-2027',
        active: true,
      });
      const depot = await service.deposer('ladoniso', dossierPS());
      const ecole = ECOLE_A.toString();
      await service.changerStatut(
        ecole,
        depot.id,
        'EN_INSTRUCTION',
        'dir@l.ml',
      );
      await service.changerStatut(
        ecole,
        depot.id,
        'ACCEPTE_SOUS_RESERVE_PAIEMENT',
        'dir@l.ml',
      );
      await preparerAdmission(depot.id);
      await validerToutesLesPieces(depot.id);
      return depot;
    }

    it('ne crée qu’une seule fiche élève sous deux appels simultanés', async () => {
      const depot = await pretAInscrire();
      const ecole = ECOLE_A.toString();

      const resultats = await Promise.allSettled([
        service.inscrireDepuisDossier(ecole, depot.id, 'dir@l.ml'),
        service.inscrireDepuisDossier(ecole, depot.id, 'dir@l.ml'),
      ]);

      const reussis = resultats.filter((r) => r.status === 'fulfilled');
      expect(reussis.length).toBeGreaterThanOrEqual(1);

      const eleves = await eleveModel
        .find({ ecoleId: ECOLE_A, prenom: 'Awa' })
        .lean();
      expect(eleves).toHaveLength(1);

      // Et le dossier pointe bien sur celle qui existe.
      const enBase = await dossierModel.findById(depot.id).lean();
      expect(enBase!.eleveId?.toString()).toBe(eleves[0]._id.toString());
    });

    it('reste inscriptible une seule fois, même en séquence', async () => {
      const depot = await pretAInscrire();
      const ecole = ECOLE_A.toString();

      await service.inscrireDepuisDossier(ecole, depot.id, 'dir@l.ml');

      await expect(
        service.inscrireDepuisDossier(ecole, depot.id, 'dir@l.ml'),
      ).rejects.toThrow();
      expect(
        await eleveModel.countDocuments({ ecoleId: ECOLE_A, prenom: 'Awa' }),
      ).toBe(1);
    });
  });

  /*
   * Dossier d'un élève.
   *
   * Cette lecture décide, au clic sur un enfant, si la direction atterrit sur
   * sa fiche ou sur son dossier. Elle est donc consultée pour n'importe quel
   * identifiant d'élève affiché à l'écran : son cloisonnement doit tenir.
   */
  describe('dossier d’un élève', () => {
    async function inscritAvecEleve() {
      await sectionModel.create({
        ecoleId: ECOLE_A,
        nom: 'PS A',
        niveau: 'PS',
        capacite: 25,
        anneeScol: '2026-2027',
        active: true,
      });
      const depot = await service.deposer('ladoniso', dossierPS());
      const ecole = ECOLE_A.toString();
      await service.changerStatut(
        ecole,
        depot.id,
        'EN_INSTRUCTION',
        'dir@l.ml',
      );
      await service.changerStatut(
        ecole,
        depot.id,
        'ACCEPTE_SOUS_RESERVE_PAIEMENT',
        'dir@l.ml',
      );
      await preparerAdmission(depot.id);
      await validerToutesLesPieces(depot.id);
      await service.inscrireDepuisDossier(ecole, depot.id, 'dir@l.ml');
      const enBase = await dossierModel.findById(depot.id).lean();
      return { dossierId: depot.id, eleveId: enBase!.eleveId!.toString() };
    }

    it('retourne le dossier de l’élève, sans champ chiffré', async () => {
      const { dossierId, eleveId } = await inscritAvecEleve();

      const trouve = await service.dossierDeLEleve(ECOLE_A.toString(), eleveId);

      expect(trouve).toMatchObject({
        id: dossierId,
        statut: 'INSCRIT',
        typeDemande: 'INSCRIPTION',
        anneeScol: '2026-2027',
      });
      // La projection ne doit rien laisser passer du contenu du dossier.
      expect(Object.keys(trouve!).sort()).toEqual([
        'anneeScol',
        'id',
        'numeroDossier',
        'statut',
        'typeDemande',
      ]);
    });

    it('ne traverse pas la frontière d’établissement', async () => {
      const { eleveId } = await inscritAvecEleve();

      await expect(
        service.dossierDeLEleve(ECOLE_B.toString(), eleveId),
      ).resolves.toBeNull();
    });

    it('rend null pour un élève sans dossier', async () => {
      const orphelin = new Types.ObjectId().toHexString();

      await expect(
        service.dossierDeLEleve(ECOLE_A.toString(), orphelin),
      ).resolves.toBeNull();
    });

    it('rend null sur un identifiant qui n’en est pas un', async () => {
      // Un 500 ici transformerait une faute de frappe d'URL en incident.
      await expect(
        service.dossierDeLEleve(ECOLE_A.toString(), 'pas-un-objectid'),
      ).resolves.toBeNull();
    });
  });

  /*
   * Envoi des identifiants aux parents.
   *
   * La direction recopiait un mot de passe provisoire à la main pour le
   * dicter au téléphone. Ce qui compte ici : l'adresse visée appartient bien
   * à un parent de CET enfant — sinon la route deviendrait un envoyeur de
   * courriels arbitraire au nom de l'école.
   */
  describe('identifiants des parents', () => {
    async function inscrit() {
      await sectionModel.create({
        ecoleId: ECOLE_A,
        nom: 'PS A',
        niveau: 'PS',
        capacite: 25,
        anneeScol: '2026-2027',
        active: true,
      });
      const depot = await service.deposer(
        'ladoniso',
        dossierPS({
          parents: {
            pere: {
              prenom: 'Adama',
              nom: 'Coulibaly',
              telephone: '+22370000001',
              email: 'adama@example.ml',
            },
            mere: {
              prenom: 'Mariam',
              nom: 'Traoré',
              telephone: '+22370000002',
            },
          },
        }),
      );
      const ecole = ECOLE_A.toString();
      await service.changerStatut(
        ecole,
        depot.id,
        'EN_INSTRUCTION',
        'dir@l.ml',
      );
      await service.changerStatut(
        ecole,
        depot.id,
        'ACCEPTE_SOUS_RESERVE_PAIEMENT',
        'dir@l.ml',
      );
      await preparerAdmission(depot.id);
      await validerToutesLesPieces(depot.id);
      const res = await service.inscrireDepuisDossier(
        ecole,
        depot.id,
        'dir@l.ml',
      );
      return {
        ...depot,
        acces: res.comptesParents.find((c) => c.statut === 'CREE')!,
      };
    }

    it('ne transmet que le premier accès du compte créé pour ce dossier', async () => {
      const depot = await inscrit();
      const email = depot.acces.email!;
      const envoyer = (motDePasseTemporaire?: string) =>
        service.envoyerIdentifiantsParents(String(ECOLE_A), depot.id, [
          { email, motDePasseTemporaire },
        ]);
      expect((await envoyer()).envoyes).toBe(0);
      expect((await envoyer('invalide')).envoyes).toBe(0);
      expect((await envoyer(depot.acces.motDePasseTemporaire)).envoyes).toBe(1);
      await userModel.updateOne({ email }, { mustChangePassword: false });
      expect((await envoyer(depot.acces.motDePasseTemporaire)).envoyes).toBe(0);
    });

    it('refuse une adresse étrangère à l’enfant', async () => {
      // Sans ce contrôle, la route expédierait n'importe quoi à n'importe qui
      // au nom de l'école.
      const depot = await inscrit();

      const bilan = await service.envoyerIdentifiantsParents(
        ECOLE_A.toString(),
        depot.id,
        [{ email: 'inconnu@example.ml', motDePasseTemporaire: 'Prov1234' }],
      );

      expect(bilan.envoyes).toBe(0);
      expect(bilan.echecs[0].motif).toMatch(/pas rattachée/);
    });

    it('refuse tant que l’enfant n’est pas inscrit', async () => {
      const depot = await service.deposer('ladoniso', dossierPS());

      await expect(
        service.envoyerIdentifiantsParents(ECOLE_A.toString(), depot.id, [
          { email: 'adama@example.ml' },
        ]),
      ).rejects.toThrow(/inscrivez-le/);
    });
  });

  describe('complétude à l’inscription', () => {
    async function accepte() {
      await sectionModel.create({
        ecoleId: ECOLE_A,
        nom: 'PS A',
        niveau: 'PS',
        capacite: 25,
        anneeScol: '2026-2027',
        active: true,
      });
      const depot = await service.deposer('ladoniso', dossierPS());
      const ecole = ECOLE_A.toString();
      await service.changerStatut(
        ecole,
        depot.id,
        'EN_INSTRUCTION',
        'dir@l.ml',
      );
      await service.changerStatut(
        ecole,
        depot.id,
        'ACCEPTE_SOUS_RESERVE_PAIEMENT',
        'dir@l.ml',
      );
      // L'entretien est un prérequis DISTINCT : ces tests portent sur les
      // pièces, il est donc tenu pour fait.
      await preparerAdmission(depot.id);
      return depot;
    }

    it('refuse d’inscrire un dossier dont une pièce obligatoire manque', async () => {
      const depot = await accepte();

      await expect(
        service.inscrireDepuisDossier(ECOLE_A.toString(), depot.id, 'dir@l.ml'),
      ).rejects.toThrow(/Dossier incomplet/);

      // Rien n'a été entamé côté admission : l'éventuelle fiche provisoire
      // ouverte pour les frais reste inactive et sans classe.
      expect(
        await eleveModel.countDocuments({
          prenom: 'Awa',
          actif: true,
        }),
      ).toBe(0);
      expect(
        await eleveModel.countDocuments({
          prenom: 'Awa',
          sectionId: { $exists: true, $ne: null },
        }),
      ).toBe(0);
      const relu = await dossierModel.findById(depot.id).lean();
      expect(relu!.statut).toBe('ACCEPTE_SOUS_RESERVE_PAIEMENT');
    });

    /**
     * Le cas précis que la garde vient fermer : le dossier a été accepté
     * complet, puis une pièce a été refusée. L'état reste « accepté » — c'est
     * voulu, la décision d'admission tient — mais l'inscription, elle, doit
     * s'arrêter.
     */
    it('bloque quand une pièce est refusée APRÈS l’acceptation', async () => {
      await sectionModel.create({
        ecoleId: ECOLE_A,
        nom: 'PS A',
        niveau: 'PS',
        capacite: 25,
        anneeScol: '2026-2027',
        active: true,
      });
      const depot = await service.deposer('ladoniso', dossierPS());
      const ecole = ECOLE_A.toString();
      await validerToutesLesPieces(depot.id);
      await service.changerStatut(
        ecole,
        depot.id,
        'EN_INSTRUCTION',
        'dir@l.ml',
      );
      await service.changerStatut(
        ecole,
        depot.id,
        'ACCEPTE_SOUS_RESERVE_PAIEMENT',
        'dir@l.ml',
      );
      await preparerAdmission(depot.id);

      const liste = await pieces.listerPourDossier(ecole, depot.id);
      const acte = liste.pieces.find((p) => p.code === 'EXTRAIT_NAISSANCE')!;
      await pieces.refuser(ecole, acte.id, 'Document illisible', 'dir@l.ml');

      // L'état d'admission n'a PAS bougé — c'est là tout le piège.
      const relu = await dossierModel.findById(depot.id).lean();
      expect(relu!.statut).toBe('ACCEPTE_SOUS_RESERVE_PAIEMENT');

      await expect(
        service.inscrireDepuisDossier(ecole, depot.id, 'dir@l.ml'),
      ).rejects.toThrow(/Dossier incomplet/);
    });

    it('nomme les pièces qui manquent, pour que la direction sache quoi réclamer', async () => {
      const depot = await accepte();

      await expect(
        service.inscrireDepuisDossier(ECOLE_A.toString(), depot.id, 'dir@l.ml'),
      ).rejects.toThrow(/Extrait d'acte de naissance/);
    });

    /**
     * La dérogation existe parce que rien ne la remplace : « reportée » n'est
     * posé qu'automatiquement, pour une pièce déjà fournie l'an passé. Un
     * enfant dont l'acte est en réédition à la mairie serait sinon
     * inscriptible nulle part.
     */
    it('inscrit malgré tout sur dérogation explicite, et la trace', async () => {
      const depot = await accepte();

      const res = await service.inscrireDepuisDossier(
        ECOLE_A.toString(),
        depot.id,
        'dir@l.ml',
        undefined,
        undefined,
        true,
      );

      expect(res.sectionNom).toBe('PS A');
      const relu = await dossierModel.findById(depot.id).lean();
      expect(relu!.statut).toBe('INSCRIT');

      const inscription = relu!.historique.find((h) => h.vers === 'INSCRIT')!;
      expect(inscription.motif).toContain('Dérogation');
      expect(inscription.motif).toContain("Extrait d'acte de naissance");
      expect(inscription.par).toBe('dir@l.ml');
    });

    it('consigne ensemble la correction de classe et la dérogation', async () => {
      await sectionModel.create({
        ecoleId: ECOLE_A,
        nom: 'MS A',
        niveau: 'MS',
        capacite: 25,
        anneeScol: '2026-2027',
        active: true,
      });
      const depot = await accepte();

      await service.inscrireDepuisDossier(
        ECOLE_A.toString(),
        depot.id,
        'dir@l.ml',
        undefined,
        'MS',
        true,
      );

      const relu = await dossierModel.findById(depot.id).lean();
      const inscription = relu!.historique.find((h) => h.vers === 'INSCRIT')!;
      // Les deux écarts sont lisibles, aucun n'efface l'autre.
      expect(inscription.motif).toContain('Niveau corrigé');
      expect(inscription.motif).toContain('Dérogation');
    });

    it('n’invente pas de dérogation quand le dossier est complet', async () => {
      const depot = await accepte();
      await validerToutesLesPieces(depot.id);

      await service.inscrireDepuisDossier(
        ECOLE_A.toString(),
        depot.id,
        'dir@l.ml',
        undefined,
        undefined,
        // Le drapeau est là, mais il n'a rien à couvrir.
        true,
      );

      const relu = await dossierModel.findById(depot.id).lean();
      const inscription = relu!.historique.find((h) => h.vers === 'INSCRIT')!;
      expect(inscription.motif).toBeNull();
    });

    /**
     * Les dossiers antérieurs au suivi documentaire n'ont aucune pièce. Les
     * bloquer les rendrait ininscriptibles pour toujours.
     */
    it('régénère les pièces absentes et refuse l’inscription sans dérogation', async () => {
      const depot = await accepte();
      await pieceModel.deleteMany({ dossierId: new Types.ObjectId(depot.id) });
      await expect(
        service.inscrireDepuisDossier(ECOLE_A.toString(), depot.id, 'dir@l.ml'),
      ).rejects.toMatchObject({ response: { code: 'DOSSIER_INCOMPLET' } });
      expect(
        await pieceModel.countDocuments({
          dossierId: new Types.ObjectId(depot.id),
        }),
      ).toBeGreaterThan(0);
    });
  });

  // ── Entretien de présentation ──────────────────────────────────────────

  /**
   * Depuis que la fiche en ligne ne collecte plus ni consentements ni
   * engagement, l'entretien est leur UNIQUE porte d'entrée — et le seul
   * moment où le registre ARTCI peut être alimenté. D'où le blocage.
   */
  describe('entretien de présentation', () => {
    async function accepte() {
      await sectionModel.create({
        ecoleId: ECOLE_A,
        nom: 'PS A',
        niveau: 'PS',
        capacite: 25,
        anneeScol: '2026-2027',
        active: true,
      });
      const depot = await service.deposer('ladoniso', dossierPS());
      const ecole = ECOLE_A.toString();
      await validerToutesLesPieces(depot.id);
      await service.changerStatut(
        ecole,
        depot.id,
        'EN_INSTRUCTION',
        'dir@l.ml',
      );
      await service.changerStatut(
        ecole,
        depot.id,
        'ACCEPTE_SOUS_RESERVE_PAIEMENT',
        'dir@l.ml',
      );
      return depot;
    }

    it('refuse l’inscription tant que l’entretien n’a pas eu lieu', async () => {
      const depot = await accepte();

      await expect(
        service.inscrireDepuisDossier(ECOLE_A.toString(), depot.id, 'dir@l.ml'),
      ).rejects.toMatchObject({
        response: { code: 'ENTRETIEN_REQUIS' },
      });

      // Rien n'a été entamé côté admission : l'éventuelle fiche provisoire
      // ouverte pour les frais reste inactive et sans classe.
      expect(
        await eleveModel.countDocuments({
          prenom: 'Awa',
          actif: true,
        }),
      ).toBe(0);
      expect(
        await eleveModel.countDocuments({
          prenom: 'Awa',
          sectionId: { $exists: true, $ne: null },
        }),
      ).toBe(0);
      const relu = await dossierModel.findById(depot.id).lean();
      expect(relu!.statut).toBe('ACCEPTE_SOUS_RESERVE_PAIEMENT');
    });

    /**
     * La dérogation « pièces » ne doit PAS ouvrir l'inscription : les deux
     * gardes sont indépendantes, et l'entretien n'en a aucune.
     */
    it('ne se laisse pas contourner par la dérogation sur les pièces', async () => {
      const depot = await accepte();
      await pieceModel.deleteMany({ dossierId: new Types.ObjectId(depot.id) });

      await expect(
        service.inscrireDepuisDossier(
          ECOLE_A.toString(),
          depot.id,
          'dir@l.ml',
          undefined,
          undefined,
          true,
        ),
      ).rejects.toMatchObject({ response: { code: 'ENTRETIEN_REQUIS' } });
    });

    describe('brouillon et validation', () => {
      /** Entretien partiel : deux réponses obtenues, le reste en attente. */
      const partiel = {
        vaccinationsAJour: true,
        droitImage: false,
      } as never;

      it('enregistre un brouillon sans attester l’entretien', async () => {
        const depot = await accepte();

        const res = await service.enregistrerEntretien(
          ECOLE_A.toString(),
          depot.id,
          'dir@l.ml',
          partiel,
        );

        expect(res.valide).toBe(false);
        const relu = await dossierModel.findById(depot.id).lean();
        // Les réponses obtenues sont conservées…
        expect(relu!.autorisations!.vaccinationsAJour).toBe(true);
        expect(relu!.autorisations!.droitImage).toBe(false);
        // …les autres restent des questions ouvertes, pas des refus.
        expect(relu!.autorisations!.initiationIslamique).toBeNull();
        expect(relu!.autorisations!.reglementInterieurAccepte).toBeNull();
        expect(relu!.financier!.engagementAccepte).toBeNull();
        // Et l'entretien n'est pas attesté : l'inscription reste fermée.
        expect(relu!.entretien).toBeNull();
      });

      it('laisse un brouillon compter dans la complétude, sans le résoudre', async () => {
        const depot = await accepte();
        await service.enregistrerEntretien(
          ECOLE_A.toString(),
          depot.id,
          'dir@l.ml',
          partiel,
        );

        const c = await completudeService.pourDossier(
          ECOLE_A.toString(),
          depot.id,
        );
        const codes = c.manquants.map((m) => m.code);
        // Répondu : sort de la liste.
        expect(codes).not.toContain('SANTE_VACCINATIONS');
        // Refusé explicitement : c'est une décision, elle sort aussi.
        expect(codes).not.toContain('ARTCI_DROIT_IMAGE');
        // Sans réponse : reste à faire.
        expect(codes).toContain('ARTCI_INITIATION');
        expect(codes).toContain('ARTCI_REGLEMENT');
      });

      it('refuse de valider tant qu’une réponse manque, et dit lesquelles', async () => {
        const depot = await accepte();

        await expect(
          service.enregistrerEntretien(
            ECOLE_A.toString(),
            depot.id,
            'dir@l.ml',
            {
              ...(partiel as object),
              valide: true,
            } as never,
          ),
        ).rejects.toThrow(/initiation islamique/);
      });

      it('n’ouvre pas l’inscription sur un brouillon', async () => {
        const depot = await accepte();
        await service.enregistrerEntretien(
          ECOLE_A.toString(),
          depot.id,
          'dir@l.ml',
          partiel,
        );
        await validerToutesLesPieces(depot.id);

        await expect(
          service.inscrireDepuisDossier(
            ECOLE_A.toString(),
            depot.id,
            'dir@l.ml',
            undefined,
            undefined,
            true,
          ),
        ).rejects.toMatchObject({ response: { code: 'ENTRETIEN_REQUIS' } });
      });

      it('invalide l’attestation quand un brouillon suit une validation', async () => {
        const depot = await accepte();
        await menerEntretien(depot.id);

        await service.enregistrerEntretien(
          ECOLE_A.toString(),
          depot.id,
          'dir@l.ml',
          { ...(partiel as object) } as never,
        );

        const relu = await dossierModel.findById(depot.id).lean();
        // Les nouvelles réponses doivent être validées avant l’admission.
        expect(relu!.entretien).toBeNull();
        expect(relu!.autorisations!.vaccinationsAJour).toBe(true);
      });
    });

    it('écrit consentements, santé et engagement sur le dossier', async () => {
      const depot = await accepte();

      await service.enregistrerEntretien(
        ECOLE_A.toString(),
        depot.id,
        'bintou@ladoniso.ml',
        {
          droitImage: false,
          initiationIslamique: true,
          activitesSorties: true,
          retraitParPersonnesAutorisees: true,
          reglementInterieurAccepte: true,
          vaccinationsAJour: true,
          autorisationDoliprane: true,
          modePaiement: 'trimestriel',
          engagementAccepte: true,
          valide: true,
          signataireNom: 'Mariam Traoré',
        } as never,
      );

      const relu = await dossierModel.findById(depot.id).lean();
      expect(relu!.autorisations!.droitImage).toBe(false);
      expect(relu!.autorisations!.initiationIslamique).toBe(true);
      // Le seuil accompagne l'autorisation qu'il qualifie.
      expect(relu!.autorisations!.seuilTemperatureDoliprane).toBe(38.5);
      expect(relu!.financier!.modePaiement).toBe('trimestriel');
      expect(relu!.entretien!.faitPar).toBe('bintou@ladoniso.ml');
      expect(relu!.entretien!.signataireNom).toBe('Mariam Traoré');
    });

    it('ne perd pas le premier versement quand l’entretien est enregistré après l’encaissement', async () => {
      const depot = await accepte();

      await service.enregistrerVersement(
        ECOLE_A.toString(),
        depot.id,
        { montant: 20_000, moyen: 'mobile_money', reference: 'OM-55' },
        'dir@l.ml',
      );
      await menerEntretien(depot.id, { modePaiement: 'trimestriel' });

      const relu = await dossierModel.findById(depot.id).lean();
      expect(relu!.financier!.modePaiement).toBe('trimestriel');
      expect(relu!.financier!.premierVersement).toMatchObject({
        montant: 20_000,
        moyen: 'mobile_money',
        reference: 'OM-55',
      });
    });

    it('n’attribue pas de seuil quand le Doliprane est refusé', async () => {
      const depot = await accepte();

      await menerEntretien(depot.id, { autorisationDoliprane: false });

      const relu = await dossierModel.findById(depot.id).lean();
      expect(relu!.autorisations!.autorisationDoliprane).toBe(false);
      expect(relu!.autorisations!.seuilTemperatureDoliprane).toBeNull();
    });

    it('se corrige : c’est le dernier entretien qui fait foi', async () => {
      const depot = await accepte();
      await menerEntretien(depot.id, { droitImage: true });

      await menerEntretien(depot.id, { droitImage: false });

      const relu = await dossierModel.findById(depot.id).lean();
      expect(relu!.autorisations!.droitImage).toBe(false);
    });

    /** L'entretien précède la décision, il ne la corrige pas après coup. */
    it('refuse de modifier l’entretien d’un dossier tranché', async () => {
      const depot = await accepte();
      await preparerAdmission(depot.id);
      await service.inscrireDepuisDossier(
        ECOLE_A.toString(),
        depot.id,
        'dir@l.ml',
      );

      await expect(menerEntretien(depot.id)).rejects.toThrow(/INSCRIT/);
    });

    /**
     * Le parent présent à l'entretien a signé devant témoin : c'est lui que
     * le registre doit porter, pas le premier nom listé au dossier.
     */
    it('porte le signataire de l’entretien dans le registre', async () => {
      const depot = await accepte();
      await preparerAdmission(depot.id, { signataireNom: 'Adama Coulibaly' });

      await service.inscrireDepuisDossier(
        ECOLE_A.toString(),
        depot.id,
        'dir@l.ml',
      );

      const consentement = await consentementModel
        .findOne({ ecoleId: ECOLE_A, type: 'DROIT_IMAGE' })
        .lean();
      expect(consentement!.signataireNom).toBe('Adama Coulibaly');
    });
  });

  // ── Complétude du dossier ──────────────────────────────────────────────

  describe('complétude', () => {
    async function inscrire(
      niveau: string,
      nomSection: string,
      overrides = {},
    ) {
      await sectionModel.create({
        ecoleId: ECOLE_A,
        nom: nomSection,
        niveau,
        capacite: 25,
        anneeScol: '2026-2027',
        active: true,
      });
      const depot = await service.deposer('ladoniso', dossierPS(overrides));
      const ecole = ECOLE_A.toString();
      await validerToutesLesPieces(depot.id);
      await service.changerStatut(
        ecole,
        depot.id,
        'EN_INSTRUCTION',
        'dir@l.ml',
      );
      await service.changerStatut(
        ecole,
        depot.id,
        'ACCEPTE_SOUS_RESERVE_PAIEMENT',
        'dir@l.ml',
      );
      await preparerAdmission(depot.id);
      return service.inscrireDepuisDossier(ecole, depot.id, 'dir@l.ml');
    }

    /**
     * Sans écriture du score à l'inscription, la vue école afficherait un
     * dossier « vide » alors qu'il vient précisément d'être rempli.
     */
    it('écrit le score sur la fiche élève dès l’inscription', async () => {
      const res = await inscrire('PS', 'PS A');

      const eleve = await eleveModel.findById(res.eleveId).lean();
      expect(eleve!.completude).toBeTruthy();
      expect(eleve!.completude!.score).toBeGreaterThan(0);
      expect(eleve!.completude!.calculeLe).toBeInstanceOf(Date);
    });

    /**
     * L'entretien alimente consentements et santé : un dossier instruit de
     * bout en bout doit valoir nettement mieux qu'un dossier vide.
     */
    it('reflète ce que l’entretien a apporté', async () => {
      const res = await inscrire('PS', 'PS A');

      const eleve = await eleveModel.findById(res.eleveId).lean();
      expect(eleve!.completude!.score).toBeGreaterThanOrEqual(60);
    });

    /**
     * US-INS-13 : les habitudes de crèche quittent le dossier, figé après
     * décision, pour la fiche élève que l'équipe tient à jour.
     */
    it('projette les habitudes de crèche sur la fiche élève', async () => {
      const res = await inscrire('NIDO', 'NIDO A', {
        niveauDemande: 'NIDO',
        formuleHoraire: 'journee_complete_cantine',
        enfant: {
          prenom: 'Fatoumata',
          nom: 'Diarra',
          dateNaissance: '2025-06-01',
          genre: 'Fille',
          villeNaissance: 'Bamako',
          paysNaissance: 'Mali',
          nationalite: 'Malienne',
        },
        creche: {
          nombreBiberons: '3',
          couches: 'journee',
          toilettes: 'accompagne',
        },
      });

      const eleve = await eleveModel.findById(res.eleveId).lean();
      expect(eleve!.creche).toMatchObject({ nombreBiberons: '3' });
    });
  });
  /*
   * Portail famille.
   *
   * Ce que ces tests protègent tient en une phrase : un parent suit un
   * DOSSIER, il n'est rattaché à aucun ÉLÈVE tant que la direction n'a pas
   * inscrit l'enfant. Toute la conception en découle — deux liens distincts,
   * `dossier.comptesFamille` et `eleve.parentIds`.
   */
  describe('portail famille', () => {
    const COMPTE_PARENT = new Types.ObjectId();
    const AUTRE_PARENT = new Types.ObjectId();

    beforeEach(async () => {
      await userModel.create({
        _id: COMPTE_PARENT,
        email: 'adama.audit@example.ml',
        passwordHash: 'hash',
        roles: ['PARENT'],
        ecoleId: String(ECOLE_A),
      });
    });
    async function classePS() {
      await sectionModel.create({
        ecoleId: ECOLE_A,
        nom: 'PS A',
        niveau: 'PS',
        capacite: 25,
        anneeScol: '2026-2027',
        active: true,
      });
    }

    it('rattache le dossier déposé depuis une session parent', async () => {
      const depot = await service.deposer('ladoniso', dossierPS(), {
        userId: COMPTE_PARENT.toString(),
      });

      const mes = await service.mesDossiers(
        COMPTE_PARENT.toString(),
        ECOLE_A.toString(),
      );
      expect(mes).toHaveLength(1);
      expect(mes[0].numeroDossier).toBe(depot.numeroDossier);
      expect(mes[0].inscrit).toBe(false);
    });

    it('rattache un dossier déjà déposé sur numéro + date de naissance', async () => {
      const payload = dossierPS() as any;
      payload.parents.pere.email = 'adama.audit@example.ml';
      const depot = await service.deposer('ladoniso', payload);

      const vu = await service.rattacherAMonCompte(
        COMPTE_PARENT.toString(),
        ECOLE_A.toString(),
        depot.numeroDossier,
        '2023-04-12',
      );

      expect(vu.numeroDossier).toBe(depot.numeroDossier);
      expect(
        await service.mesDossiers(COMPTE_PARENT.toString(), ECOLE_A.toString()),
      ).toHaveLength(1);
    });

    it('laisse une trace du rattachement dans l’historique du dossier', async () => {
      // Le rattachement ouvre le dossier — coordonnées comprises — au compte
      // qui réussit le couple. La direction doit pouvoir constater qui.
      const payload = dossierPS() as any;
      payload.parents.pere.email = 'adama.audit@example.ml';
      const depot = await service.deposer('ladoniso', payload);

      await service.rattacherAMonCompte(
        COMPTE_PARENT.toString(),
        ECOLE_A.toString(),
        depot.numeroDossier,
        '2023-04-12',
        'Famille — parent@test.ml',
      );
      // Rejoué : le compte y est déjà, aucune seconde ligne ne doit s'ajouter.
      await service.rattacherAMonCompte(
        COMPTE_PARENT.toString(),
        ECOLE_A.toString(),
        depot.numeroDossier,
        '2023-04-12',
        'Famille — parent@test.ml',
      );

      const enBase = await dossierModel.findById(depot.id).lean();
      const rattachements = (enBase!.historique ?? []).filter((h) =>
        h.motif?.includes('rattaché à un compte famille'),
      );
      expect(rattachements).toHaveLength(1);
      expect(rattachements[0].par).toBe('Famille — parent@test.ml');
      // Et le compte ne figure qu'une fois parmi les suiveurs.
      expect(enBase!.comptesFamille).toHaveLength(1);
    });

    it('refuse le rattachement sur une date de naissance qui ne correspond pas', async () => {
      const depot = await service.deposer('ladoniso', dossierPS());

      await expect(
        service.rattacherAMonCompte(
          COMPTE_PARENT.toString(),
          ECOLE_A.toString(),
          depot.numeroDossier,
          '2020-01-01',
        ),
      ).rejects.toThrow(/Aucun dossier/);
    });

    it('rend introuvable le dossier d’une autre famille de la même école', async () => {
      const depot = await service.deposer('ladoniso', dossierPS(), {
        userId: COMPTE_PARENT.toString(),
      });

      // Même école, mais pas le même foyer : appartenir à l'établissement ne
      // donne aucun droit sur le dossier du voisin.
      await expect(
        service.detailFamille(AUTRE_PARENT.toString(), depot.id),
      ).rejects.toThrow(/introuvable/);
    });

    it('ne rattache le parent à aucun élève avant la validation', async () => {
      await service.deposer('ladoniso', dossierPS(), {
        userId: COMPTE_PARENT.toString(),
      });

      const elevesDuParent = await eleveModel
        .find({ parentIds: COMPTE_PARENT })
        .lean();
      expect(elevesDuParent).toHaveLength(0);
    });

    it('rattache le parent à l’élève au moment où la direction inscrit', async () => {
      await classePS();
      const depot = await service.deposer('ladoniso', dossierPS(), {
        userId: COMPTE_PARENT.toString(),
      });
      const ecole = ECOLE_A.toString();
      await service.changerStatut(
        ecole,
        depot.id,
        'EN_INSTRUCTION',
        'dir@l.ml',
      );
      await service.changerStatut(
        ecole,
        depot.id,
        'ACCEPTE_SOUS_RESERVE_PAIEMENT',
        'dir@l.ml',
      );
      await preparerAdmission(depot.id);
      await validerToutesLesPieces(depot.id);

      const res = await service.inscrireDepuisDossier(
        ecole,
        depot.id,
        'dir@l.ml',
      );

      const eleve = await eleveModel.findById(res.eleveId).lean();
      expect((eleve!.parentIds ?? []).map((p) => p.toString())).toContain(
        COMPTE_PARENT.toString(),
      );
    });

    it('n’accepte de la famille que les champs de la liste blanche', async () => {
      const depot = await service.deposer('ladoniso', dossierPS(), {
        userId: COMPTE_PARENT.toString(),
      });

      await service.majParFamille(
        COMPTE_PARENT.toString(),
        depot.id,
        {
          niveauDemande: 'CM2',
          enfant: { villeNaissance: 'Sikasso', dateNaissance: '2019-01-01' },
          contactsUrgence: [
            { nomComplet: 'Aminata Traoré', telephone: '+22370000099' },
          ],
        } as never,
        'Famille — parent@test.ml',
      );

      const apres = await service.detailFamille(
        COMPTE_PARENT.toString(),
        depot.id,
      );
      // Retenu : la ville de naissance et le contact d'urgence.
      expect(apres.enfant.villeNaissance).toBe('Sikasso');
      expect(apres.contactsUrgence).toHaveLength(1);
      // Écarté : le niveau commande le tarif et le référentiel de pièces ;
      // la date de naissance est la preuve d'accès au dossier.
      expect(apres.niveauDemande).toBe('PS');
      expect(apres.enfant.dateNaissance).toBe('2023-04-12');
    });

    it('préserve les champs de responsable que la famille ne voit pas', async () => {
      /*
       * `mettreAJourFiche` REMPLACE la liste des responsables. L'écran famille
       * n'affiche ni l'adresse, ni la situation familiale, ni l'autorité
       * parentale : sans fusion, chaque enregistrement les effaçait — et
       * remettait l'autorité parentale à `true`.
       */
      const depot = await service.deposer('ladoniso', dossierPS(), {
        userId: COMPTE_PARENT.toString(),
      });
      await service.mettreAJourFiche(ECOLE_A.toString(), depot.id, 'dir@l.ml', {
        responsables: [
          {
            type: 'pere',
            prenom: 'Adama',
            nom: 'Coulibaly',
            telephone: '+22370000001',
            adresse: 'Badalabougou, Bamako',
            situationFamiliale: 'Séparé',
            autoriteParentale: false,
          },
        ],
      } as never);

      await service.majParFamille(
        COMPTE_PARENT.toString(),
        depot.id,
        {
          responsables: [
            {
              type: 'pere',
              prenom: 'Adama',
              nom: 'Coulibaly',
              telephone: '+22370000042',
            },
          ],
        } as never,
        'Famille — parent@test.ml',
      );

      const apres = await service.detailFamille(
        COMPTE_PARENT.toString(),
        depot.id,
      );
      const pere = apres.responsables[0] as Record<string, unknown>;
      expect(pere.telephone).toBe('+22370000042');
      expect(pere.adresse).toBe('Badalabougou, Bamako');
      expect(pere.situationFamiliale).toBe('Séparé');
      expect(pere.autoriteParentale).toBe(false);
    });

    it('laisse la famille déclarer un responsable manquant', async () => {
      /*
       * Le père est FACULTATIF au dépôt. Sans cette possibilité, une famille
       * qui n'avait rempli que la mère ne pouvait plus jamais le déclarer, et
       * l'école gardait un dossier incomplet sans recours.
       */
      const depot = await service.deposer('ladoniso', dossierPS(), {
        userId: COMPTE_PARENT.toString(),
      });
      // On ramène le dossier à un seul responsable, comme un dépôt sans père.
      await service.mettreAJourFiche(ECOLE_A.toString(), depot.id, 'dir@l.ml', {
        responsables: [
          {
            type: 'mere',
            prenom: 'Mariam',
            nom: 'Traoré',
            telephone: '+22370000002',
          },
        ],
      } as never);

      await service.majParFamille(
        COMPTE_PARENT.toString(),
        depot.id,
        {
          responsables: [
            {
              type: 'mere',
              prenom: 'Mariam',
              nom: 'Traoré',
              telephone: '+22370000002',
            },
            {
              type: 'pere',
              prenom: 'Adama',
              nom: 'Coulibaly',
              telephone: '+22370000001',
            },
          ],
        } as never,
        'Famille — parent@test.ml',
      );

      const apres = await service.detailFamille(
        COMPTE_PARENT.toString(),
        depot.id,
      );
      expect(apres.responsables).toHaveLength(2);
      const pere = apres.responsables[1] as Record<string, unknown>;
      expect(pere.prenom).toBe('Adama');
      expect(pere.telephone).toBe('+22370000001');
    });

    it('ne laisse pas la famille retirer un responsable', async () => {
      // Le nombre de responsables commande le référentiel de pièces
      // d'identité : en retirer un ferait disparaître une pièce obligatoire.
      const depot = await service.deposer('ladoniso', dossierPS(), {
        userId: COMPTE_PARENT.toString(),
      });
      const avant = await service.detailFamille(
        COMPTE_PARENT.toString(),
        depot.id,
      );

      await service.majParFamille(
        COMPTE_PARENT.toString(),
        depot.id,
        { responsables: [] } as never,
        'Famille — parent@test.ml',
      );

      const apres = await service.detailFamille(
        COMPTE_PARENT.toString(),
        depot.id,
      );
      expect(apres.responsables).toHaveLength(avant.responsables.length);
    });

    it('prévient la direction qu’une famille a corrigé son dossier', async () => {
      /*
       * Sans notification, la correction n'existait que dans l'historique du
       * dossier — nulle part, donc, pour qui ne l'ouvre pas. Même défaut que
       * le dépôt silencieux corrigé en août.
       */
      await userModel.create({
        email: 'directrice@ladoniso.ml',
        passwordHash: 'x',
        roles: ['DIRECTEUR'],
        ecoleId: ECOLE_A.toString(),
      });
      const depot = await service.deposer('ladoniso', dossierPS(), {
        userId: COMPTE_PARENT.toString(),
      });
      notificationRules.dispatch.mockClear();

      await service.majParFamille(
        COMPTE_PARENT.toString(),
        depot.id,
        {
          contactsUrgence: [
            { nomComplet: 'Aminata Traoré', telephone: '+22370000099' },
          ],
        } as never,
        'Famille — parent@test.ml',
      );

      /*
       * Le répartiteur est un double dans ce spec : on vérifie ici qu'il est
       * saisi, avec la bonne audience et un identifiant d'événement groupé par
       * jour. Que la règle vise RÉELLEMENT quelqu'un se prouve dans
       * `notification-rules.service.spec.ts`, avec le vrai service.
       */
      const appels = notificationRules.dispatch.mock.calls
        .map(([e]) => e as Record<string, unknown>)
        .filter((e) => e.type === 'DOSSIER_MODIFIE_FAMILLE');
      expect(appels).toHaveLength(1);
      expect(String(appels[0].message)).toContain(depot.numeroDossier);
      expect(
        (appels[0].recipients as { directionAdmins?: string[] })
          .directionAdmins,
      ).toHaveLength(1);
      expect(String(appels[0].eventId)).toContain(
        new Date().toISOString().slice(0, 10),
      );
    });

    it('ne renvoie pas l’historique d’instruction en réponse à une correction', async () => {
      // La réponse du PATCH est une porte de sortie : elle doit passer par la
      // même projection que la lecture, sinon la liste blanche ne sert à rien.
      const depot = await service.deposer('ladoniso', dossierPS(), {
        userId: COMPTE_PARENT.toString(),
      });

      const reponse = (await service.majParFamille(
        COMPTE_PARENT.toString(),
        depot.id,
        {
          contactsUrgence: [
            { nomComplet: 'Aminata Traoré', telephone: '+22370000099' },
          ],
        } as never,
        'Famille — parent@test.ml',
      )) as unknown as Record<string, unknown>;

      expect(reponse.historique).toBeUndefined();
      expect(reponse.notificationsFamille).toBeUndefined();
      expect(reponse.numeroDossier).toBe(depot.numeroDossier);
    });

    it('ferme l’édition famille dès que la décision est prise', async () => {
      const depot = await service.deposer('ladoniso', dossierPS(), {
        userId: COMPTE_PARENT.toString(),
      });
      const ecole = ECOLE_A.toString();
      await service.changerStatut(
        ecole,
        depot.id,
        'EN_INSTRUCTION',
        'dir@l.ml',
      );
      await service.changerStatut(
        ecole,
        depot.id,
        'ACCEPTE_SOUS_RESERVE_PAIEMENT',
        'dir@l.ml',
      );

      await expect(
        service.majParFamille(
          COMPTE_PARENT.toString(),
          depot.id,
          { contactsUrgence: [] } as never,
          'Famille — parent@test.ml',
        ),
      ).rejects.toThrow(/plus modifiable/);
    });

    it('ne montre à la famille ni historique ni identité du menant d’entretien', async () => {
      const depot = await service.deposer('ladoniso', dossierPS(), {
        userId: COMPTE_PARENT.toString(),
      });
      await menerEntretien(depot.id);

      const vu = (await service.detailFamille(
        COMPTE_PARENT.toString(),
        depot.id,
      )) as unknown as Record<string, unknown>;

      expect(vu.historique).toBeUndefined();
      expect(vu.entretien).toBeUndefined();
      expect(vu.notificationsFamille).toBeUndefined();
      expect(vu.comptesFamille).toBeUndefined();
      // Elle voit en revanche QUE l'entretien a eu lieu.
      expect(vu.entretienFaitLe).not.toBeNull();
    });
  });

  describe('premier versement des frais', () => {
    async function pretAInscrire() {
      await sectionModel.create({
        ecoleId: ECOLE_A,
        nom: 'PS A',
        niveau: 'PS',
        capacite: 25,
        anneeScol: '2026-2027',
        active: true,
      });
      const depot = await service.deposer('ladoniso', dossierPS());
      const ecole = ECOLE_A.toString();
      await service.changerStatut(
        ecole,
        depot.id,
        'EN_INSTRUCTION',
        'dir@l.ml',
      );
      await service.changerStatut(
        ecole,
        depot.id,
        'ACCEPTE_SOUS_RESERVE_PAIEMENT',
        'dir@l.ml',
      );
      await menerEntretien(depot.id);
      await validerToutesLesPieces(depot.id);
      return depot;
    }

    it('exige un versement validé même en cas de dérogation documentaire', async () => {
      const depot = await pretAInscrire();
      await expect(
        service.inscrireDepuisDossier(
          String(ECOLE_A),
          depot.id,
          'dir',
          undefined,
          undefined,
          true,
        ),
      ).rejects.toMatchObject({
        response: { code: 'PREMIER_VERSEMENT_REQUIS' },
      });
      expect(await eleveModel.countDocuments({ actif: true })).toBe(0);
    });

    it('accepte la gratuité explicite de la grille publiée sans inventer de versement', async () => {
      const depot = await pretAInscrire();
      tarifFinancierActif = 0;
      const res = await service.inscrireDepuisDossier(
        String(ECOLE_A),
        depot.id,
        'dir',
      );
      expect(res.eleveId).toBeDefined();
    });

    it('traite une preuve dès le dépôt, refuse un justificatif et impute une seule fois un versement partiel', async () => {
      const ecole = String(ECOLE_A),
        parent = String(new Types.ObjectId());
      const depot = await service.deposer('ladoniso', dossierPS(), {
        userId: parent,
        ecoleId: ecole,
      });
      const fichier = {
        buffer: Buffer.from('%PDF-1.7'),
        mimetype: 'application/pdf',
        originalname: 'recu.pdf',
      } as Express.Multer.File;
      const envoyer = (user = parent) =>
        service.ajouterJustificatifVersement(user, depot.id, fichier);
      await expect(envoyer(String(new Types.ObjectId()))).rejects.toThrow(
        'introuvable',
      );
      await envoyer();
      expect((await service.lister(ecole, {})).items[0].preuveEnAttente).toBe(
        true,
      );
      await service.refuserJustificatif(
        ecole,
        depot.id,
        0,
        'Reçu illisible',
        'dir',
      );
      expect(
        (await service.detailFamille(parent, depot.id)).financier
          .justificatifs[0].motifRefus,
      ).toBe('Reçu illisible');
      await envoyer();
      await service.changerStatut(ecole, depot.id, 'EN_INSTRUCTION', 'dir');
      await service.changerStatut(
        ecole,
        depot.id,
        'ACCEPTE_SOUS_RESERVE_PAIEMENT',
        'dir',
      );
      await menerEntretien(depot.id);
      await validerToutesLesPieces(depot.id);
      await sectionModel.create({
        ecoleId: ECOLE_A,
        nom: 'PS A',
        niveau: 'PS',
        anneeScol: '2026-2027',
      });
      await expect(
        service.inscrireDepuisDossier(ecole, depot.id, 'dir'),
      ).rejects.toThrow('premier versement');
      const verifier = (justificatifIndex?: number, montant = 20000) =>
        service.enregistrerVersement(
          ecole,
          depot.id,
          { montant, moyen: 'mobile_money', justificatifIndex },
          'dir',
        );
      await expect(verifier()).rejects.toThrow('preuve');
      await expect(verifier(0)).rejects.toThrow('refusée');
      await expect(verifier(3)).rejects.toThrow('introuvable');
      await expect(verifier(1, 150000)).rejects.toThrow('dépasse');
      const concurrence = await Promise.allSettled([verifier(1), verifier(1)]);
      expect(concurrence.filter((r) => r.status === 'fulfilled')).toHaveLength(
        1,
      );
      const suivi = await service.detailFamille(parent, depot.id);
      expect(suivi.financier.premierVersement).toMatchObject({
        montant: 20000,
        justificatifIndex: 1,
      });
      expect(suivi.financier.resteAPayer).toBe(100000);
      expect(JSON.stringify(suivi)).not.toContain('cheminObjet');
      const res = await service.inscrireDepuisDossier(ecole, depot.id, 'dir');
      expect(
        await fraisModel.findOne({ eleveId: new Types.ObjectId(res.eleveId) }),
      ).toMatchObject({ statut: 'PARTIEL', montantPaye: 20000 });
      await expect(envoyer()).rejects.toThrow('fermé');
    });

    it('compte comme point bloquant tant que rien n’est encaissé', async () => {
      const depot = await service.deposer('ladoniso', dossierPS());

      const avant = await completudeService.pourDossier(
        ECOLE_A.toString(),
        depot.id,
      );
      expect(avant.manquants.map((m) => m.code)).toContain(
        'FINANCES_PREMIER_VERSEMENT',
      );

      await service.enregistrerVersement(
        ECOLE_A.toString(),
        depot.id,
        { montant: 20_000, moyen: 'especes' },
        'dir@l.ml',
      );

      const apres = await completudeService.pourDossier(
        ECOLE_A.toString(),
        depot.id,
      );
      expect(apres.manquants.map((m) => m.code)).not.toContain(
        'FINANCES_PREMIER_VERSEMENT',
      );
      expect(apres.score).toBeGreaterThan(avant.score);
    });

    it('refuse un second versement plutôt que d’écraser le premier', async () => {
      const depot = await service.deposer('ladoniso', dossierPS());
      await service.enregistrerVersement(
        ECOLE_A.toString(),
        depot.id,
        { montant: 20_000, moyen: 'especes' },
        'dir@l.ml',
      );

      await expect(
        service.enregistrerVersement(
          ECOLE_A.toString(),
          depot.id,
          { montant: 5_000, moyen: 'especes' },
          'dir@l.ml',
        ),
      ).rejects.toThrow(/déjà enregistré/);

      const dossier = await service.detail(ECOLE_A.toString(), depot.id);
      expect(
        (dossier.financier as { premierVersement: { montant: number } })
          .premierVersement.montant,
      ).toBe(20_000);
    });

    it('annonce le montant attendu et le reste à payer', async () => {
      // Le barème vit sur la CAMPAGNE : un tarif change d'une rentrée à
      // l'autre, et le lire ailleurs réécrirait le passé des dossiers déjà
      // instruits.
      await campagneModel.updateOne(
        { ecoleId: ECOLE_A, anneeScol: '2026-2027' },
        { $set: { fraisInscription: { INSCRIPTION: 50_000 } } },
      );
      const compte = new Types.ObjectId();
      const depot = await service.deposer('ladoniso', dossierPS(), {
        userId: compte.toString(),
      });

      await service.enregistrerVersement(
        ECOLE_A.toString(),
        depot.id,
        { montant: 20_000, moyen: 'especes' },
        'dir@l.ml',
      );

      const vu = await service.detailFamille(compte.toString(), depot.id);
      expect(vu.financier.montantAttendu).toBe(50_000);
      expect(vu.financier.resteAPayer).toBe(30_000);
    });

    it('enregistre et efface le barème depuis l’écran de campagne', async () => {
      const ecole = ECOLE_A.toString();

      await service.definirCampagne(ecole, '2026-2027', {
        fraisInscription: { INSCRIPTION: 50_000, REINSCRIPTION: 30_000 },
      } as never);
      const avec = await service.campagnePublique('ladoniso');
      expect(avec.fraisInscription).toEqual({
        INSCRIPTION: 50_000,
        REINSCRIPTION: 30_000,
      });

      // Un champ vidé EFFACE le barème : une école qui retire son tarif ne
      // veut pas continuer à l'annoncer aux familles.
      await service.definirCampagne(ecole, '2026-2027', {
        fraisInscription: {},
      } as never);
      const sans = await service.campagnePublique('ladoniso');
      expect(sans.fraisInscription).toEqual({
        INSCRIPTION: null,
        REINSCRIPTION: null,
      });
    });

    it('ne montre aucun montant quand l’école n’a pas fixé de barème', async () => {
      // Zéro passerait pour la gratuité : mieux vaut ne rien annoncer.
      const compte = new Types.ObjectId();
      const depot = await service.deposer('ladoniso', dossierPS(), {
        userId: compte.toString(),
      });

      const vu = await service.detailFamille(compte.toString(), depot.id);
      expect(vu.financier.montantAttendu).toBeNull();
      expect(vu.financier.resteAPayer).toBeNull();
    });

    it('ouvre la ligne de frais de l’élève avec le versement déjà encaissé', async () => {
      /*
       * Le versement vivait sur le dossier — la collection `frais` exige un
       * `eleveId` qui n'existe pas avant l'admission. Sans reprise, la
       * comptabilité repartait de zéro et une famille ayant versé 20 000 F
       * apparaissait comme n'ayant rien payé.
       */
      await campagneModel.updateOne(
        { ecoleId: ECOLE_A, anneeScol: '2026-2027' },
        { $set: { fraisInscription: { INSCRIPTION: 50_000 } } },
      );
      await sectionModel.create({
        ecoleId: ECOLE_A,
        nom: 'PS A',
        niveau: 'PS',
        capacite: 25,
        anneeScol: '2026-2027',
        active: true,
      });
      const depot = await service.deposer('ladoniso', dossierPS());
      const ecole = ECOLE_A.toString();
      await service.changerStatut(
        ecole,
        depot.id,
        'EN_INSTRUCTION',
        'dir@l.ml',
      );
      await service.changerStatut(
        ecole,
        depot.id,
        'ACCEPTE_SOUS_RESERVE_PAIEMENT',
        'dir@l.ml',
      );
      await menerEntretien(depot.id);
      await validerToutesLesPieces(depot.id);
      await service.enregistrerVersement(
        ecole,
        depot.id,
        { montant: 20_000, moyen: 'especes' },
        'dir@l.ml',
      );

      const res = await service.inscrireDepuisDossier(
        ecole,
        depot.id,
        'dir@l.ml',
      );

      /*
       * `Frais.eleveId` est déclaré `@Prop({ type: Types.ObjectId })`, ce que
       * Mongoose traite en Mixed : aucun cast n'est appliqué, et interroger
       * avec la chaîne rendue par le service ne trouve RIEN, en silence.
       */
      const frais = await fraisModel
        .findOne({
          eleveId: new Types.ObjectId(String(res.eleveId)),
          type: 'INSCRIPTION',
        })
        .lean();
      expect(frais).toMatchObject({
        montantDu: 50_000,
        montantPaye: 20_000,
        statut: 'PARTIEL',
        anneeScol: '2026-2027',
      });
    });

    it('rend le versement visible à la famille', async () => {
      const compte = new Types.ObjectId();
      const depot = await service.deposer('ladoniso', dossierPS(), {
        userId: compte.toString(),
      });

      await service.enregistrerVersement(
        ECOLE_A.toString(),
        depot.id,
        { montant: 20_000, moyen: 'mobile_money', reference: 'OM-4412' },
        'dir@l.ml',
      );

      const vu = await service.detailFamille(compte.toString(), depot.id);
      expect(vu.financier.premierVersement).toMatchObject({
        montant: 20_000,
        moyen: 'mobile_money',
      });
    });
  });
  describe('réinscription authentifiée dans la campagne', () => {
    const parent = new Types.ObjectId(),
      autre = new Types.ObjectId();
    const compte = { userId: parent.toString(), ecoleId: ECOLE_A.toString() };
    async function enfant(parentIds = [parent]) {
      return eleveModel.create({
        ecoleId: ECOLE_A,
        prenom: 'Enfant existant',
        nom: 'Famille',
        dateNaissance: new Date('2023-04-12'),
        genre: 'Fille',
        parentIds,
      });
    }
    it('réutilise l’identité vérifiée et garde un dossier en attente sans dupliquer l’élève', async () => {
      const eleve = await enfant();
      const response = await service.deposer(
        'ladoniso',
        dossierPS(),
        compte,
        eleve.id,
      );
      const dossier = await dossierModel.findById(response.id).lean();
      expect(response.typeDemande).toBe('REINSCRIPTION');
      expect(response.numeroDossier).toMatch(/^REI-/);
      expect(dossier!.eleveReinscriptionId!.toString()).toBe(eleve.id);
      expect(dossier!.eleveId).toBeNull();
      expect(dossier!.enfant.prenom).toBe('Enfant existant');
      expect(
        (await service.mesDossiers(parent.toString(), ECOLE_A.toString()))[0]
          .inscrit,
      ).toBe(false);
      expect(await eleveModel.countDocuments({})).toBe(1);
    });
    it('refuse l’enfant d’un autre parent et un portail d’une autre école', async () => {
      const eleve = await enfant([autre]);
      await expect(
        service.deposer('ladoniso', dossierPS(), compte, eleve.id),
      ).rejects.toThrow('Enfant introuvable');
      await expect(
        service.deposer('autre-ecole', dossierPS(), compte, eleve.id),
      ).rejects.toThrow('autre établissement');
      expect(await dossierModel.countDocuments({})).toBe(0);
    });
    it('une seule demande est créée si les deux parents soumettent en même temps', async () => {
      await userModel.create(
        [parent, autre].map((_id) => ({
          _id,
          email: String(_id) + '@example.test',
          passwordHash: 'hash',
          roles: ['PARENT'],
          ecoleId: String(ECOLE_A),
        })),
      );
      const eleve = await enfant([parent, autre]);
      const results = await Promise.all([
        service.deposer(
          'ladoniso',
          dossierPS({ idempotencyKey: 'parent-a' }),
          compte,
          eleve.id,
        ),
        service.deposer(
          'ladoniso',
          dossierPS({ idempotencyKey: 'parent-b' }),
          { userId: autre.toString(), ecoleId: ECOLE_A.toString() },
          eleve.id,
        ),
      ]);
      expect(results[0].id).toBe(results[1].id);
      expect(
        await dossierModel.countDocuments({ typeDemande: 'REINSCRIPTION' }),
      ).toBe(1);
      const dossier = await dossierModel.findById(results[0].id).lean();
      expect(dossier!.comptesFamille.map(String).sort()).toEqual(
        [String(parent), String(autre)].sort(),
      );
    });
    it('refuse les dépôts et les listes de réinscription d’une école suspendue', async () => {
      await schoolModel.updateOne(
        { _id: ECOLE_A },
        { $set: { statut: 'suspended' } },
      );
      await expect(service.deposer('ladoniso', dossierPS())).rejects.toThrow(
        'suspendu',
      );
      await expect(
        service.enfantsReinscription('ladoniso', compte),
      ).rejects.toThrow('suspendu');
      expect(await dossierModel.countDocuments({})).toBe(0);
    });
    it('applique les trois modes côté serveur', async () => {
      const eleve = await enfant();
      await campagneModel.updateOne(
        { ecoleId: ECOLE_A },
        { $set: { typesDemandeOuverts: ['INSCRIPTION'] } },
      );
      await expect(
        service.deposer('ladoniso', dossierPS(), compte, eleve.id),
      ).rejects.toThrow('réinscription');
      await campagneModel.updateOne(
        { ecoleId: ECOLE_A },
        { $set: { typesDemandeOuverts: ['REINSCRIPTION'] } },
      );
      await expect(
        service.deposer('ladoniso', dossierPS(), compte),
      ).rejects.toThrow('nouvelle inscription');
      expect(
        (await service.deposer('ladoniso', dossierPS(), compte, eleve.id))
          .typeDemande,
      ).toBe('REINSCRIPTION');
    });
    it('refuse les dates incohérentes et une sélection explicitement vide', async () => {
      await expect(
        service.definirCampagne(String(ECOLE_A), '2027-2028', {
          typesDemandeOuverts: [],
        }),
      ).rejects.toThrow();
      await expect(
        service.definirCampagne(String(ECOLE_A), '2027-2028', {
          dateOuverture: new Date('2027-09-10'),
          dateFermeture: new Date('2027-09-01'),
        }),
      ).rejects.toThrow('fermeture');
    });
    it('réadmet l’enfant existant dans la nouvelle classe sans nouvelle fiche', async () => {
      const eleve = await enfant();
      await sectionModel.create({
        ecoleId: ECOLE_A,
        nom: 'PS rentrée',
        niveau: 'PS',
        capacite: 25,
        anneeScol: '2026-2027',
        active: true,
      });
      const response = await service.deposer(
        'ladoniso',
        dossierPS(),
        compte,
        eleve.id,
      );
      await service.changerStatut(
        String(ECOLE_A),
        response.id,
        'EN_INSTRUCTION',
        'direction@test.invalid',
      );
      await service.changerStatut(
        String(ECOLE_A),
        response.id,
        'ACCEPTE_SOUS_RESERVE_PAIEMENT',
        'direction@test.invalid',
      );
      await validerToutesLesPieces(response.id);
      await preparerAdmission(response.id);
      await service.inscrireDepuisDossier(
        String(ECOLE_A),
        response.id,
        'direction@test.invalid',
      );
      const dossier = await dossierModel.findById(response.id).lean();
      expect(String(dossier!.eleveId)).toBe(eleve.id);
      expect(dossier!.statut).toBe('INSCRIT');
      expect(await eleveModel.countDocuments({})).toBe(1);
    });
  });
  describe('Régressions du parcours — règles métier et cohérence', () => {
    async function dossierAccepte(
      capacite = 25,
      payload = dossierPS(),
      compte?: { userId: string; ecoleId: string },
    ) {
      await sectionModel.create({
        ecoleId: ECOLE_A,
        nom: 'PS audit',
        niveau: 'PS',
        capacite,
        anneeScol: '2026-2027',
        active: true,
      });
      const depot = await service.deposer('ladoniso', payload, compte);
      await service.changerStatut(
        String(ECOLE_A),
        depot.id,
        'EN_INSTRUCTION',
        'audit',
      );
      await service.changerStatut(
        String(ECOLE_A),
        depot.id,
        'ACCEPTE_SOUS_RESERVE_PAIEMENT',
        'audit',
      );
      return depot;
    }

    it('autorise une correction après acceptation tant que l’enfant n’est pas inscrit', async () => {
      const depot = await dossierAccepte();
      const dossier = await dossierModel.findById(depot.id).lean();
      const eleve = await eleveModel.findById(dossier!.eleveId).lean();
      expect(dossier!.statut).toBe('ACCEPTE_SOUS_RESERVE_PAIEMENT');
      expect(eleve!.actif).toBe(false);
      await expect(
        service.mettreAJourFiche(String(ECOLE_A), depot.id, 'audit', {
          enfant: { villeNaissance: 'Sikasso' },
        } as never),
      ).resolves.toMatchObject({ enfant: { villeNaissance: 'Sikasso' } });
    });

    it('libère la classe lors de l’annulation d’une admission gratuite', async () => {
      const depot = await dossierAccepte();
      await menerEntretien(depot.id);
      await validerToutesLesPieces(depot.id);
      tarifFinancierActif = 0;
      await service.inscrireDepuisDossier(String(ECOLE_A), depot.id, 'audit');
      const inscrit = await dossierModel.findById(depot.id).lean();
      expect(inscrit!.statut).toBe('INSCRIT');
      expect(inscrit!.financier?.premierVersement).toBeFalsy();
      await service.changerStatut(String(ECOLE_A), depot.id, 'ANNULE', 'audit');
      const eleve = await eleveModel.findById(inscrit!.eleveId).lean();
      expect(eleve!.actif).toBe(false);
      expect(eleve!.sectionId).toBeFalsy();
    });

    it('invalide l’attestation d’entretien après un brouillon incomplet', async () => {
      const depot = await dossierAccepte();
      await menerEntretien(depot.id);
      await service.enregistrerEntretien(String(ECOLE_A), depot.id, 'audit', {
        valide: false,
      });
      const avant = await dossierModel.findById(depot.id).lean();
      expect(avant!.entretien).toBeNull();
      expect(avant!.autorisations?.droitImage).toBeNull();
      await validerToutesLesPieces(depot.id);
      await expect(
        service.inscrireDepuisDossier(String(ECOLE_A), depot.id, 'audit'),
      ).rejects.toMatchObject({ response: { code: 'ENTRETIEN_REQUIS' } });
    });

    it('oriente les paiements après inscription vers l’échéancier', async () => {
      const depot = await dossierAccepte();
      await preparerAdmission(depot.id);
      await validerToutesLesPieces(depot.id);
      await service.inscrireDepuisDossier(String(ECOLE_A), depot.id, 'audit');
      await expect(
        service.enregistrerVersement(
          String(ECOLE_A),
          depot.id,
          {
            montant: 10000,
            moyen: 'especes',
          },
          'audit',
        ),
      ).rejects.toThrow('échéancier');
      const dossier = await dossierModel.findById(depot.id).lean();
      expect(dossier!.financier!.premierVersement?.montant).toBe(10000);
      const frais = await fraisModel.find({ eleveId: dossier!.eleveId }).lean();
      expect(frais.length).toBeGreaterThan(0);
      expect(frais.reduce((sum, f) => sum + f.montantPaye, 0)).toBe(10000);
    });
    it('ne permet qu’une admission sur la dernière place malgré deux lectures simultanées', async () => {
      const premier = await dossierAccepte(1);
      const second = await service.deposer(
        'ladoniso',
        dossierPS({
          enfant: {
            prenom: 'Aminata',
            nom: 'Traoré',
            dateNaissance: '2023-04-12',
            genre: 'Fille',
          },
        }),
      );
      await service.changerStatut(
        String(ECOLE_A),
        second.id,
        'EN_INSTRUCTION',
        'audit',
      );
      await service.changerStatut(
        String(ECOLE_A),
        second.id,
        'ACCEPTE_SOUS_RESERVE_PAIEMENT',
        'audit',
      );
      for (const depot of [premier, second]) {
        await preparerAdmission(depot.id);
        await validerToutesLesPieces(depot.id);
      }
      // Imposer l'ordonnancement valide où les deux comptages précèdent les écritures.
      const compter = eleveModel.countDocuments.bind(eleveModel);
      let lectures = 0;
      let liberer!: () => void;
      const barriere = new Promise<void>((resolve) => {
        liberer = resolve;
      });
      const espion = jest
        .spyOn(eleveModel, 'countDocuments')
        .mockImplementation(((filtre: Record<string, unknown>) => {
          const query = compter(filtre);
          if (filtre.sectionId && filtre.actif === true && lectures < 2) {
            const executer = query.exec.bind(query);
            query.exec = (async () => {
              const resultat = await executer();
              lectures += 1;
              if (lectures === 2) liberer();
              await barriere;
              return resultat;
            }) as typeof query.exec;
          }
          return query;
        }) as typeof eleveModel.countDocuments);
      try {
        const resultats = await Promise.allSettled([
          service.inscrireDepuisDossier(String(ECOLE_A), premier.id, 'audit'),
          service.inscrireDepuisDossier(String(ECOLE_A), second.id, 'audit'),
        ]);
        expect(resultats.filter((r) => r.status === 'fulfilled')).toHaveLength(
          1,
        );
        expect(await compter({ ecoleId: ECOLE_A, actif: true })).toBe(1);
        expect(await dossierModel.countDocuments({ statut: 'INSCRIT' })).toBe(
          1,
        );
      } finally {
        espion.mockRestore();
      }
    });
    async function inscrireAudit(
      payload = dossierPS(),
      compte?: { userId: string; ecoleId: string },
    ) {
      const depot = await dossierAccepte(25, payload, compte);
      await preparerAdmission(depot.id);
      await validerToutesLesPieces(depot.id);
      const inscription = await service.inscrireDepuisDossier(
        String(ECOLE_A),
        depot.id,
        String(new Types.ObjectId()),
      );
      return { depot, inscription };
    }

    it.each(['pere', 'mere', 'tuteur'] as const)(
      'reprend le rôle %s du profil WhatsApp et rattache uniquement son compte malgré une autre adresse de contact',
      async (qualite) => {
        const parent = await userModel.create({
          email: 'compte.parent@example.ml',
          passwordHash: 'hash-conserve',
          prenom: 'Adama',
          nom: 'Coulibaly',
          roles: ['PARENT'],
          ecoleId: String(ECOLE_A),
          profilParent: { qualite },
        });
        const payload = dossierPS() as any;
        payload.parents[qualite] = {
          prenom: 'Adama',
          nom: 'Coulibaly',
          telephone: '+22370000001',
          email: 'contact@example.ml',
        };
        const portail = new DossierFamillePrefillService(
          userModel,
          crypto,
          service,
        );
        const compte = { userId: String(parent._id), ecoleId: String(ECOLE_A) };
        const depot = await portail.deposer('ladoniso', payload, compte);
        await sectionModel.create({
          ecoleId: ECOLE_A,
          nom: 'PS A',
          niveau: 'PS',
          anneeScol: '2026-2027',
          capacite: 25,
          active: true,
        });
        await service.changerStatut(
          compte.ecoleId,
          depot.id,
          'EN_INSTRUCTION',
          'audit',
        );
        await service.changerStatut(
          compte.ecoleId,
          depot.id,
          'ACCEPTE_SOUS_RESERVE_PAIEMENT',
          'audit',
        );
        await preparerAdmission(depot.id);
        await validerToutesLesPieces(depot.id);
        const inscription = await service.inscrireDepuisDossier(
          compte.ecoleId,
          depot.id,
          'audit',
        );
        const eleve = await eleveModel.findById(inscription.eleveId).lean();
        expect(eleve!.parentIds.map(String)).toEqual([compte.userId]);
        expect(
          String(
            eleve!.responsablesLegaux.find((r) => r.type === qualite)?.userId,
          ),
        ).toBe(compte.userId);
        expect(
          inscription.comptesParents.some((c) => c.motDePasseTemporaire),
        ).toBe(false);
        expect(await userModel.countDocuments({})).toBe(1);
      },
    );

    it('ne crée pas un deuxième accès pour un ancien dossier dont le déposant homonyme n’a pas de rôle confirmé', async () => {
      const parent = await userModel.create({
        email: 'parent@example.ml',
        prenom: 'Adama',
        nom: 'COULIBALY',
        passwordHash: 'hash',
        roles: ['PARENT'],
        ecoleId: String(ECOLE_A),
      });
      const payload = dossierPS() as any;
      payload.parents.pere.email = 'contact@example.ml';
      const compte = { userId: String(parent._id), ecoleId: String(ECOLE_A) };
      const portail = new DossierFamillePrefillService(
        userModel,
        crypto,
        service,
      );
      await expect(
        portail.deposer('ladoniso', payload, compte),
      ).rejects.toThrow('votre lien');
      const { inscription } = await inscrireAudit(payload, compte);
      expect(await userModel.countDocuments({})).toBe(1);
      expect(
        inscription.comptesParents.some((c) => c.motif?.includes('même nom')),
      ).toBe(true);
      const eleve = await eleveModel.findById(inscription.eleveId).lean();
      expect(eleve!.parentIds.map(String)).toEqual([compte.userId]);
      expect(
        eleve!.responsablesLegaux.find((r) => r.type === 'pere')?.userId,
      ).toBeFalsy();
    });

    it('relie le compte du déclarant sans doublon lorsque son adresse de contact diffère', async () => {
      const parent = await userModel.create({
        email: 'compte.parent@example.ml',
        passwordHash: 'hash-conserve',
        roles: ['PARENT'],
        ecoleId: String(ECOLE_A),
      });
      const payload = dossierPS() as any;
      payload.qualiteDeclarant = 'pere';
      payload.parents.pere.email = 'ancien.contact@example.ml';
      const { inscription } = await inscrireAudit(payload, {
        userId: String(parent._id),
        ecoleId: String(ECOLE_A),
      });
      const eleve = await eleveModel.findById(inscription.eleveId).lean();
      expect(await userModel.countDocuments({})).toBe(1);
      expect(eleve!.parentIds.map(String)).toEqual([String(parent._id)]);
      expect(
        String(
          eleve!.responsablesLegaux.find((r) => r.type === 'pere')!.userId,
        ),
      ).toBe(String(parent._id));
      expect((await userModel.findById(parent._id).lean())!.passwordHash).toBe(
        'hash-conserve',
      );
      expect(
        inscription.comptesParents.find((c) => c.statut === 'RATTACHE')!.email,
      ).toBe(parent.email);
    });

    it('donne priorité au compte de la mère quand les deux parents partagent son adresse de contact', async () => {
      const parent = await userModel.create({
        email: 'compte.mere@example.ml',
        passwordHash: 'hash',
        roles: ['PARENT'],
        ecoleId: String(ECOLE_A),
      });
      const payload = dossierPS() as any;
      payload.qualiteDeclarant = 'mere';
      payload.parents.pere.email = 'foyer@example.ml';
      payload.parents.mere.email = 'foyer@example.ml';
      const { inscription } = await inscrireAudit(payload, {
        userId: String(parent._id),
        ecoleId: String(ECOLE_A),
      });
      const eleve = await eleveModel.findById(inscription.eleveId).lean();
      expect(eleve!.parentIds.map(String)).toEqual([String(parent._id)]);
      expect(
        eleve!.responsablesLegaux.find((r) => r.type === 'pere')?.userId,
      ).toBeFalsy();
      expect(
        String(
          eleve!.responsablesLegaux.find((r) => r.type === 'mere')?.userId,
        ),
      ).toBe(String(parent._id));
      expect(await userModel.countDocuments({})).toBe(1);
    });

    it('renseigne le compte sur le responsable et ne duplique pas une adresse partagée', async () => {
      const payload = dossierPS() as any;
      payload.parents.pere.email = 'foyer@example.ml';
      payload.parents.mere.email = 'foyer@example.ml';
      const { inscription } = await inscrireAudit(payload);
      const eleve = await eleveModel.findById(inscription.eleveId).lean();
      expect(await userModel.countDocuments({})).toBe(1);
      expect(eleve!.parentIds).toHaveLength(1);
      expect(eleve!.responsablesLegaux.filter((r) => r.userId)).toHaveLength(1);
      expect(String(eleve!.responsablesLegaux[0].userId)).toBe(
        String(eleve!.parentIds[0]),
      );
    });

    it('refuse qu’un compte sans lien familial réclame le dossier avec numéro et naissance', async () => {
      const inconnu = await userModel.create({
        email: 'inconnu@example.ml',
        passwordHash: 'hash',
        roles: ['PARENT'],
        ecoleId: String(ECOLE_A),
      });
      const depot = await service.deposer('ladoniso', dossierPS());
      await expect(
        service.rattacherAMonCompte(
          String(inconnu._id),
          String(ECOLE_A),
          depot.numeroDossier,
          '2023-04-12',
        ),
      ).rejects.toThrow('pas associé');
      expect(
        (await dossierModel.findById(depot.id).lean())!.comptesFamille,
      ).toHaveLength(0);
    });

    it('ignore les comptes suiveurs d’une autre école sans leur ouvrir l’enfant', async () => {
      const autre = await userModel.create({
        email: 'autre@example.ml',
        passwordHash: 'hash',
        roles: ['PARENT'],
        ecoleId: String(ECOLE_B),
      });
      const depot = await dossierAccepte();
      await dossierModel.updateOne(
        { _id: depot.id },
        { $addToSet: { comptesFamille: autre._id } },
      );
      await preparerAdmission(depot.id);
      await validerToutesLesPieces(depot.id);
      const res = await service.inscrireDepuisDossier(
        String(ECOLE_A),
        depot.id,
        'audit',
      );
      expect(res.synchronisationAdmissionRequise).toBe(true);
      expect(
        (await eleveModel.findById(res.eleveId).lean())!.parentIds.map(String),
      ).not.toContain(String(autre._id));
    });

    it('reprend une finalisation échouée sans réaffecter l’enfant ni dupliquer les consentements', async () => {
      const depot = await dossierAccepte(1);
      await preparerAdmission(depot.id);
      await validerToutesLesPieces(depot.id);
      const rafraichir = jest
        .spyOn(completudeService, 'rafraichir')
        .mockRejectedValueOnce(new Error('incident temporaire'));
      try {
        const premier = await service.inscrireDepuisDossier(
          String(ECOLE_A),
          depot.id,
          'audit',
        );
        expect(premier.synchronisationAdmissionRequise).toBe(true);
        expect((await dossierModel.findById(depot.id).lean())!.statut).toBe(
          'INSCRIT',
        );
        const consentementsAvant = await consentementModel
          .find({ eleveId: premier.eleveId })
          .lean();
        const reprise = await service.inscrireDepuisDossier(
          String(ECOLE_A),
          depot.id,
          'audit',
        );
        expect(reprise.eleveId).toBe(premier.eleveId);
        expect(reprise.synchronisationAdmissionRequise).toBe(false);
        expect(await eleveModel.countDocuments({ actif: true })).toBe(1);
        const consentementsApres = await consentementModel
          .find({ eleveId: premier.eleveId })
          .lean();
        expect(consentementsApres.map((c) => c.historique.length)).toEqual(
          consentementsAvant.map((c) => c.historique.length),
        );
      } finally {
        rafraichir.mockRestore();
      }
    });

    it('retire aussi l’accès aux dossiers et empêche un ancien responsable de se rattacher à nouveau', async () => {
      const payload = dossierPS() as any;
      payload.parents.pere.email = 'ancien.parent@example.ml';
      const { depot, inscription } = await inscrireAudit(payload);
      const parent = await userModel
        .findOne({ email: 'ancien.parent@example.ml' })
        .lean();
      await dossierModel.updateOne(
        { _id: depot.id },
        { $addToSet: { comptesFamille: parent!._id } },
      );
      const eleve = await eleveModel.findById(inscription.eleveId).lean();
      const famille = new FamilleService(
        eleveModel,
        userModel,
        {
          encryptIfPresent: (v: string) => v ?? null,
          decryptIfPresent: (v: string) => v ?? null,
        } as never,
        {} as never,
        { assertCanAccessEleve: async () => undefined } as never,
        {} as never,
        dossierModel,
      );
      const gardes = eleve!.responsablesLegaux
        .filter((r) => r.type !== 'pere')
        .map((r) => ({
          id: String(r._id),
          type: r.type,
          prenom: r.prenom,
          nom: r.nom,
          telephone: r.telephone,
          email: r.email,
          adresse: r.adresse,
          situationFamiliale: null,
          autoriteParentale: r.autoriteParentale,
        }));
      await famille.updateFamille(
        inscription.eleveId,
        { responsablesLegaux: gardes } as never,
        { userId: 'direction', roles: ['DIRECTEUR'] },
        String(ECOLE_A),
      );
      expect(
        (await eleveModel.findById(inscription.eleveId).lean())!.parentIds.map(
          String,
        ),
      ).not.toContain(String(parent!._id));
      expect(
        (await dossierModel.findById(depot.id).lean())!.comptesFamille.map(
          String,
        ),
      ).not.toContain(String(parent!._id));
      await expect(
        service.rattacherAMonCompte(
          String(parent!._id),
          String(ECOLE_A),
          depot.numeroDossier,
          '2023-04-12',
        ),
      ).rejects.toThrow('plus rattaché');
    });

    it('reporte l’extrait déjà validé lors du dépôt d’une réinscription', async () => {
      const parent = await userModel.create({
        email: 'parent.reinscription@example.ml',
        passwordHash: 'hash',
        roles: ['PARENT'],
        ecoleId: String(ECOLE_A),
      });
      const enfant = await eleveModel.create({
        ecoleId: ECOLE_A,
        prenom: 'Awa',
        nom: 'Coulibaly',
        dateNaissance: new Date('2023-04-12'),
        genre: 'Fille',
        actif: false,
        parentIds: [parent._id],
      });
      const ancienne = await pieceModel.create({
        ecoleId: ECOLE_A,
        dossierId: new Types.ObjectId(),
        eleveId: enfant._id,
        anneeScol: '2025-2026',
        code: 'EXTRAIT_NAISSANCE',
        libelle: 'Extrait',
        obligatoire: true,
        quantiteAttendue: 1,
        statut: 'VALIDEE',
        reportableAnneeSuivante: true,
        rattacheA: { type: 'DOSSIER', index: null, libelle: null },
        fichiers: [
          {
            minioPath: 'ecole/extrait.pdf',
            nomOriginal: 'extrait.pdf',
            mimeType: 'application/pdf',
            tailleOctets: 10,
          },
        ],
      });
      const depot = await service.deposer(
        'ladoniso',
        dossierPS(),
        { userId: String(parent._id), ecoleId: String(ECOLE_A) },
        String(enfant._id),
      );
      const piece = await pieceModel
        .findOne({
          dossierId: new Types.ObjectId(depot.id),
          code: 'EXTRAIT_NAISSANCE',
        })
        .lean();
      expect(piece!.statut).toBe('REPORTEE');
      expect(String(piece!.reporteeDe)).toBe(String(ancienne._id));
    });
    it('annule toutes les écritures d’admission si la fiche élève ne peut pas être mise à jour', async () => {
      const depot = await dossierAccepte();
      await preparerAdmission(depot.id);
      await validerToutesLesPieces(depot.id);
      const ecriture = jest
        .spyOn(eleveModel, 'updateOne')
        .mockImplementationOnce(
          () =>
            ({
              exec: async () => {
                throw new Error('écriture élève indisponible');
              },
            }) as never,
        );
      try {
        await expect(
          service.inscrireDepuisDossier(String(ECOLE_A), depot.id, 'audit'),
        ).rejects.toThrow('écriture élève indisponible');
        const dossier = await dossierModel.findById(depot.id).lean();
        expect(dossier!.statut).toBe('ACCEPTE_SOUS_RESERVE_PAIEMENT');
        const eleve = await eleveModel.findById(dossier!.eleveId).lean();
        expect(eleve!.actif).toBe(false);
        expect(eleve!.sectionId).toBeFalsy();
        expect(
          dossier!.historique.filter((h) => h.vers === 'INSCRIT'),
        ).toHaveLength(0);
      } finally {
        ecriture.mockRestore();
      }
    });

    it('ne crée qu’un élève provisoire lors de deux acceptations simultanées', async () => {
      const depot = await service.deposer('ladoniso', dossierPS());
      await service.changerStatut(
        String(ECOLE_A),
        depot.id,
        'EN_INSTRUCTION',
        'audit',
      );
      const resultats = await Promise.allSettled([
        service.changerStatut(
          String(ECOLE_A),
          depot.id,
          'ACCEPTE_SOUS_RESERVE_PAIEMENT',
          'audit',
        ),
        service.changerStatut(
          String(ECOLE_A),
          depot.id,
          'ACCEPTE_SOUS_RESERVE_PAIEMENT',
          'audit',
        ),
      ]);
      expect(resultats.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(await eleveModel.countDocuments({})).toBe(1);
    });

    it('protège le premier versement contre deux enregistrements simultanés', async () => {
      const depot = await dossierAccepte();
      const resultats = await Promise.allSettled([
        service.enregistrerVersement(
          String(ECOLE_A),
          depot.id,
          { montant: 7000, moyen: 'especes' },
          'audit',
        ),
        service.enregistrerVersement(
          String(ECOLE_A),
          depot.id,
          { montant: 8000, moyen: 'especes' },
          'audit',
        ),
      ]);
      expect(resultats.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      const dossier = await dossierModel.findById(depot.id).lean();
      expect([7000, 8000]).toContain(
        dossier!.financier!.premierVersement!.montant,
      );
      expect(
        dossier!.historique.filter((h) =>
          h.motif?.includes('Premier versement encaissé'),
        ),
      ).toHaveLength(1);
    });

    it('ajoute le rôle parent à un enseignant sans remplacer son rôle ni son mot de passe', async () => {
      const enseignant = await userModel.create({
        email: 'enseignant.parent@example.ml',
        passwordHash: 'secret-conserve',
        roles: ['ENSEIGNANT'],
        ecoleId: String(ECOLE_A),
      });
      const payload = dossierPS() as any;
      payload.parents.pere.email = enseignant.email;
      const { inscription } = await inscrireAudit(payload);
      const compte = await userModel.findById(enseignant._id).lean();
      expect(compte!.roles).toEqual(
        expect.arrayContaining(['ENSEIGNANT', 'PARENT']),
      );
      expect(compte!.passwordHash).toBe('secret-conserve');
      expect(
        (await eleveModel.findById(inscription.eleveId).lean())!.parentIds.map(
          String,
        ),
      ).toContain(String(enseignant._id));
      expect(await userModel.countDocuments({})).toBe(1);
    });

    it('ne réactive pas un consentement retiré lors du rejeu du même dossier', async () => {
      const { depot, inscription } = await inscrireAudit();
      await consentements.retirer(
        String(ECOLE_A),
        inscription.eleveId,
        'DROIT_IMAGE',
        { par: 'parent' },
      );
      const avant = await consentementModel
        .findOne({
          eleveId: new Types.ObjectId(inscription.eleveId),
          type: 'DROIT_IMAGE',
        })
        .lean();
      await consentements.enregistrerDepuisDossier(
        {
          _id: new Types.ObjectId(depot.id),
          ecoleId: ECOLE_A,
          autorisations: { droitImage: true },
        },
        new Types.ObjectId(inscription.eleveId),
        'audit',
      );
      const apres = await consentementModel
        .findOne({
          eleveId: new Types.ObjectId(inscription.eleveId),
          type: 'DROIT_IMAGE',
        })
        .lean();
      expect(apres!.dateRetrait).toEqual(avant!.dateRetrait);
      expect(apres!.historique).toHaveLength(avant!.historique.length);
    });

    it('réaligne catégorie et pièces lors d’une correction de niveau à l’admission', async () => {
      const payload = dossierPS({ formuleHoraire: 'journee_complete_cantine' });
      const depot = await dossierAccepte(25, payload);
      await sectionModel.create({
        ecoleId: ECOLE_A,
        nom: 'CP audit',
        niveau: 'CP',
        capacite: 25,
        anneeScol: '2026-2027',
        active: true,
      });
      await preparerAdmission(depot.id);
      await validerToutesLesPieces(depot.id);
      const res = await service.inscrireDepuisDossier(
        String(ECOLE_A),
        depot.id,
        'audit',
        undefined,
        'CP',
        true,
      );
      expect(res.sectionNom).toBe('CP audit');
      const dossier = await dossierModel.findById(depot.id).lean();
      expect(dossier!.categorie).toBe('ELEMENTAIRE');
      expect(dossier!.niveauDemande).toBe('CP');
      const scolaire = await pieceModel
        .findOne({
          dossierId: new Types.ObjectId(depot.id),
          code: 'DOSSIER_SCOLAIRE',
        })
        .lean();
      expect(scolaire!.obligatoire).toBe(true);
      expect(
        dossier!.historique.find((h) => h.vers === 'INSCRIT')!.motif,
      ).toContain('Niveau corrigé');
    });

    it('préserve les informations familiales et leur chiffrement lors de la projection vers l’enfant', async () => {
      const payload = dossierPS() as any;
      payload.parents.pere.situationFamiliale = 'Mariés';
      payload.parents.pere.adresse = 'Bamako';
      const { inscription } = await inscrireAudit(payload);
      const eleve = await eleveModel.findById(inscription.eleveId).lean();
      const pere = eleve!.responsablesLegaux.find((r) => r.type === 'pere')!;
      expect(pere.situationFamiliale).not.toBe('Mariés');
      expect(pere.adresse).toBe('Bamako');
      const crypto = new CryptoService({
        getOrThrow: () => 'a'.repeat(64),
      } as never);
      const famille = new FamilleService(
        eleveModel,
        userModel,
        crypto,
        {} as never,
        { assertCanAccessEleve: async () => undefined } as never,
        {} as never,
        dossierModel,
      );
      const responsables = await famille.getFamille(
        inscription.eleveId,
        { userId: 'direction', roles: ['DIRECTEUR'] },
        String(ECOLE_A),
      );
      expect(
        responsables.find((r) => r.type === 'pere')!.situationFamiliale,
      ).toBe('Mariés');
    });
    describe('Relecture contradictoire', () => {
      function famillePourReview() {
        return new FamilleService(
          eleveModel,
          userModel,
          {
            encryptIfPresent: (v: string) => v ?? null,
            decryptIfPresent: (v: string) => v ?? null,
          } as never,
          {} as never,
          { assertCanAccessEleve: async () => undefined } as never,
          {} as never,
          dossierModel,
        );
      }
      async function parentDeclarant() {
        const parent = await userModel.create({
          email: 'parent.review@example.ml',
          passwordHash: 'hash',
          roles: ['PARENT'],
          ecoleId: String(ECOLE_A),
        });
        const payload = dossierPS() as any;
        payload.qualiteDeclarant = 'pere';
        payload.parents.pere.email = parent.email;
        payload.idempotencyKey = 'relecture-parent';
        const compte = { userId: String(parent._id), ecoleId: String(ECOLE_A) };
        return { parent, payload, compte };
      }

      it('R01 interdit de récupérer un dossier par rejeu après révocation', async () => {
        const { parent, payload, compte } = await parentDeclarant();
        const { depot, inscription } = await inscrireAudit(payload, compte);
        await famillePourReview().unlinkParent(
          inscription.eleveId,
          String(parent._id),
          { userId: 'direction', roles: ['DIRECTEUR'] },
          String(ECOLE_A),
        );
        expect(
          (await dossierModel.findById(depot.id).lean())!.comptesFamille.map(
            String,
          ),
        ).not.toContain(String(parent._id));
        await expect(
          service.deposer('ladoniso', payload, compte),
        ).rejects.toThrow('plus rattaché');
        const dossier = await dossierModel.findById(depot.id).lean();
        expect(dossier!.comptesFamille.map(String)).not.toContain(
          String(parent._id),
        );
      });

      it('R02 ne rétablit pas un parent délié lorsqu’une finalisation est reprise', async () => {
        const { parent, payload, compte } = await parentDeclarant();
        const comptes = (service as any)
          .comptesParents as ComptesParentsService;
        const provisionnement = jest
          .spyOn(comptes, 'provisionnerPourEleve')
          .mockRejectedValueOnce(new Error('panne comptes'));
        try {
          const { depot, inscription } = await inscrireAudit(payload, compte);
          expect(inscription.synchronisationAdmissionRequise).toBe(true);
          await famillePourReview().unlinkParent(
            inscription.eleveId,
            String(parent._id),
            { userId: 'direction', roles: ['DIRECTEUR'] },
            String(ECOLE_A),
          );
          expect(
            (await eleveModel
              .findById(inscription.eleveId)
              .lean())!.parentIds.map(String),
          ).not.toContain(String(parent._id));
          await service.inscrireDepuisDossier(
            String(ECOLE_A),
            depot.id,
            'audit',
          );
          expect(
            (await eleveModel
              .findById(inscription.eleveId)
              .lean())!.parentIds.map(String),
          ).not.toContain(String(parent._id));
        } finally {
          provisionnement.mockRestore();
        }
      });

      it('R03 préserve le responsable lié omis à la réinscription tant que la direction ne le retire pas', async () => {
        const pere = await userModel.create({
          email: 'pere.review@example.ml',
          passwordHash: 'hash',
          roles: ['PARENT'],
          ecoleId: String(ECOLE_A),
        });
        const mere = await userModel.create({
          email: 'mere.review@example.ml',
          passwordHash: 'hash',
          roles: ['PARENT'],
          ecoleId: String(ECOLE_A),
        });
        const enfant = await eleveModel.create({
          ecoleId: ECOLE_A,
          prenom: 'Awa',
          nom: 'Coulibaly',
          dateNaissance: new Date('2023-04-12'),
          genre: 'Fille',
          actif: false,
          parentIds: [pere._id, mere._id],
          responsablesLegaux: [
            {
              type: 'pere',
              prenom: 'Adama',
              nom: 'Coulibaly',
              email: pere.email,
              userId: pere._id,
            },
            {
              type: 'mere',
              prenom: 'Mariam',
              nom: 'Traoré',
              email: mere.email,
              userId: mere._id,
            },
          ],
        });
        await sectionModel.create({
          ecoleId: ECOLE_A,
          nom: 'PS Review',
          niveau: 'PS',
          capacite: 25,
          anneeScol: '2026-2027',
          active: true,
        });
        const payload = dossierPS() as any;
        payload.pereNonRenseigne = true;
        payload.parents.pere = {};
        payload.parents.mere.email = mere.email;
        payload.qualiteDeclarant = 'mere';
        const depot = await service.deposer(
          'ladoniso',
          payload,
          { userId: String(mere._id), ecoleId: String(ECOLE_A) },
          String(enfant._id),
        );
        await service.changerStatut(
          String(ECOLE_A),
          depot.id,
          'EN_INSTRUCTION',
          'audit',
        );
        await service.changerStatut(
          String(ECOLE_A),
          depot.id,
          'ACCEPTE_SOUS_RESERVE_PAIEMENT',
          'audit',
        );
        await preparerAdmission(depot.id);
        await validerToutesLesPieces(depot.id);
        await service.inscrireDepuisDossier(String(ECOLE_A), depot.id, 'audit');
        const relu = await eleveModel.findById(enfant._id).lean();
        expect(relu!.responsablesLegaux.map((r) => r.type).sort()).toEqual([
          'mere',
          'pere',
        ]);
        expect(relu!.parentIds.map(String).sort()).toEqual(
          relu!.responsablesLegaux.map((r) => String(r.userId)).sort(),
        );
      });

      it('signale la grille manquante sans admettre l’enfant puis permet la reprise', async () => {
        const depot = await dossierAccepte();
        await preparerAdmission(depot.id);
        await validerToutesLesPieces(depot.id);
        tarifFinancierActif = null;
        const ecole = String(ECOLE_A);
        expect((await service.detail(ecole, depot.id)).grillePubliee).toBe(
          false,
        );
        await expect(
          service.inscrireDepuisDossier(ecole, depot.id, 'audit'),
        ).rejects.toMatchObject({
          response: { code: 'GRILLE_TARIFAIRE_MANQUANTE' },
        });
        expect((await dossierModel.findById(depot.id))!.statut).toBe(
          'ACCEPTE_SOUS_RESERVE_PAIEMENT',
        );
        tarifFinancierActif = 120000;
        expect((await service.detail(ecole, depot.id)).grillePubliee).toBe(
          true,
        );
        await expect(
          service.inscrireDepuisDossier(ecole, depot.id, 'audit'),
        ).resolves.toMatchObject({
          synchronisationAdmissionRequise: false,
        });
      });

      it('R04 ne répète pas les étapes d’une reprise qui attendait une autre reprise', async () => {
        const depot = await dossierAccepte();
        await preparerAdmission(depot.id);
        await validerToutesLesPieces(depot.id);
        const refresh = jest
          .spyOn(completudeService, 'rafraichir')
          .mockRejectedValueOnce(new Error('panne initiale'));
        await service.inscrireDepuisDossier(String(ECOLE_A), depot.id, 'audit');
        refresh.mockClear();
        const chercher = sectionModel.findOne.bind(sectionModel);
        let numero = 0;
        // Garantir que la première requête arrivée dans le mock est bien a.
        // Sinon b attend a et a attend sa propre fin.
        let premiereVue!: () => void;
        const premiere = new Promise<void>((resolve) => {
          premiereVue = resolve;
        });
        let deuxiemeVue!: () => void;
        let premiereFinie!: () => void;
        const deuxieme = new Promise<void>((resolve) => {
          deuxiemeVue = resolve;
        });
        const finPremiere = new Promise<void>((resolve) => {
          premiereFinie = resolve;
        });
        const attente = jest
          .spyOn(sectionModel, 'findOne')
          .mockImplementation(((filtre: any) => {
            const query = chercher(filtre);
            const exec = query.exec.bind(query);
            query.exec = (async () => {
              const ordre = ++numero;
              if (ordre === 1) {
                premiereVue();
                await deuxieme;
              }
              if (ordre === 2) {
                deuxiemeVue();
                await finPremiere;
              }
              return exec();
            }) as typeof query.exec;
            return query;
          }) as typeof sectionModel.findOne);
        try {
          const a = service
            .inscrireDepuisDossier(String(ECOLE_A), depot.id, 'audit')
            .finally(premiereFinie);
          await Promise.race([premiere, a]);
          const b = service.inscrireDepuisDossier(
            String(ECOLE_A),
            depot.id,
            'audit',
          );
          await Promise.all([a, b]);
          expect(refresh).toHaveBeenCalledTimes(1);
        } finally {
          attente.mockRestore();
          refresh.mockRestore();
        }
      });

      it('R05 reprend un reçu absent même si la ligne de frais existe déjà', async () => {
        const depot = await dossierAccepte();
        await menerEntretien(depot.id, { engagementAccepte: false });
        await validerToutesLesPieces(depot.id);
        await service.enregistrerVersement(
          String(ECOLE_A),
          depot.id,
          { montant: 4000, moyen: 'especes' },
          'audit',
        );
        const panne = jest
          .spyOn(registre, 'enregistrerPaiementInterne')
          .mockRejectedValueOnce(new Error('registre indisponible'));
        try {
          const premier = await service.inscrireDepuisDossier(
            String(ECOLE_A),
            depot.id,
            'audit',
          );
          expect(premier.synchronisationAdmissionRequise).toBe(true);
          const eleveId = new Types.ObjectId(premier.eleveId);
          expect(
            await fraisModel.countDocuments({ eleveId, montantPaye: 4000 }),
          ).toBe(0);
          expect(await paiementModel.countDocuments({ eleveId })).toBe(0);
          const reprise = await service.inscrireDepuisDossier(
            String(ECOLE_A),
            depot.id,
            'audit',
          );
          expect(reprise.synchronisationAdmissionRequise).toBe(false);
          expect(
            await fraisModel.countDocuments({ eleveId, montantPaye: 4000 }),
          ).toBe(1);
          const recu = await paiementModel.findOne({ eleveId }).lean();
          expect(recu).toMatchObject({
            montant: 4000,
            statut: 'CONFIRME',
            reference: 'PV-DOSSIER-' + depot.id,
          });
          // Simule une ancienne ligne sans reçu, puis un marqueur de finalisation perdu.
          await paiementModel.deleteOne({ _id: recu!._id });
          for (let i = 0; i < 2; i++) {
            await dossierModel.updateOne(
              { _id: depot.id },
              {
                $set: { synchronisationAdmissionRequise: true },
                $pull: { etapesAdmissionFinalisees: 'FINANCES' },
              },
            );
            const res = await service.inscrireDepuisDossier(
              String(ECOLE_A),
              depot.id,
              'audit',
            );
            expect(res.synchronisationAdmissionRequise).toBe(false);
            expect(await paiementModel.countDocuments({ eleveId })).toBe(1);
          }
        } finally {
          panne.mockRestore();
        }
      });

      it('R06 signale un nettoyage de frais provisoires échoué', async () => {
        tarifFinancierActif = 120000;
        const depot = await dossierAccepte();
        await menerEntretien(depot.id, { engagementAccepte: false });
        await validerToutesLesPieces(depot.id);
        await service.enregistrerVersement(
          String(ECOLE_A),
          depot.id,
          { montant: 4000, moyen: 'especes' },
          'audit',
        );
        const supprimer = jest
          .spyOn(fraisModel, 'deleteMany')
          .mockReturnValueOnce({
            exec: async () => {
              throw new Error('nettoyage indisponible');
            },
          } as never);
        try {
          const res = await service.inscrireDepuisDossier(
            String(ECOLE_A),
            depot.id,
            'audit',
          );
          const frais = await fraisModel
            .findOne({ eleveId: new Types.ObjectId(res.eleveId) })
            .lean();
          expect(frais!.montantPaye).toBe(0);
          expect(res.synchronisationAdmissionRequise).toBe(true);
        } finally {
          supprimer.mockRestore();
        }
      });

      it('R07 conserve le compte du déclarant lorsqu’une faute de nom est corrigée', async () => {
        const { payload, compte } = await parentDeclarant();
        payload.parents.pere.email = 'contact.different@example.ml';
        const depot = await dossierAccepte(25, payload, compte);
        await service.mettreAJourFiche(String(ECOLE_A), depot.id, 'audit', {
          responsables: [
            {
              type: 'pere',
              prenom: 'Adama',
              nom: 'Coulibali',
              email: payload.parents.pere.email,
            },
            { type: 'mere', prenom: 'Mariam', nom: 'Traoré' },
          ],
        } as never);
        await preparerAdmission(depot.id);
        await validerToutesLesPieces(depot.id);
        await service.inscrireDepuisDossier(String(ECOLE_A), depot.id, 'audit');
        expect(await userModel.countDocuments({})).toBe(1);
      });
    });
  });
});
