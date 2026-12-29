import { FinancesDossierService } from './finances-dossier.service';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { hashSync } from 'bcryptjs';
import { DossiersService } from './dossiers.service';
import { transitionAutorisee } from './dossier-scolarite.schema';
import { NotificationRulesService } from '../notifications/notification-rules.service';

const ECOLE_ID = new Types.ObjectId();
const AUTRE_ECOLE_ID = new Types.ObjectId();
const ELEVE_ID = new Types.ObjectId();
const SECTION_ID = new Types.ObjectId();
const CAMPAGNE_ID = new Types.ObjectId();
const DOSSIER_ID = new Types.ObjectId();
const DIRECTRICE_ID = new Types.ObjectId();
const MOT_DE_PASSE_DIRECTRICE = 'Secret123!';
const HASH_DIRECTRICE = hashSync(MOT_DE_PASSE_DIRECTRICE, 4);

/**
 * Chiffrement factice mais réversible : préfixe `enc:`. Il permet de
 * vérifier QUELS champs sont chiffrés, ce qu'un mock opaque ne
 * permettrait pas.
 */
const cryptoService = {
  encryptIfPresent: jest.fn((v?: string | null) => (v ? `enc:${v}` : null)),
  decryptIfPresent: jest.fn((v?: string | null) =>
    v ? String(v).replace(/^enc:/, '') : null,
  ),
  encrypt: jest.fn((v: string) => `enc:${v}`),
  decrypt: jest.fn((v: string) => v.replace(/^enc:/, '')),
};

const baseCampagne = {
  _id: CAMPAGNE_ID,
  ecoleId: ECOLE_ID,
  anneeScol: '2026-2027',
  ouverte: true,
  dateOuverture: null,
  dateFermeture: null,
  typesDemandeOuverts: ['INSCRIPTION', 'REINSCRIPTION'],
  niveauxOuverts: [],
};

const baseSection = {
  _id: SECTION_ID,
  ecoleId: ECOLE_ID,
  nom: 'PS A',
  niveau: 'PS',
  capacite: 25,
  anneeScol: '2026-2027',
  active: true,
};

function execOf<T>(value: T) {
  return {
    session: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(value),
  };
}
function leanExecOf<T>(value: T) {
  return {
    session: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(value),
  };
}
function selectLeanExecOf<T>(value: T) {
  return {
    select: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    session: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(value),
  };
}

function makeDossierModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    db: {
      startSession: jest.fn(async () => ({
        withTransaction: async (operation: () => Promise<unknown>) =>
          operation(),
        endSession: jest.fn(),
      })),
    },
    create: jest.fn((doc) => Promise.resolve({ ...doc, _id: DOSSIER_ID })),
    findOne: jest.fn().mockReturnValue({
      ...leanExecOf(null),
      exec: jest.fn().mockResolvedValue(null),
      select: jest.fn().mockReturnThis(),
    }),
    updateOne: jest
      .fn()
      .mockReturnValue(execOf({ matchedCount: 1, modifiedCount: 1 })),
    /*
     * Réservation atomique du dossier avant création de la fiche élève : rend
     * le dossier tant que personne ne l'a réservé. Rendre `null` simule la
     * course perdue — un second appel concurrent.
     */
    findOneAndUpdate: jest.fn().mockReturnValue(execOf({ _id: DOSSIER_ID })),
    find: jest.fn().mockReturnValue(selectLeanExecOf([])),
    aggregate: jest.fn().mockReturnValue(execOf([])),
    ...overrides,
  };
}

function makeCampagneModel(campagne: unknown = baseCampagne) {
  return {
    findOne: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      // `select` depuis la lecture du barème de frais d'inscription : le
      // double doit suivre la chaîne réellement appelée, sinon il ment.
      select: jest.fn().mockReturnThis(),
      session: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(campagne),
    }),
    findById: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      session: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(campagne),
    }),
    findOneAndUpdate: jest.fn().mockReturnValue(leanExecOf(campagne)),
  };
}

function makeEleveModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    db: {
      startSession: jest.fn(async () => ({
        withTransaction: async (operation: () => Promise<unknown>) =>
          operation(),
        endSession: jest.fn(),
      })),
    },
    create: jest.fn().mockResolvedValue({ _id: ELEVE_ID }),
    find: jest.fn().mockReturnValue(selectLeanExecOf([])),
    findOne: jest.fn().mockReturnValue(selectLeanExecOf({ _id: ELEVE_ID })),
    updateOne: jest
      .fn()
      .mockReturnValue(execOf({ matchedCount: 1, modifiedCount: 1 })),
    findByIdAndUpdate: jest.fn().mockReturnValue(execOf(null)),
    findOneAndUpdate: jest.fn().mockReturnValue(execOf(null)),
    countDocuments: jest.fn().mockReturnValue(execOf(0)),
    // Relu après l'inscription pour connaître les parents à notifier.
    findById: jest.fn().mockReturnValue(selectLeanExecOf({ parentIds: [] })),
    ...overrides,
  };
}

function makeSectionModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    findOneAndUpdate: jest.fn().mockReturnValue(leanExecOf(baseSection)),
    find: jest.fn().mockReturnValue(leanExecOf([baseSection])),
    findOne: jest.fn().mockReturnValue(leanExecOf(baseSection)),
    ...overrides,
  };
}

function makeSchoolModel(
  school: unknown = {
    _id: ECOLE_ID,
    slug: 'ladoniso',
    typeEtablissement: 'maternelle_primaire',
    anneeScolaireActive: '2026-2027',
  },
) {
  return {
    findById: jest.fn().mockReturnValue(selectLeanExecOf(school)),
    findOne: jest.fn().mockReturnValue(leanExecOf(school)),
  };
}

function makeCounterModel(seq = 1) {
  return {
    findOneAndUpdate: jest.fn().mockReturnValue(execOf({ seq })),
  };
}

/**
 * Frais de scolarité : le service y ouvre la ligne d'inscription au moment de
 * l'admission, avec le versement déjà encaissé. Double simple — la
 * comptabilité a ses propres tests.
 */
function makeFraisModel() {
  return {
    exists: jest.fn().mockReturnValue(execOf(null)),
    create: jest.fn().mockResolvedValue({}),
    deleteMany: jest.fn().mockReturnValue(execOf({ deletedCount: 0 })),
  };
}

function makeFraisService(overrides: Record<string, unknown> = {}) {
  return {
    genererEngagementFinancier: jest
      .fn()
      .mockResolvedValue({ _id: new Types.ObjectId() }),
    listPaiementsFrais: jest.fn().mockResolvedValue([]),
    listFraisEleve: jest.fn().mockResolvedValue([]),
    enregistrerPaiement: jest.fn().mockResolvedValue({}),
    getDroitEntreeAttendu: jest.fn().mockResolvedValue({
      montant: 100_000,
      libelle: 'Frais de première inscription',
    }),
    imputerPremierVersementEngagement: jest
      .fn()
      .mockResolvedValue({ impute: 0, creditDisponible: 0 }),
    ...overrides,
  };
}

/** Stockage objet : seul le dépôt de justificatif s'en sert. */
function makeUpload() {
  return {
    uploadFile: jest.fn().mockResolvedValue('chemin/objet'),
    getSignedUrl: jest.fn().mockResolvedValue('https://exemple/objet'),
    getObjectStream: jest.fn().mockResolvedValue({}),
  };
}

/**
 * Le service de pièces est appelé au dépôt (génération du référentiel) et au
 * suivi (ce qu'il reste à fournir). Il a ses propres tests ; ici on vérifie
 * seulement le BRANCHEMENT, d'où un double simple.
 */
function makePiecesService(o: Record<string, unknown> = {}) {
  return {
    genererPourDossier:
      o.genererPourDossier ?? jest.fn().mockResolvedValue({ creees: 0 }),
    manquantesPourFamille:
      o.manquantesPourFamille ?? jest.fn().mockResolvedValue([]),
    // Rattachement des pièces à l'élève, au moment de l'inscription.
    rattacherAEleve: o.rattacherAEleve ?? jest.fn().mockResolvedValue(0),
    synchroniserPieces:
      o.synchroniserPieces ??
      jest.fn().mockResolvedValue({ ajoutees: 0, retirees: 0 }),
    supprimerPourDossier:
      o.supprimerPourDossier ??
      jest
        .fn()
        .mockResolvedValue({ pieces: 0, fichiers: 0, fichiersPartages: 0 }),
    // Complet par défaut : la garde de complétude a ses propres tests, et
    // ceux de ce fichier portent sur l'affectation et la décision.
    completude:
      o.completude ??
      jest.fn().mockResolvedValue({ complet: true, manquantes: [] }),
  };
}

