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
import { Eleve, EleveDocument, EleveSchema } from '../eleves/eleve.schema';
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

describe('DossiersService — intégration MongoDB', () => {
  jest.setTimeout(90_000);

  let replSet: MongoMemoryReplSet;
  let service: DossiersService;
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

  /** Aucun destinataire : la notification de dépôt n'est pas l'objet du test. */
  const userModelVide = {
    find: () => ({
      select: () => ({ lean: () => ({ exec: async () => [] }) }),
    }),
  };

  const notificationRules = { dispatch: jest.fn(async () => undefined) };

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
      contactsUrgence: [],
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
    eleveModel = mongoose.model<EleveDocument>(Eleve.name, EleveSchema);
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
    ]);

    const crypto = new CryptoService({
      getOrThrow: () => 'a'.repeat(64),
    } as never);

    pieces = new PiecesService(
      pieceModel,
      dossierModel,
      campagneModel,
      schoolModel,
      stockage as never,
    );

    consentements = new RegistreConsentementsService(
      consentementModel,
      documentEcoleModel,
      eleveModel,
      stockage as never,
    );

    service = new DossiersService(
      dossierModel,
      campagneModel,
      eleveModel,
      // Destinataires de la notification de dépôt : aucun ici, ce test porte
      // sur les index et les courses, pas sur la diffusion.
      userModelVide as never,
      sectionModel,
      schoolModel,
      counterModel,
      crypto,
      pieces,
      consentements,
      notificationRules as never,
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
      mongoose.connection.collection('counters').deleteMany({}),
    ]);
    stockage.objets.clear();
    jest.clearAllMocks();

    await schoolModel.create([
      {
        _id: ECOLE_A,
        nom: 'Ladonisô',
        slug: 'ladoniso',
        ville: 'Bamako',
        adminEmail: 'a@ladoniso.ml',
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

    await expect(
      service.inscrireDepuisDossier(ecole, depot.id, 'dir@l.ml'),
    ).rejects.toThrow(/complètes/);
    // Aucun élève fantôme n'a été créé au passage.
    expect(await eleveModel.countDocuments({ prenom: 'Awa' })).toBe(0);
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
          { nomComplet: 'Awa Traoré', lien: 'Tante' },
          { nomComplet: 'Sekou Camara', lien: 'Oncle' },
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
    // Non renseigné dans le dossier : aucune ligne, on ne prête au parent
    // ni accord ni refus.
    expect(parType.has('RETRAIT_PAR_TIERS')).toBe(false);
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
});