/**
 * Registre des consentements : appelé à l'inscription effective. Il a ses
 * propres tests ; ici on ne vérifie que le BRANCHEMENT.
 */
function makeRegistreConsentements(o: Record<string, unknown> = {}) {
  return {
    enregistrerDepuisDossier:
      o.enregistrerDepuisDossier ??
      jest.fn().mockResolvedValue({ enregistres: 0 }),
  };
}

/** Aucun destinataire : la diffusion se teste à part. */
function makeUserModel(destinataires: Array<{ _id: unknown }> = []) {
  return {
    find: jest.fn().mockReturnValue({
      select: () => ({ lean: () => ({ exec: async () => destinataires }) }),
    }),
    findById: jest.fn().mockReturnValue({
      select: () => ({
        exec: async () => ({
          _id: DIRECTRICE_ID,
          passwordHash: HASH_DIRECTRICE,
        }),
      }),
    }),
  };
}

/**
 * Provisionnement des comptes parents. Par défaut il ne rend rien : les tests
 * de ce fichier portent sur la décision et l'affectation, pas sur l'ouverture
 * des accès — celle-ci est couverte en intégration, avec une vraie base.
 */
function makeComptesParents() {
  return { provisionnerPourEleve: jest.fn(async () => []) };
}

/**
 * Information de la famille. Muette par défaut : les tests de ce fichier
 * portent sur la décision, pas sur sa transmission — celle-ci est couverte en
 * intégration, où la trace écrite sur le dossier est vérifiable.
 */
function makeNotificationsFamille() {
  return {
    surTransition: jest.fn(async () => undefined),
    surInscription: jest.fn(async () => undefined),
  };
}

/**
 * Complétude. Muette ici : le calcul a ses propres tests, ce fichier vérifie
 * seulement que l'inscription pense à la rafraîchir.
 */
function makeCompletude() {
  return { rafraichir: jest.fn(async () => undefined) };
}

function makeNotificationRules() {
  return {
    dispatch: jest.fn().mockResolvedValue({ requested: 0, created: 0 }),
  };
}

function makeService(o: Record<string, unknown> = {}) {
  const campagne = (o.campagneModel ?? makeCampagneModel()) as never;
  return new DossiersService(
    (o.dossierModel ?? makeDossierModel()) as never,
    campagne,
    (o.eleveModel ?? makeEleveModel()) as never,
    (o.userModel ?? makeUserModel()) as never,
    (o.sectionModel ?? makeSectionModel()) as never,
    (o.schoolModel ?? makeSchoolModel()) as never,
    (o.counterModel ?? makeCounterModel()) as never,
    cryptoService as never,
    (o.piecesService ?? makePiecesService()) as never,
    (o.registreConsentements ?? makeRegistreConsentements()) as never,
    (o.notificationRules ?? makeNotificationRules()) as never,
    (o.comptesParents ?? makeComptesParents()) as never,
    (o.notificationsFamille ?? makeNotificationsFamille()) as never,
    (o.completude ?? makeCompletude()) as never,
    (o.upload ?? makeUpload()) as never,
    new FinancesDossierService(
      (o.fraisModel ?? makeFraisModel()) as never,
      campagne,
      (o.fraisService ?? makeFraisService()) as never,
    ),
  );
}

/**
 * Dossier de Petite Section. Pas de `niveauDemande` : il est DÉDUIT de la
 * date de naissance (2023 → PS à la rentrée 2026).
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
      pere: { prenom: 'Adama', nom: 'Coulibaly', telephone: '+22370000001' },
      mere: { prenom: 'Mariam', nom: 'Traoré', telephone: '+22370000002' },
    },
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

beforeEach(() => jest.clearAllMocks());

describe('DossiersService — dépôt public', () => {
  it('limite le dépôt secondaire aux niveaux sélectionnés dans le cycle de l’école', async () => {
    const schoolModel = makeSchoolModel({ _id: ECOLE_ID, typeEtablissement: 'lycee' });
    const campagneModel = makeCampagneModel({ ...baseCampagne, niveauxOuverts: ['6e', 'Tle'] });
    const service = makeService({ schoolModel, campagneModel });
    expect((await service.campagnePublique('pilote')).niveauxOuverts).toEqual(['Tle']);
    await expect(service.deposer('pilote', dossierPS({ niveauDemande: '6e' }))).rejects.toThrow();
    await expect(service.deposer('pilote', dossierPS({ niveauDemande: 'Tle' }))).resolves.toMatchObject({ statut: 'SOUMIS' });
    await expect(makeService({ schoolModel }).campagnePublique('pilote')).rejects.toThrow(/Aucun niveau/);
  });

  it('limite la campagne et le dépôt aux cycles activés', async () => {
    const schoolModel = makeSchoolModel({
      _id: ECOLE_ID, typeEtablissement: 'mixte', cycles: ['primaire'],
    });
    const dossierModel = makeDossierModel();
    const service = makeService({schoolModel, dossierModel});
    const campagne = await service.campagnePublique('ecole-pilote');
    expect(campagne.niveauxOuverts).toEqual(['CP', 'CE1', 'CE2', 'CM1', 'CM2']);
    await expect(service.deposer('ecole-pilote', dossierPS())).rejects.toThrow('pas ouvert');
    expect(dossierModel.create).not.toHaveBeenCalled();
  });

  it('crée un dossier de première inscription avec un numéro INS', async () => {
    const dossierModel = makeDossierModel();
    const service = makeService({ dossierModel });

    const res = await service.deposer('ladoniso', dossierPS());

    expect(res.numeroDossier).toBe('INS-2026-00001');
    expect(res.typeDemande).toBe('INSCRIPTION');
    expect(res.statut).toBe('SOUMIS');
    expect(dossierModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        categorie: 'MATERNELLE',
        anneeScol: '2026-2027',
      }),
    );
  });

  it('accepte un dossier sans personne autorisée au retrait', async () => {
    const dossierModel = makeDossierModel();
    const service = makeService({ dossierModel });

    const res = await service.deposer(
      'ladoniso',
      dossierPS({ contactsUrgence: [] }),
    );

    expect(res.statut).toBe('SOUMIS');
    expect(dossierModel.create).toHaveBeenCalledWith(
      expect.objectContaining({ contactsUrgence: [] }),
    );
  });

  it('refuse le dépôt si aucune campagne n’est ouverte', async () => {
    const dossierModel = makeDossierModel();
    const service = makeService({
      dossierModel,
      campagneModel: makeCampagneModel(null),
    });

    await expect(service.deposer('ladoniso', dossierPS())).rejects.toThrow(
      /ne sont pas ouvertes/,
    );
    expect(dossierModel.create).not.toHaveBeenCalled();
  });

  it('refuse un type d’entrée non ouvert par la campagne', async () => {
    const dossierModel = makeDossierModel();
    const service = makeService({
      dossierModel,
      campagneModel: makeCampagneModel({
        ...baseCampagne,
        typesDemandeOuverts: ['REINSCRIPTION'],
      }),
    });

    await expect(service.deposer('ladoniso', dossierPS())).rejects.toThrow(
      /nouvelle inscription/,
    );
    expect(dossierModel.create).not.toHaveBeenCalled();
  });

  it('applique le parcours primaire de l’école sans sélection explicite', async () => {
    const schoolModel = makeSchoolModel({
      _id: ECOLE_ID, typeEtablissement: 'primaire', cycles: ['primaire'], cpEnDeuxAns: true,
    });
    const campagne = await makeService({ schoolModel }).campagnePublique('pilote');
    expect(campagne.niveauxOuverts).toEqual(['CP1', 'CP2', 'CE1', 'CE2', 'CM1', 'CM2']);
  });

  it('refuse de mélanger les deux parcours de CP', async () => {
    await expect(makeService({}).definirCampagne(String(ECOLE_ID), '2026-2027', {
      niveauxOuverts: ['CP', 'CP1'],
    })).rejects.toThrow(/CP unique/);
  });

  it('réserve CP1 et CP2 aux campagnes qui les proposent explicitement', async () => {
    const dto = { ...dossierPS(), niveauDemande: 'CP2' as const };
    await expect(makeService({}).deposer('ecole', dto)).rejects.toThrow(/CP2/);
    const service = makeService({ campagneModel: makeCampagneModel({
      ...baseCampagne, niveauxOuverts: ['CP1', 'CP2'],
    }) });
    expect((await service.campagnePublique('ecole')).niveauxOuverts).toEqual(['CP1', 'CP2']);
    await expect(service.deposer('ecole', dto)).resolves.toMatchObject({ statut: 'SOUMIS' });
  });

  it('refuse un niveau non ouvert par la campagne', async () => {
    const dossierModel = makeDossierModel();
    const service = makeService({
      dossierModel,
      campagneModel: makeCampagneModel({
        ...baseCampagne,
        niveauxOuverts: ['CP'],
      }),
    });

    await expect(service.deposer('ladoniso', dossierPS())).rejects.toThrow(
      /niveau PS n'est pas ouvert/,
    );
  });

  it('refuse le dépôt hors de la fenêtre de campagne', async () => {
    const service = makeService({
      campagneModel: makeCampagneModel({
        ...baseCampagne,
        dateFermeture: new Date('2026-01-01T00:00:00.000Z'),
      }),
    });

    await expect(service.deposer('ladoniso', dossierPS())).rejects.toThrow(
      /closes/,
    );
  });

  it('rejoue une soumission idempotente sans créer de second dossier', async () => {
    const existant = {
      _id: DOSSIER_ID,
      numeroDossier: 'INS-2026-00001',
      anneeScol: '2026-2027',
      typeDemande: 'INSCRIPTION',
      statut: 'SOUMIS',
    };
    const dossierModel = makeDossierModel({
      findOne: jest.fn().mockReturnValue(execOf(existant)),
    });
    const service = makeService({ dossierModel });

    const res = await service.deposer(
      'ladoniso',
      dossierPS({ idempotencyKey: 'abc-123' }),
    );

    expect(dossierModel.create).not.toHaveBeenCalled();
    expect(res.numeroDossier).toBe('INS-2026-00001');
    expect(res.message).toMatch(/déjà été reçu/);
  });
});

describe('DossiersService — robustesse relevée en relecture', () => {
  // Deux années peuvent être ouvertes en même temps : l'unicité ne porte
  // que sur (ecoleId, anneeScol). Sans tri, le dossier était rattaché à
  // une année au hasard.
  it('privilégie la dernière ouverture enregistrée, même pour une année antérieure', async () => {
    const campagneModel = makeCampagneModel(baseCampagne);
    const service = makeService({ campagneModel });

    await service.deposer('ladoniso', dossierPS());

    const sort = campagneModel.findOne.mock.results[0].value.sort as jest.Mock;
    expect(sort).toHaveBeenCalledWith({ updatedAt: -1, anneeScol: -1 });
  });

  it('refuse une classe cible dont le niveau contredit le dossier', async () => {
    const dossierModel = makeDossierModel({
      findOne: jest.fn().mockReturnValue(
        leanExecOf({
          _id: DOSSIER_ID,
          ecoleId: ECOLE_ID,
          anneeScol: '2026-2027',
          numeroDossier: 'INS-2026-00001',
          financier: { modePaiement: 'mensuel', engagementAccepte: true, premierVersement: { montant: 20000, moyen: 'especes' } },
          autorisations: {
            droitImage: true,
            vaccinationsAJour: true,
            autorisationDoliprane: true,
            initiationIslamique: false,
            activitesSorties: true,
            retraitParPersonnesAutorisees: true,
            reglementInterieurAccepte: true,
          },
          niveauDemande: 'CM2',
          statut: 'ACCEPTE_SOUS_RESERVE_PAIEMENT',
          // L'entretien de présentation conditionne l'inscription : ces tests
          // portent sur l'affectation, il est donc tenu pour fait.
          entretien: {
            faitLe: new Date(),
            faitPar: 'dir@l.ml',
            signataireNom: null,
          },
          formuleHoraire: 'demi_journee_sans_cantine',
          eleveId: null,
          enfant: {
            nomComplet: 'Awa Coulibaly',
            dateNaissance: '2016-04-12',
            genre: 'Fille',
          },
          responsables: [],
          // Obligatoire depuis le 2026-08-18 : un dossier sans personne joignable
          // laisse l'école sans recours si les parents ne répondent pas.
          contactsUrgence: [
            {
              nomComplet: 'Salif Keïta',
              lien: 'Oncle',
              telephone: '+22370000010',
            },
          ],
          personnesAutorisees: [],
        }),
      ),
    });
    const eleveModel = makeEleveModel();
    // La classe existe et a de la place, mais c'est une PS.
    const service = makeService({ dossierModel, eleveModel });

    await expect(
      service.inscrireDepuisDossier(
        ECOLE_ID.toHexString(),
        DOSSIER_ID.toHexString(),
        'directrice@ladoniso.ml',
        SECTION_ID.toHexString(),
      ),
    ).rejects.toThrow(/ne correspond pas au niveau demandé \(CM2\)/);
    expect(eleveModel.create).not.toHaveBeenCalled();
  });

  it('refuse un suivi sans numéro ou sans date de naissance', async () => {
    const service = makeService();

    await expect(
      service.suivre('ladoniso', undefined as never, '2023-04-12'),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.suivre('ladoniso', 'INS-2026-00001', undefined as never),
    ).rejects.toThrow(BadRequestException);
  });
});

describe('DossiersService — chiffrement au champ', () => {
  it('chiffre les données sensibles et laisse le reste requêtable', async () => {
    const dossierModel = makeDossierModel();
    const service = makeService({ dossierModel });

    await service.deposer('ladoniso', dossierPS());

    const ecrit = dossierModel.create.mock.calls[0][0] as Record<string, never>;
    // Sensible → chiffré. Ne restent que des coordonnées : le dossier ne
    // collecte plus la moindre donnée de santé.
    expect(ecrit.responsables[0].telephone).toBe('enc:+22370000001');
    expect(ecrit.contactsUrgence[0].telephone).toBe('enc:+22370000010');
    // Instruction et statistiques → clair.
    expect(ecrit.enfant.prenom).toBe('Awa');
    expect(ecrit.enfant.nom).toBe('Coulibaly');
    expect(ecrit.niveauDemande).toBe('PS');
    expect(ecrit.categorie).toBe('MATERNELLE');
    // Consentements : booléens en clair, donc requêtables.
    expect(ecrit.autorisations.vaccinationsAJour).toBe(true);
    expect(ecrit.autorisations.seuilTemperatureDoliprane).toBe(38.5);
    expect(ecrit.medical).toBeUndefined();
  });

  it('ne déchiffre rien pour lister les dossiers', async () => {
    const dossierModel = makeDossierModel();
    const service = makeService({ dossierModel });

    await service.lister(ECOLE_ID.toHexString(), { anneeScol: '2026-2027' });

    expect(cryptoService.decryptIfPresent).not.toHaveBeenCalled();
    const select = dossierModel.find.mock.results[0].value.select as jest.Mock;
    expect(select).toHaveBeenCalledWith(
      expect.not.stringContaining('autorisations'),
    );
  });

  it('un champ illisible ne fait pas échouer la consultation du dossier', async () => {
    cryptoService.decryptIfPresent.mockImplementationOnce(() => {
      throw new Error('clé invalide');
    });
    const dossierModel = makeDossierModel({
      findOne: jest.fn().mockReturnValue(
        leanExecOf({
          _id: DOSSIER_ID,
          ecoleId: ECOLE_ID,
          statut: 'SOUMIS',
          enfant: { prenom: 'Awa', nom: 'Coulibaly' },
          responsables: [
            {
              prenom: 'Mariam',
              nom: 'Traoré',
              telephone: 'corrompu',
              email: 'enc:m@x.ml',
            },
          ],
          contactsUrgence: [{ nomComplet: 'Salif', telephone: 'enc:+223700' }],
          personnesAutorisees: [],
        }),
      ),
    });
    const service = makeService({ dossierModel });

    const detail = (await service.detail(
      ECOLE_ID.toHexString(),
      DOSSIER_ID.toHexString(),
    )) as Record<string, never>;

    expect(detail.responsables[0].telephone).toBeNull();
    // Le reste du dossier reste lisible : un champ corrompu ne fait pas
    // tomber la page d'instruction.
    expect(detail.enfant.prenom).toBe('Awa');
    expect(detail.contactsUrgence[0].telephone).toBe('+223700');
  });
});

describe('DossiersService — machine à états', () => {
  it('déclare les transitions terminales', () => {
    expect(transitionAutorisee('REFUSE', 'INSCRIT')).toBe(false);
    expect(transitionAutorisee('ANNULE', 'SOUMIS')).toBe(false);
    expect(transitionAutorisee('INSCRIT', 'ANNULE')).toBe(true);
    expect(transitionAutorisee('SOUMIS', 'EN_INSTRUCTION')).toBe(true);
    expect(transitionAutorisee('SOUMIS', 'INSCRIT')).toBe(false);
  });

  it('refuse une transition non déclarée et n’écrit rien', async () => {
    const dossierModel = makeDossierModel({
      findOne: jest.fn().mockReturnValue(
        leanExecOf({
          _id: DOSSIER_ID,
          ecoleId: ECOLE_ID,
          statut: 'REFUSE',
          numeroDossier: 'INS-2026-00001',
        }),
      ),
    });
    const service = makeService({ dossierModel });

    await expect(
      service.changerStatut(
        ECOLE_ID.toHexString(),
        DOSSIER_ID.toHexString(),
        'EN_INSTRUCTION',
        'directrice@ladoniso.ml',
      ),
    ).rejects.toThrow(/Transition interdite/);
    expect(dossierModel.updateOne).not.toHaveBeenCalled();
  });

  it('trace chaque transition dans l’historique', async () => {
    const dossierModel = makeDossierModel({
      findOne: jest.fn().mockReturnValue(
        leanExecOf({
          _id: DOSSIER_ID,
          ecoleId: ECOLE_ID,
          statut: 'SOUMIS',
          numeroDossier: 'INS-2026-00001',
        }),
      ),
    });
    const service = makeService({ dossierModel });

    await service.changerStatut(
      ECOLE_ID.toHexString(),
      DOSSIER_ID.toHexString(),
      'PIECES_MANQUANTES',
      'directrice@ladoniso.ml',
      'Extrait de naissance manquant',
    );

    const patch = dossierModel.updateOne.mock.calls[0][1] as Record<
      string,
      never
    >;
    expect(patch.$set.statut).toBe('PIECES_MANQUANTES');
    expect(patch.$push.historique).toEqual(
      expect.objectContaining({
        de: 'SOUMIS',
        vers: 'PIECES_MANQUANTES',
        par: 'directrice@ladoniso.ml',
        motif: 'Extrait de naissance manquant',
      }),
    );
  });

  it('ouvre un impayé d’inscription quand le dossier passe en attente de paiement', async () => {
    const dossierModel = makeDossierModel({
      findOne: jest.fn().mockReturnValue(
        leanExecOf({
          _id: DOSSIER_ID,
          ecoleId: ECOLE_ID,
          statut: 'EN_INSTRUCTION',
          numeroDossier: 'INS-2026-00001',
          anneeScol: '2026-2027',
          typeDemande: 'INSCRIPTION',
          niveauDemande: 'PS',
          enfant: {
            prenom: 'Awa',
            nom: 'Coulibaly',
            dateNaissance: '2023-04-12',
            genre: 'Fille',
          },
          eleveId: ELEVE_ID,
          financier: { premierVersement: null },
          justificatifsVersement: [],
        }),
      ),
    });
    const fraisModel = makeFraisModel();
    const service = makeService({ dossierModel, fraisModel });

    await service.changerStatut(
      ECOLE_ID.toHexString(),
      DOSSIER_ID.toHexString(),
      'ACCEPTE_SOUS_RESERVE_PAIEMENT',
      'directrice@ladoniso.ml',
    );

    expect(fraisModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        ecoleId: ECOLE_ID,
        type: 'INSCRIPTION',
        montantDu: 100_000,
        montantPaye: 0,
        statut: 'IMPAYE',
        anneeScol: '2026-2027',
        dossierId: DOSSIER_ID,
        source: 'DOSSIER_ACCEPTATION',
      }),
    );
    expect(dossierModel.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({ _id: DOSSIER_ID, ecoleId: ECOLE_ID }),
      expect.objectContaining({
        $set: { 'financier.synchronisationFinanciereRequise': false },
      }),
    );
  });

  it('interdit d’annuler un dossier dont les frais d’inscription sont payés', async () => {
    const dossierModel = makeDossierModel({
      findOne: jest.fn().mockReturnValue(
        leanExecOf({
          _id: DOSSIER_ID,
          ecoleId: ECOLE_ID,
          statut: 'ACCEPTE_SOUS_RESERVE_PAIEMENT',
          numeroDossier: 'INS-2026-00001',
          financier: { premierVersement: null },
          justificatifsVersement: [],
        }),
      ),
    });
    const fraisModel = makeFraisModel();
    fraisModel.exists.mockReturnValue(execOf({ _id: new Types.ObjectId() }));
    const service = makeService({ dossierModel, fraisModel });

    await expect(
      service.changerStatut(
        ECOLE_ID.toHexString(),
        DOSSIER_ID.toHexString(),
        'ANNULE',
        'directrice@ladoniso.ml',
      ),
    ).rejects.toThrow(/paiement de frais d'inscription/);

    expect(dossierModel.updateOne).not.toHaveBeenCalled();
  });

  it('interdit de passer à INSCRIT par la route de statut', async () => {
    const dossierModel = makeDossierModel({
      findOne: jest.fn().mockReturnValue(
        leanExecOf({
          _id: DOSSIER_ID,
          ecoleId: ECOLE_ID,
          statut: 'ACCEPTE_SOUS_RESERVE_PAIEMENT',
          numeroDossier: 'INS-2026-00001',
        }),
      ),
    });
    const service = makeService({ dossierModel });

    await expect(
      service.changerStatut(
        ECOLE_ID.toHexString(),
        DOSSIER_ID.toHexString(),
        'INSCRIT',
        'directrice@ladoniso.ml',
      ),
    ).rejects.toThrow(/inscription effective/);
  });

  it('initialise le bloc financier nullable avant d’enregistrer un premier versement', async () => {
    const dossierModel = makeDossierModel({
      findOne: jest.fn().mockReturnValue(
        leanExecOf({
          _id: DOSSIER_ID,
          ecoleId: ECOLE_ID,
          statut: 'EN_INSTRUCTION',
          numeroDossier: 'INS-2026-00001',
          financier: null,
        }),
      ),
    });
    const service = makeService({ dossierModel });
    jest.spyOn(service, 'detail').mockResolvedValue({ ok: true } as never);

    await service.enregistrerVersement(
      ECOLE_ID.toHexString(),
      DOSSIER_ID.toHexString(),
      { montant: 25_000, moyen: 'especes', reference: 'RECU-25' },
      'directrice@ladoniso.ml',
    );

    expect(dossierModel.updateOne).toHaveBeenNthCalledWith(
      1,
      { _id: DOSSIER_ID, ecoleId: ECOLE_ID, financier: null },
      { $set: { financier: {} } },
    );
    expect(dossierModel.updateOne).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        _id: DOSSIER_ID,
        ecoleId: ECOLE_ID,
        'financier.premierVersement': null,
      }),
      expect.objectContaining({
        $set: {
          'financier.premierVersement': expect.objectContaining({
            montant: 25_000,
            moyen: 'especes',
            reference: 'RECU-25',
          }),
        },
      }),
    );
  });
});

describe('DossiersService — justificatifs de versement', () => {
  it('stream le justificatif demandé après relecture cloisonnée par école', async () => {
    const stream = { pipe: jest.fn() };
    const upload = makeUpload();
    upload.getObjectStream.mockResolvedValue(stream);
    const dossierModel = makeDossierModel({
      findOne: jest.fn().mockReturnValue(
        leanExecOf({
          _id: DOSSIER_ID,
          ecoleId: ECOLE_ID,
          justificatifsVersement: [
            {
              cheminObjet: 'ecoles/ladoniso/recu.pdf',
              mimeType: 'application/pdf',
              nomOriginal: 'recu-inscription.pdf',
            },
          ],
        }),
      ),
    });
    const service = makeService({ dossierModel, upload });

    const res = await service.streamJustificatif(
      ECOLE_ID.toHexString(),
      DOSSIER_ID.toHexString(),
      0,
    );

    expect(dossierModel.findOne).toHaveBeenCalledWith({
      _id: expect.any(Types.ObjectId),
      ecoleId: expect.any(Types.ObjectId),
    });
    expect(upload.getObjectStream).toHaveBeenCalledWith(
      'ecoles/ladoniso/recu.pdf',
    );
    expect(res).toEqual({
      stream,
      mimeType: 'application/pdf',
      nom: 'recu-inscription.pdf',
    });
  });

  it('refuse un index de justificatif absent sans lire le stockage objet', async () => {
    const upload = makeUpload();
    const dossierModel = makeDossierModel({
      findOne: jest.fn().mockReturnValue(
        leanExecOf({
          _id: DOSSIER_ID,
          ecoleId: ECOLE_ID,
          justificatifsVersement: [],
        }),
      ),
    });
    const service = makeService({ dossierModel, upload });

    await expect(
      service.streamJustificatif(
        ECOLE_ID.toHexString(),
        DOSSIER_ID.toHexString(),
        0,
      ),
    ).rejects.toThrow(NotFoundException);
    expect(upload.getObjectStream).not.toHaveBeenCalled();
  });
});

describe('DossiersService — inscription effective', () => {
  const dossierAccepte = {
    _id: DOSSIER_ID,
    ecoleId: ECOLE_ID,
    anneeScol: '2026-2027',
    numeroDossier: 'INS-2026-00001',
    niveauDemande: 'PS',
    statut: 'ACCEPTE_SOUS_RESERVE_PAIEMENT',
    // L'entretien de présentation conditionne l'inscription : ces tests
    // portent sur l'affectation, il est donc tenu pour fait.
    entretien: { faitLe: new Date(), faitPar: 'dir@l.ml', signataireNom: null },
    formuleHoraire: 'demi_journee_sans_cantine',
    eleveId: null,
    enfant: {
      prenom: 'Awa',
      nom: 'Coulibaly',
      dateNaissance: '2023-04-12',
      genre: 'Fille',
      villeNaissance: 'Bamako',
      paysNaissance: 'Mali',
      nationalite: 'Malienne',
    },
    responsables: [
      {
        type: 'mere',
        prenom: 'Mariam',
        nom: 'Traoré',
        telephone: 'enc:+22370000002',
      },
    ],
    contactsUrgence: [
      {
        nomComplet: 'Salif Keïta',
        lien: 'Oncle',
        telephone: 'enc:+22370000010',
      },
    ],
    personnesAutorisees: [],
    financier: { modePaiement: 'mensuel', engagementAccepte: true, premierVersement: { montant: 20000, moyen: 'especes' } },
    autorisations: {
      initiationIslamique: false,
      activitesSorties: true,
      retraitParPersonnesAutorisees: true,
      reglementInterieurAccepte: true,
      droitImage: true,
      vaccinationsAJour: true,
      autorisationDoliprane: true,
      seuilTemperatureDoliprane: 38.5,
    },
  };

  it('crée la fiche élève, l’affecte et passe le dossier à INSCRIT', async () => {
    const dossierModel = makeDossierModel({
      findOne: jest.fn().mockReturnValue(leanExecOf(dossierAccepte)),
    });
    const eleveModel = makeEleveModel();
    const service = makeService({ dossierModel, eleveModel });

    const res = await service.inscrireDepuisDossier(
      ECOLE_ID.toHexString(),
      DOSSIER_ID.toHexString(),
      'directrice@ladoniso.ml',
    );

    expect(res.sectionNom).toBe('PS A');
    const cree = eleveModel.create.mock.calls[0][0][0] as Record<string, never>;
    expect(cree.prenom).toBe('Awa');
    expect(cree.nom).toBe('Coulibaly');
    // Les contacts d'urgence redeviennent lisibles sur la fiche élève.
    expect(cree.contactsUrgence[0].telephone).toBe('+22370000010');
    // Le bloc public « personnes autorisées au retrait » alimente aussi le
    // registre opérationnel de l'élève et active automatiquement l'option.
    expect(cree.personnesAutorisees).toEqual([
      expect.objectContaining({
        prenom: 'Salif',
        nom: 'Keïta',
        telephone: '+22370000010',
      }),
    ]);
    expect(cree.autorisations.retraitParPersonnesAutorisees).toBe(true);
    // Le dossier n'écrit dans la santé que les deux consentements qu'il
    // collecte — et rien d'autre, faute de quoi il écraserait le reste.
    expect(cree.sante).toEqual({
      vaccinationsAJour: true,
      autorisationDoliprane: true,
      seuilTemperatureDoliprane: 38.5,
      updatedAt: expect.any(Date),
    });

    const patch = dossierModel.updateOne.mock.calls[0][1] as Record<
      string,
      never
    >;
    expect(patch.$set.statut).toBe('INSCRIT');
    expect(patch.$set.sectionAffecteeId).toEqual(SECTION_ID);
  });

  it('refuse d’inscrire un dossier encore à instruire', async () => {
    const dossierModel = makeDossierModel({
      findOne: jest
        .fn()
        .mockReturnValue(leanExecOf({ ...dossierAccepte, statut: 'SOUMIS' })),
    });
    const eleveModel = makeEleveModel();
    const service = makeService({ dossierModel, eleveModel });

    await expect(
      service.inscrireDepuisDossier(
        ECOLE_ID.toHexString(),
        DOSSIER_ID.toHexString(),
        'directrice@ladoniso.ml',
      ),
    ).rejects.toThrow(/ne peut pas être inscrit/);
    expect(eleveModel.create).not.toHaveBeenCalled();
  });

  it('refuse quand toutes les classes du niveau sont complètes', async () => {
    const dossierModel = makeDossierModel({
      findOne: jest.fn().mockReturnValue(leanExecOf(dossierAccepte)),
    });
    const eleveModel = makeEleveModel({
      countDocuments: jest.fn().mockReturnValue(execOf(25)),
    });
    const service = makeService({ dossierModel, eleveModel });

    await expect(
      service.inscrireDepuisDossier(
        ECOLE_ID.toHexString(),
        DOSSIER_ID.toHexString(),
        'directrice@ladoniso.ml',
      ),
    ).rejects.toThrow(/complètes/);
  });

  /**
   * Un dossier arrive sans élève rattaché depuis le retrait du jeton. Le
   * chemin « fiche existante » reste exercé : c'est celui qu'empruntera la
   * future politique de réinscription, quelle qu'elle soit.
   */
  it('réutilise la fiche élève quand le dossier en porte déjà une', async () => {
    const dossierModel = makeDossierModel({
      findOne: jest
        .fn()
        .mockReturnValue(leanExecOf({ ...dossierAccepte, eleveId: ELEVE_ID })),
    });
    const eleveModel = makeEleveModel();
    const service = makeService({ dossierModel, eleveModel });

    const res = await service.inscrireDepuisDossier(
      ECOLE_ID.toHexString(),
      DOSSIER_ID.toHexString(),
      'directrice@ladoniso.ml',
    );

    expect(eleveModel.create).not.toHaveBeenCalled();
    expect(eleveModel.updateOne).toHaveBeenCalledWith(
      { _id: ELEVE_ID, ecoleId: ECOLE_ID },
      { $set: { sante: {} } },
      expect.objectContaining({ session: expect.anything() }),
    );
    expect(eleveModel.updateOne).toHaveBeenCalledWith(
      { _id: ELEVE_ID, ecoleId: ECOLE_ID },
      expect.objectContaining({
        $set: expect.objectContaining({
          'sante.autorisationDoliprane': true,
          'sante.vaccinationsAJour': true,
        }),
      }),
      expect.objectContaining({ session: expect.anything() }),
    );
    expect(res.eleveId).toBe(ELEVE_ID.toString());
  });

  it('impute le premier versement sur plusieurs échéances générées', async () => {
    const engagementId = new Types.ObjectId();
    const droitsFraisId = new Types.ObjectId();
    const juinFraisId = new Types.ObjectId();
    const dossierModel = makeDossierModel({
      findOne: jest.fn().mockReturnValue(
        leanExecOf({
          ...dossierAccepte,
          typeDemande: 'INSCRIPTION',
          financier: {
            modePaiement: 'mensuel',
            engagementAccepte: true,
            premierVersement: {
              montant: 150_000,
              moyen: 'especes',
              reference: 'RECU-15',
            },
          },
        }),
      ),
    });
    const fraisService = makeFraisService({
      genererEngagementFinancier: jest.fn().mockResolvedValue({
        _id: engagementId,
        eleveId: ELEVE_ID,
        echeancier: [
          {
            code: 'DROITS_ENTREE',
            fraisId: droitsFraisId,
            montantNet: 120_000,
          },
          { code: 'MOIS_JUIN', fraisId: juinFraisId, montantNet: 76_000 },
        ],
      }),
      listPaiementsFrais: jest.fn().mockResolvedValue([
        {
          reference: `PV-DOSSIER-${DOSSIER_ID.toString()} / RECU-15`,
          montant: 150_000,
          statut: 'ANNULE',
        },
      ]),
      listFraisEleve: jest.fn().mockResolvedValue([
        { _id: droitsFraisId, montantDu: 120_000, montantPaye: 0 },
        { _id: juinFraisId, montantDu: 76_000, montantPaye: 0 },
      ]),
    });
    const service = makeService({ dossierModel, fraisService });
    const acteurId = DIRECTRICE_ID.toString();

    await service.inscrireDepuisDossier(
      ECOLE_ID.toHexString(),
      DOSSIER_ID.toHexString(),
      acteurId,
    );

    expect(fraisService.genererEngagementFinancier).toHaveBeenCalledWith(
      ECOLE_ID.toString(),
      acteurId,
      expect.objectContaining({
        planPaiement: 'MENSUEL',
        niveauCode: 'PS',
        formule: 'DEMI_JOURNEE_SANS_CANTINE',
      }),
    );
    expect(
      fraisService.imputerPremierVersementEngagement,
    ).toHaveBeenCalledTimes(1);
    expect(fraisService.imputerPremierVersementEngagement).toHaveBeenCalledWith(
      ECOLE_ID.toString(),
      acteurId,
      engagementId.toString(),
      150_000,
      'ESPECES',
      `PV-DOSSIER-${DOSSIER_ID.toString()} / RECU-15`,
    );

    // DossiersService ne doit plus découper lui-même le versement :
    // l'atomicité appartient désormais à FraisService.
    expect(fraisService.enregistrerPaiement).not.toHaveBeenCalled();
  });
});

describe('DossiersService — cloisonnement et suivi parent', () => {
  it('supprime définitivement un dossier visible par un compte famille après mot de passe', async () => {
    const dossier = {
      _id: DOSSIER_ID,
      ecoleId: ECOLE_ID,
      numeroDossier: 'INS-2026-00014',
      statut: 'SOUMIS',
      eleveId: null,
      comptesFamille: [DIRECTRICE_ID],
      financier: { premierVersement: null },
      justificatifsVersement: [],
    };
    const dossierModel = makeDossierModel({
      findOne: jest.fn().mockReturnValue(selectLeanExecOf(dossier)),
      deleteOne: jest.fn().mockReturnValue(execOf({ deletedCount: 1 })),
    });
    const piecesService = makePiecesService();
    const service = makeService({ dossierModel, piecesService });

    const result = await service.supprimerDefinitivement(
      ECOLE_ID.toHexString(),
      DOSSIER_ID.toHexString(),
      'directrice@ladoniso.test',
      DIRECTRICE_ID.toHexString(),
      MOT_DE_PASSE_DIRECTRICE,
    );

    expect(result.message).toContain('Dossier supprimé');
    expect(dossierModel.updateOne).not.toHaveBeenCalled();
    expect(dossierModel.deleteOne).toHaveBeenCalledWith(
      expect.objectContaining({ _id: DOSSIER_ID, ecoleId: ECOLE_ID }),
    );
    expect(piecesService.supprimerPourDossier).toHaveBeenCalledWith(
      ECOLE_ID,
      DOSSIER_ID,
    );
  });

  it('refuse la suppression si le mot de passe du compte connecté est faux', async () => {
    const dossierModel = makeDossierModel({
      findOne: jest.fn().mockReturnValue(selectLeanExecOf({ _id: DOSSIER_ID })),
      deleteOne: jest.fn().mockReturnValue(execOf({ deletedCount: 1 })),
    });
    const piecesService = makePiecesService();
    const service = makeService({ dossierModel, piecesService });

    await expect(
      service.supprimerDefinitivement(
        ECOLE_ID.toHexString(),
        DOSSIER_ID.toHexString(),
        'directrice@ladoniso.test',
        DIRECTRICE_ID.toHexString(),
        'mauvais',
      ),
    ).rejects.toThrow(/Mot de passe incorrect/);

    expect(dossierModel.findOne).not.toHaveBeenCalled();
    expect(dossierModel.deleteOne).not.toHaveBeenCalled();
    expect(piecesService.supprimerPourDossier).not.toHaveBeenCalled();
  });

  it('refuse de supprimer un dossier dont un frais d’inscription est déjà payé', async () => {
    const dossier = {
      _id: DOSSIER_ID,
      ecoleId: ECOLE_ID,
      numeroDossier: 'INS-2026-00015',
      statut: 'REFUSE',
      eleveId: null,
      comptesFamille: [],
      financier: { premierVersement: null },
      justificatifsVersement: [],
    };
    const dossierModel = makeDossierModel({
      findOne: jest.fn().mockReturnValue(selectLeanExecOf(dossier)),
      deleteOne: jest.fn().mockReturnValue(execOf({ deletedCount: 1 })),
    });
    const fraisModel = makeFraisModel();
    fraisModel.exists.mockReturnValue(execOf({ _id: new Types.ObjectId() }));
    const piecesService = makePiecesService();
    const service = makeService({ dossierModel, fraisModel, piecesService });

    await expect(
      service.supprimerDefinitivement(
        ECOLE_ID.toHexString(),
        DOSSIER_ID.toHexString(),
        'directrice@ladoniso.test',
        DIRECTRICE_ID.toHexString(),
        MOT_DE_PASSE_DIRECTRICE,
      ),
    ).rejects.toThrow(/trace de paiement/);

    expect(dossierModel.deleteOne).not.toHaveBeenCalled();
    expect(piecesService.supprimerPourDossier).not.toHaveBeenCalled();
  });

  it('ne charge aucun dossier d’une autre école', async () => {
    const dossierModel = makeDossierModel({
      findOne: jest.fn().mockReturnValue(leanExecOf(null)),
    });
    const service = makeService({ dossierModel });

    await expect(
      service.detail(AUTRE_ECOLE_ID.toHexString(), DOSSIER_ID.toHexString()),
    ).rejects.toThrow(NotFoundException);
    expect(dossierModel.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ ecoleId: AUTRE_ECOLE_ID }),
    );
  });

  it('rejette un identifiant de dossier malformé', async () => {
    const service = makeService();
    await expect(
      service.detail(ECOLE_ID.toHexString(), 'pas-un-id'),
    ).rejects.toThrow(NotFoundException);
  });

  it('exige le couple numéro + date de naissance pour le suivi', async () => {
    const dossierModel = makeDossierModel({
      findOne: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        session: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(null),
      }),
    });
    const service = makeService({ dossierModel });

    await expect(
      service.suivre('ladoniso', 'INS-2026-00001', '1999-01-01'),
    ).rejects.toThrow(NotFoundException);
    expect(dossierModel.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ 'enfant.dateNaissance': '1999-01-01' }),
    );
  });

  it('ne renvoie aucune donnée sensible dans le suivi', async () => {
    const dossierModel = makeDossierModel({
      findOne: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        session: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({
          numeroDossier: 'INS-2026-00001',
          anneeScol: '2026-2027',
          typeDemande: 'INSCRIPTION',
          niveauDemande: 'PS',
          statut: 'PIECES_MANQUANTES',
          enfant: { nomComplet: 'Awa Coulibaly', dateNaissance: '2023-04-12' },
          motifDecision: 'Extrait de naissance manquant',
        }),
      }),
    });
    const service = makeService({ dossierModel });

    const suivi = await service.suivre(
      'ladoniso',
      'INS-2026-00001',
      '2023-04-12',
    );

    expect(suivi.statut).toBe('PIECES_MANQUANTES');
    expect(Object.keys(suivi)).not.toContain('autorisations');
    expect(Object.keys(suivi)).not.toContain('responsables');
  });

  it('refuse un slug d’école inconnu', async () => {
    const service = makeService({ schoolModel: makeSchoolModel(null) });
    await expect(service.deposer('inconnue', dossierPS())).rejects.toThrow(
      NotFoundException,
    );
  });

  /**
   * Le niveau est CHOISI par la famille, et l'âge n'est qu'un indice. Un
   * redoublement ou une dérogation contredisent légitimement la cohorte :
   * refuser le dépôt renverrait la famille corriger une date qui est juste.
   */
  it('accepte un niveau que la date de naissance ne confirme pas', async () => {
    const dossierModel = makeDossierModel();
    const service = makeService({ dossierModel });

    // Née en 2023, donc en Petite Section d'après l'âge — la famille demande
    // pourtant le CP, et c'est à la direction de trancher.
    await service.deposer('ladoniso', dossierPS({ niveauDemande: 'CP' }));

    expect(dossierModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        niveauDemande: 'CP',
        categorie: 'ELEMENTAIRE',
      }),
    );
  });

  /**
   * La route est publique : le formulaire ne propose le bloc crèche qu'en
   * crèche, mais rien n'empêche un client bricolé d'en envoyer sur un
   * dossier d'élémentaire. On ne conserve pas des données que plus aucun
   * écran n'affiche.
   */
  it('n’enregistre les habitudes de crèche que sur un dossier de crèche', async () => {
    const dossierModel = makeDossierModel();
    const service = makeService({ dossierModel });

    await service.deposer(
      'ladoniso',
      dossierPS({ niveauDemande: 'CM2', creche: { nombreBiberons: '3' } }),
    );

    expect(dossierModel.create).toHaveBeenCalledWith(
      expect.objectContaining({ categorie: 'ELEMENTAIRE', creche: null }),
    );
  });

  it('conserve les habitudes déclarées sur un dossier de crèche', async () => {
    const dossierModel = makeDossierModel();
    const service = makeService({ dossierModel });

    await service.deposer(
      'ladoniso',
      dossierPS({ niveauDemande: 'NIDO', creche: { nombreBiberons: '3' } }),
    );

    expect(dossierModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        categorie: 'CRECHE',
        creche: { nombreBiberons: '3' },
      }),
    );
  });

  it('refuse un niveau inconnu du référentiel', async () => {
    const dossierModel = makeDossierModel();
    const service = makeService({ dossierModel });

    await expect(
      service.deposer('ladoniso', dossierPS({ niveauDemande: 'TERMINALE' })),
    ).rejects.toThrow(/Niveau inconnu/);
    expect(dossierModel.create).not.toHaveBeenCalled();
  });
});

/**
 * Le dépôt était silencieux : le dossier n'existait pour la direction que le
 * jour où quelqu'un ouvrait l'écran « Dossiers ». C'est ce que ces tests
 * ferment.
 */
describe('DossiersService — réception par la direction', () => {
  it('notifie directeur et admins au dépôt d’un dossier', async () => {
    const notificationRules = makeNotificationRules();
    const service = makeService({
      userModel: makeUserModel([{ _id: DIRECTRICE_ID }]),
      notificationRules,
    });

    await service.deposer('ladoniso', dossierPS());

    expect(notificationRules.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        recipients: { directionAdmins: [DIRECTRICE_ID.toHexString()] },
        // Le type conditionne l'audience ET le lien profond : sans cette
        // assertion, le dépôt a longtemps émis un « validation requise » qui
        // renvoyait la direction vers l'écran santé.
        type: 'DOSSIER_DEPOSE',
        // Le numéro rend l'événement unique : rejouer le dépôt ne peut pas
        // produire une seconde notification pour le même dossier.
        eventId: 'dossier-depose:INS-2026-00001',
        message: expect.stringContaining('Awa Coulibaly'),
      }),
    );
  });

  /**
   * Le répartiteur RÉEL, et pas un double : lui seul sait qu'un type
   * d'événement ne vise pas forcément l'audience qu'on lui passe. Un mock
   * complaisant a déjà laissé passer exactement cette erreur.
   */
  it('produit réellement une notification pour la direction au dépôt', async () => {
    const creees = jest.fn(async (n: Record<string, unknown>) => n);
    const service = makeService({
      userModel: makeUserModel([{ _id: DIRECTRICE_ID }]),
      notificationRules: new NotificationRulesService({
        create: creees,
      } as never),
    });

    await service.deposer('ladoniso', dossierPS());

    expect(creees).toHaveBeenCalledTimes(1);
    const notification = creees.mock.calls[0][0] as {
      destinataireId: string;
      type: string;
    };
    expect(notification.destinataireId).toBe(DIRECTRICE_ID.toHexString());
    expect(notification.type).toBe('DOSSIER_DEPOSE');
  });

  it('un incident de notification ne fait pas perdre le dossier', async () => {
    const dossierModel = makeDossierModel();
    const notificationRules = {
      dispatch: jest.fn().mockRejectedValue(new Error('gateway HS')),
    };
    const service = makeService({
      dossierModel,
      userModel: makeUserModel([{ _id: DIRECTRICE_ID }]),
      notificationRules,
    });

    // La famille a validé et tient son numéro : le dépôt doit aboutir même
    // si personne n'a pu être prévenu.
    const res = await service.deposer('ladoniso', dossierPS());

    expect(res.numeroDossier).toBe('INS-2026-00001');
    expect(dossierModel.create).toHaveBeenCalled();
  });
});

/**
 * Correction d'un dossier par la direction.
 *
 * Le dépôt arrive d'un formulaire rempli au téléphone : numéro faux d'un
 * chiffre, ville mal orthographiée, mère enregistrée comme père. Jusqu'ici
 * personne ne pouvait y toucher, et l'erreur se propageait jusqu'à la fiche
 * élève. Ce qui est éprouvé ici, c'est que la correction n'abîme rien
 * d'autre au passage.
 */
describe('DossiersService — correction de la fiche', () => {
  const enInstruction = (surcharge: Record<string, unknown> = {}) => ({
    _id: DOSSIER_ID,
    ecoleId: ECOLE_ID,
    anneeScol: '2026-2027',
    campagneId: CAMPAGNE_ID,
    numeroDossier: 'INS-2026-00001',
    typeDemande: 'INSCRIPTION',
    categorie: 'MATERNELLE',
    niveauDemande: 'PS',
    formuleHoraire: 'demi_journee_sans_cantine',
    statut: 'EN_INSTRUCTION',
    eleveId: null,
    enfant: {
      prenom: 'Awa',
      nom: 'Coulibaly',
      dateNaissance: '2023-04-12',
      genre: 'Fille',
      villeNaissance: 'Bamako',
      paysNaissance: 'Mali',
      nationalite: 'Malienne',
    },
    responsables: [],
    contactsUrgence: [],
    personnesAutorisees: [],
    creche: null,
    ...surcharge,
  });

  function modeleAvec(dossier: Record<string, unknown>) {
    return makeDossierModel({
      findOne: jest.fn().mockReturnValue(leanExecOf(dossier)),
    });
  }

  const acteur = 'directrice@ladoniso.ml';
  const ids = [ECOLE_ID.toHexString(), DOSSIER_ID.toHexString()] as const;

  it('n’écrit que les champs transmis', async () => {
    const dossierModel = modeleAvec(enInstruction());
    const service = makeService({ dossierModel });

    await service.mettreAJourFiche(...ids, acteur, {
      enfant: { villeNaissance: 'Ségou' },
    });

    const patch = dossierModel.updateOne.mock.calls[0][1] as Record<
      string,
      Record<string, unknown>
    >;
    expect(Object.keys(patch.$set)).toEqual(['enfant']);
    // Fusion, pas remplacement : corriger la ville ne perd pas la nationalité.
    expect(patch.$set.enfant).toEqual(
      expect.objectContaining({
        prenom: 'Awa',
        villeNaissance: 'Ségou',
        nationalite: 'Malienne',
      }),
    );
  });

  it('chiffre les coordonnées comme au dépôt', async () => {
    const dossierModel = modeleAvec(enInstruction());
    const service = makeService({ dossierModel });

    await service.mettreAJourFiche(...ids, acteur, {
      responsables: [
        {
          type: 'mere',
          prenom: 'Mariam',
          nom: 'Traoré',
          telephone: '+22370000001',
        },
      ],
    });

    const patch = dossierModel.updateOne.mock.calls[0][1] as Record<
      string,
      Record<string, unknown>
    >;
    const responsables = patch.$set.responsables as Array<
      Record<string, unknown>
    >;
    expect(responsables[0].telephone).toBe('enc:+22370000001');
    // L'identité, elle, reste en clair : elle sert à instruire et à compter.
    expect(responsables[0].prenom).toBe('Mariam');
  });

  it('recalcule la catégorie quand la classe change', async () => {
    const dossierModel = modeleAvec(enInstruction());
    const service = makeService({ dossierModel });

    await service.mettreAJourFiche(...ids, acteur, { niveauDemande: 'NIDO' });

    const patch = dossierModel.updateOne.mock.calls[0][1] as Record<
      string,
      Record<string, unknown>
    >;
    expect(patch.$set.niveauDemande).toBe('NIDO');
    // Sans ce recalcul, un dossier passé en crèche continuait de réclamer les
    // pièces d'une maternelle.
    expect(patch.$set.categorie).toBe('CRECHE');
  });

  it('trace la correction dans l’historique', async () => {
    const dossierModel = modeleAvec(enInstruction());
    const service = makeService({ dossierModel });

    await service.mettreAJourFiche(...ids, acteur, {
      enfant: { prenom: 'Awa Kadidia' },
    });

    const patch = dossierModel.updateOne.mock.calls[0][1] as Record<
      string,
      Record<string, Record<string, unknown>>
    >;
    expect(patch.$push.historique).toEqual(
      expect.objectContaining({
        de: 'EN_INSTRUCTION',
        vers: 'EN_INSTRUCTION',
        par: acteur,
        motif: expect.stringContaining('identité de l’enfant'),
      }),
    );
  });

  it('réaligne les pièces d’identité quand l’entourage change', async () => {
    const dossierModel = modeleAvec(enInstruction());
    const piecesService = makePiecesService();
    const service = makeService({ dossierModel, piecesService });

    await service.mettreAJourFiche(...ids, acteur, {
      personnesAutorisees: [{ nomComplet: 'Awa Diarra', lien: 'nourrice' }],
    });

    expect(piecesService.synchroniserPieces).toHaveBeenCalledTimes(1);
  });

  it('ne touche pas au référentiel de pièces pour une simple faute de frappe', async () => {
    const dossierModel = modeleAvec(enInstruction());
    const piecesService = makePiecesService();
    const service = makeService({ dossierModel, piecesService });

    await service.mettreAJourFiche(...ids, acteur, {
      enfant: { villeNaissance: 'Ségou' },
    });

    expect(piecesService.synchroniserPieces).not.toHaveBeenCalled();
  });

  it('n’écrit rien quand rien n’a changé', async () => {
    const dossierModel = modeleAvec(enInstruction());
    const service = makeService({ dossierModel });

    await service.mettreAJourFiche(...ids, acteur, {
      niveauDemande: 'PS',
      formuleHoraire: 'demi_journee_sans_cantine',
    });

    expect(dossierModel.updateOne).not.toHaveBeenCalled();
  });

  /**
   * Après l'admission, la fiche élève est la source de vérité. Rouvrir le
   * dossier à l'écriture ferait diverger deux copies du même enfant sans
   * qu'on sache laquelle fait foi.
   */
  it('renvoie vers la fiche élève une fois l’enfant inscrit', async () => {
    const dossierModel = modeleAvec(
      enInstruction({ statut: 'INSCRIT', eleveId: ELEVE_ID }),
    );
    const service = makeService({ dossierModel });

    await expect(
      service.mettreAJourFiche(...ids, acteur, {
        enfant: { villeNaissance: 'Ségou' },
      }),
    ).rejects.toThrow(/fiche élève/);
    expect(dossierModel.updateOne).not.toHaveBeenCalled();
  });

  it('refuse de réécrire un dossier refusé', async () => {
    const dossierModel = modeleAvec(enInstruction({ statut: 'REFUSE' }));
    const service = makeService({ dossierModel });

    await expect(
      service.mettreAJourFiche(...ids, acteur, {
        enfant: { villeNaissance: 'Ségou' },
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('refuse les habitudes de petite enfance hors crèche et maternelle', async () => {
    const dossierModel = modeleAvec(
      enInstruction({
        categorie: 'ELEMENTAIRE',
        niveauDemande: 'CM2',
      }),
    );
    const service = makeService({ dossierModel });

    await expect(
      service.mettreAJourFiche(...ids, acteur, {
        creche: { nombreBiberons: '3' },
      }),
    ).rejects.toThrow(/crèche ou maternelle/);
  });

  it('fusionne les habitudes de crèche sans effacer les autres', async () => {
    const dossierModel = modeleAvec(
      enInstruction({
        categorie: 'CRECHE',
        niveauDemande: 'NIDO',
        creche: { nombreBiberons: '3', couches: 'journee' },
      }),
    );
    const service = makeService({ dossierModel });

    await service.mettreAJourFiche(...ids, acteur, {
      creche: { nombreBiberons: '4' },
    });

    const patch = dossierModel.updateOne.mock.calls[0][1] as Record<
      string,
      Record<string, unknown>
    >;
    expect(patch.$set.creche).toEqual({
      nombreBiberons: '4',
      couches: 'journee',
    });
  });

  it('traite une chaîne vide comme un effacement', async () => {
    const dossierModel = modeleAvec(
      enInstruction({
        categorie: 'CRECHE',
        niveauDemande: 'NIDO',
        creche: { regimesParticuliers: 'sans lactose' },
      }),
    );
    const service = makeService({ dossierModel });

    await service.mettreAJourFiche(...ids, acteur, {
      creche: { regimesParticuliers: '  ' },
    });

    const patch = dossierModel.updateOne.mock.calls[0][1] as Record<
      string,
      Record<string, Record<string, unknown>>
    >;
    expect(patch.$set.creche.regimesParticuliers).toBeNull();
  });

  it('ignore une personne sans nom', async () => {
    const dossierModel = modeleAvec(enInstruction());
    const service = makeService({ dossierModel });

    await service.mettreAJourFiche(...ids, acteur, {
      contactsUrgence: [
        { nomComplet: 'Salif Keïta', telephone: '+22370000010' },
        { nomComplet: '   ' },
      ],
    });

    const patch = dossierModel.updateOne.mock.calls[0][1] as Record<
      string,
      Record<string, unknown>
    >;
    expect(patch.$set.contactsUrgence).toHaveLength(1);
  });

  it('refuse un dossier d’une autre école', async () => {
    const dossierModel = makeDossierModel({
      findOne: jest.fn().mockReturnValue(leanExecOf(null)),
    });
    const service = makeService({ dossierModel });

    await expect(
      service.mettreAJourFiche(
        AUTRE_ECOLE_ID.toHexString(),
        DOSSIER_ID.toHexString(),
        acteur,
        { enfant: { villeNaissance: 'Ségou' } },
      ),
    ).rejects.toThrow(NotFoundException);
  });
});

describe('DossiersService — fratrie', () => {
  it('valide aussi le deuxième enfant avant la première écriture', async () => {
    const service = makeService();
    const depot = jest.spyOn(service, 'deposer');
    await expect(
      service.deposerFratrie(
        'ladoniso',
        {
          idempotencyKey: 'lot-test-00000001',
          dossiers: [
            dossierPS({ idempotencyKey: 'enfant-test-000001' }),
            dossierPS({ idempotencyKey: 'enfant-test-000002', parents: {} }),
          ],
        },
        { userId: String(new Types.ObjectId()) },
      ),
    ).rejects.toThrow(/mère/);
    expect(depot).not.toHaveBeenCalled();
  });
});
