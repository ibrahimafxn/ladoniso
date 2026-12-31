import { DashboardService } from './dashboard.service';
import { StatutPresence } from '../presences/presence.schema';
import { NiveauMaitrise } from '../acquis/acquis.schema';
import { CryptoService } from '../crypto/crypto.service';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';

const ECOLE_ID = new Types.ObjectId();
const USER_ID = new Types.ObjectId();
const VALID_KEY = 'a'.repeat(64);

const chainedFind = (docs: unknown[] = []) =>
  jest.fn().mockReturnValue({
    sort: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(docs),
  });

const chainedFindOne = (doc: unknown = null) =>
  jest.fn().mockReturnValue({
    sort: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(doc),
  });

const aggregateExec = (docs: unknown[] = []) =>
  jest.fn().mockReturnValue({
    exec: jest.fn().mockResolvedValue(docs),
  });

function countByField<T extends Record<string, unknown>>(
  docs: T[],
  field: keyof T,
) {
  const counts = new Map<unknown, number>();
  for (const doc of docs) {
    const key = doc[field];
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()].map(([key, count]) => ({ _id: key, count }));
}

function makeCrypto(): CryptoService {
  const cfg = {
    getOrThrow: jest.fn().mockReturnValue(VALID_KEY),
  } as unknown as ConfigService;
  return new CryptoService(cfg);
}

function makeEleveModel(count = 5, healthDocs: unknown[] = []) {
  const countDocuments = jest
    .fn()
    .mockImplementation((query?: Record<string, unknown>) => {
      const result = query && 'personnesAutorisees' in query ? 0 : count;
      return { exec: jest.fn().mockResolvedValue(result) };
    });

  return {
    countDocuments,
    find: chainedFind(healthDocs),
    aggregate: aggregateExec([]),
  };
}

function makePresenceModel(docs: unknown[] = []) {
  const aggregate = jest.fn().mockImplementation((pipeline: unknown[]) => {
    const wantsDateGroups = JSON.stringify(pipeline.at(-1)).includes('$dateToString');
    const rows = wantsDateGroups
      ? []
      : countByField(docs as Array<Record<string, unknown>>, 'statut');
    return { exec: jest.fn().mockResolvedValue(rows) };
  });

  return {
    find: chainedFind(docs),
    aggregate,
    countDocuments: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(0) }),
  };
}

function makeAcquisModel(docs: unknown[] = [], latestPeriode: unknown = null) {
  return {
    find: chainedFind(docs),
    findOne: chainedFindOne(latestPeriode),
    aggregate: aggregateExec(
      countByField(docs as Array<Record<string, unknown>>, 'niveau'),
    ),
  };
}

function makeMessageModel(count = 0) {
  return {
    countDocuments: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(count) }),
  };
}

function makeSectionModel() {
  return {
    find: chainedFind([]),
    countDocuments: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(0) }),
  };
}

function makeEvenementModel() {
  return {
    find: chainedFind([]),
    countDocuments: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(0) }),
  };
}

function makePointageModel(docs: unknown[] = []) {
  const stats =
    docs.length > 0
      ? [
          {
            _id: null,
            nbPointes: docs.length,
            nbPresents: docs.filter(
              (doc) =>
                (doc as { heureArrivee?: string | null }).heureArrivee &&
                !(doc as { heureDepart?: string | null }).heureDepart,
            ).length,
            nbPartis: docs.filter(
              (doc) => !!(doc as { heureDepart?: string | null }).heureDepart,
            ).length,
          },
        ]
      : [];

  return {
    find: chainedFind([]),
    aggregate: aggregateExec(stats),
    countDocuments: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(0) }),
  };
}

function makeReinscriptionModel(enAttente = 0) {
  return {
    aggregate: aggregateExec([{ _id: 'SOUMIS', count: enAttente }]),
    countDocuments: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(enAttente) }),
  };
}

function makeService(
  overrides: {
    eleveCount?: number;
    presences?: unknown[];
    acquis?: unknown[];
    acquisLatestPeriode?: unknown;
    messagesNonLus?: number;
    elevesSante?: unknown[];
    pointages?: unknown[];
    reinscriptionsEnAttente?: number;
  } = {},
) {
  return new DashboardService(
    makeEleveModel(
      overrides.eleveCount ?? 10,
      overrides.elevesSante ?? [],
    ) as never,
    makePresenceModel(overrides.presences ?? []) as never,
    makeAcquisModel(
      overrides.acquis ?? [],
      overrides.acquisLatestPeriode ?? null,
    ) as never,
    makeMessageModel(overrides.messagesNonLus ?? 0) as never,
    makeSectionModel() as never,
    makeEvenementModel() as never,
    makePointageModel(overrides.pointages ?? []) as never,
    makeReinscriptionModel(overrides.reinscriptionsEnAttente ?? 0) as never,
    makeCrypto(),
  );
}

describe('DashboardService', () => {
  describe('getCompteurs', () => {
    it("retourne le nombre d'élèves actifs et messages non lus", async () => {
      const service = makeService({ eleveCount: 42, messagesNonLus: 3 });
      const result = await service.getCompteurs(
        ECOLE_ID.toHexString(),
        USER_ID.toHexString(),
      );
      expect(result.elevesActifs).toBe(42);
      expect(result.messagesNonLus).toBe(3);
    });

    it("scope les messages non lus au destinataire courant (pas toute l'école)", async () => {
      // Bug corrigé : le compteur remontait le nombre de messages non lus
      // de TOUTE l'école (tous destinataires confondus) — un directeur sans
      // message personnel voyait le total des non-lus de tous les
      // parents/enseignants de l'école (ex. 45 messages non lus à tort).
      const countDocuments = jest
        .fn()
        .mockReturnValue({ exec: jest.fn().mockResolvedValue(3) });
      const service = new DashboardService(
        makeEleveModel(10, []) as never,
        makePresenceModel([]) as never,
        makeAcquisModel([]) as never,
        { countDocuments } as never,
        makeSectionModel() as never,
        makeEvenementModel() as never,
        makePointageModel() as never,
        makeCrypto(),
      );

      await service.getCompteurs(ECOLE_ID.toHexString(), USER_ID.toHexString());

      const query = countDocuments.mock.calls[0][0];
      expect(query.destinataireId).toBeInstanceOf(Types.ObjectId);
      expect((query.destinataireId as Types.ObjectId).toHexString()).toBe(
        USER_ID.toHexString(),
      );
      expect(query.lu).toBe(false);
    });
  });

  /**
   * L'élève ne porte pas d'année scolaire : c'est sa section qui la porte.
   * Compter sur le seul `actif: true` cumulait donc toutes les promotions,
   * et après une clôture le tableau de bord affichait encore l'effectif de
   * l'année qu'on venait de fermer.
   */
  describe('portée annuelle des compteurs élèves', () => {
    const SECTION_A = new Types.ObjectId();
    const SECTION_B = new Types.ObjectId();

    function serviceAvecSections() {
      const eleveModel = makeEleveModel(42, []);
      const sectionModel = {
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          limit: jest.fn().mockReturnThis(),
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest
            .fn()
            .mockResolvedValue([{ _id: SECTION_A }, { _id: SECTION_B }]),
        }),
        countDocuments: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(0) }),
      };
      const service = new DashboardService(
        eleveModel as never,
        makePresenceModel([]) as never,
        makeAcquisModel([]) as never,
        makeMessageModel(0) as never,
        sectionModel as never,
        makeEvenementModel() as never,
        makePointageModel() as never,
        makeReinscriptionModel(0) as never,
        makeCrypto(),
      );
      return { service, eleveModel, sectionModel };
    }

    it('borne les élèves actifs aux sections de l’année demandée', async () => {
      const { service, eleveModel, sectionModel } = serviceAvecSections();

      await service.getCompteurs(
        ECOLE_ID.toHexString(),
        USER_ID.toHexString(),
        '2026-2027',
      );

      expect(sectionModel.find).toHaveBeenCalledWith(
        expect.objectContaining({ anneeScol: '2026-2027', active: true }),
      );
      const query = eleveModel.countDocuments.mock.calls[0][0] as Record<
        string,
        unknown
      >;
      expect(query.actif).toBe(true);
      expect(query.sectionId).toEqual({ $in: [SECTION_A, SECTION_B] });
    });

    it('borne l’alerte « sans autorisation de retrait » à la même année', async () => {
      const { service, eleveModel } = serviceAvecSections();

      await service.getAlertesSecurite(ECOLE_ID.toHexString(), '2026-2027');

      const requetes = eleveModel.countDocuments.mock.calls.map(
        (c) => c[0] as Record<string, unknown>,
      );
      const retrait = requetes.find((q) => 'personnesAutorisees' in q);
      expect(retrait).toBeDefined();
      expect(retrait!.sectionId).toEqual({ $in: [SECTION_A, SECTION_B] });

      const sante = eleveModel.find.mock.calls[0][0] as Record<string, unknown>;
      expect(sante.sectionId).toEqual({ $in: [SECTION_A, SECTION_B] });
    });
  });

  describe('getPresencesJour', () => {
    it('retourne 0 si aucune présence', async () => {
      const service = makeService({ presences: [] });
      const result = await service.getPresencesJour(
        ECOLE_ID.toHexString(),
        '2026-04-01',
      );
      expect(result.total).toBe(0);
      expect(result.tauxPresence).toBe(0);
    });

    it('calcule le taux de présence correctement', async () => {
      const presences = [
        { statut: StatutPresence.PRESENT },
        { statut: StatutPresence.PRESENT },
        { statut: StatutPresence.ABSENT },
        { statut: StatutPresence.CANTINE },
      ];
      const service = makeService({ presences });
      const result = await service.getPresencesJour(
        ECOLE_ID.toHexString(),
        '2026-04-01',
      );
      expect(result.total).toBe(4);
      expect(result.present).toBe(2);
      expect(result.absent).toBe(1);
      expect(result.cantine).toBe(1);
      expect(result.tauxPresence).toBe(75); // (2 présents + 1 cantine) / 4
    });

    it('compte les JUSTIFIE séparément des absents', async () => {
      const presences = [
        { statut: StatutPresence.PRESENT },
        { statut: StatutPresence.JUSTIFIE },
      ];
      const service = makeService({ presences });
      const result = await service.getPresencesJour(
        ECOLE_ID.toHexString(),
        '2026-04-01',
      );
      expect(result.justifie).toBe(1);
      expect(result.absent).toBe(0);
      expect(result.tauxPresence).toBe(50);
    });
  });

  describe('getSyntheseAcquis', () => {
    it("retourne zéros si pas d'acquis", async () => {
      const service = makeService({ acquis: [] });
      const result = await service.getSyntheseAcquis(
        ECOLE_ID.toHexString(),
        '2026-S1',
      );
      expect(result.total).toBe(0);
      expect(result.tauxAcquis).toBe(0);
    });

    it("calcule le taux d'acquis correctement", async () => {
      const acquis = [
        { niveau: NiveauMaitrise.ACQUIS },
        { niveau: NiveauMaitrise.ACQUIS },
        { niveau: NiveauMaitrise.EN_COURS },
        { niveau: NiveauMaitrise.NON_EVALUE },
      ];
      const service = makeService({ acquis });
      const result = await service.getSyntheseAcquis(
        ECOLE_ID.toHexString(),
        '2026-S1',
      );
      expect(result.total).toBe(4);
      expect(result.tauxAcquis).toBe(50); // 2/4 = 50%
    });
  });

  describe('getVueEnsemble', () => {
    it('sépare les trois dossiers ouverts de COSSEF en deux à traiter et une attente de place', async () => {
      const service = makeService();
      const aggregate = aggregateExec([
        { _id: 'EN_INSTRUCTION', count: 1 },
        { _id: 'PIECES_MANQUANTES', count: 1 },
        { _id: 'LISTE_ATTENTE', count: 1 },
      ]);
      service['dossierModel'].aggregate = aggregate;
      const vue = await service.getVueEnsemble(
        ECOLE_ID.toHexString(), '2026-2027', USER_ID.toHexString(),
      );
      expect(aggregate.mock.calls[0][0][0].$match).toEqual({
        ecoleId: ECOLE_ID,
        anneeScol: '2026-2027',
        statut: { $in: ['SOUMIS', 'EN_INSTRUCTION', 'PIECES_MANQUANTES', 'LISTE_ATTENTE'] },
      });
      expect(vue.dossiers).toEqual({
        anneeScol: '2026-2027', ouverts: 3, aTraiter: 2, enAttentePlace: 1,
      });
      expect(vue.reinscriptionsEnAttente).toBe(2);
    });

    it.each([
      [72, 72, 100],
      [72, 71, 98.61],
      [72, 12, 16.67],
      [72, 0, 0],
      [0, 0, null],
      [1, 2, null],
    ])('distingue %i inscrits et %i appels', async (eleveCount, appels, couvertureAppel) => {
      const service = makeService({
        eleveCount,
        presences: Array.from({ length: appels }, () => ({ statut: StatutPresence.PRESENT })),
      });
      const vue = await service.getVueEnsemble(
        ECOLE_ID.toHexString(), '2026-2027', USER_ID.toHexString(),
      );
      expect(vue.presencesAujourdhui).toMatchObject({
        couvertureAppel, tauxPresence: appels ? 100 : 0,
      });
    });

    it("limite la dernière période aux trimestres explicites de l'année demandée", async () => {
      const service = makeService();
      const periode = await service['resolveActiveAcquisPeriode'](
        ECOLE_ID.toHexString(),
        '2026-2027',
      );
      expect(periode).toBe('2026-2027-T1');
      expect(service['acquisModel'].findOne).toHaveBeenCalledWith({
        ecoleId: ECOLE_ID,
        periode: { $in: ['2026-2027-T1', '2026-2027-T2', '2026-2027-T3'] },
      });
    });

    it('retourne les trois sections agrégées', async () => {
      const service = makeService();
      const result = await service.getVueEnsemble(
        ECOLE_ID.toHexString(),
        '2026-S1',
        USER_ID.toHexString(),
      );
      expect(result).toHaveProperty('compteurs');
      expect(result).toHaveProperty('presencesAujourdhui');
      expect(result).toHaveProperty('acquis');
      expect(result.integrite).toEqual({
        effectifsFiables: true,
        elevesOrphelins: 0,
      });
    });

    it("résout la période acquis réelle plutôt que l'année scolaire reçue", async () => {
      // Le frontend transmet l'année scolaire ("2025-2026", utile pour
      // getElevesParSection) — jamais le format semestre de Acquis.periode.
      // getVueEnsemble doit ignorer ce mismatch et utiliser la période
      // réellement présente en base pour la synthèse acquis.
      const acquis = [
        { niveau: NiveauMaitrise.ACQUIS },
        { niveau: NiveauMaitrise.EN_COURS },
      ];
      const service = makeService({
        acquis,
        acquisLatestPeriode: { periode: '2025-2026-T3' },
      });
      const result = await service.getVueEnsemble(
        ECOLE_ID.toHexString(),
        '2025-2026',
        USER_ID.toHexString(),
      );
      expect(result.acquis.periode).toBe('2025-2026-T3');
      expect(result.acquis.total).toBe(2);
      expect(result.acquis.tauxAcquis).toBe(50);
    });

    it("enrichit presencesAujourdhui.fermeture (libellé + dates) quand l'école est fermée, en un seul aller-retour par jour", async () => {
      const calendrierScolaire = {
        getFermetureDuJour: jest.fn().mockResolvedValue({
          libelle: 'Vacances de Pâques',
          dateDebut: new Date('2026-07-24'),
          dateFin: new Date('2026-07-31'),
        }),
      };
      const service = new DashboardService(
        makeEleveModel(10, []) as never,
        makePresenceModel([]) as never,
        makeAcquisModel([]) as never,
        makeMessageModel(0) as never,
        makeSectionModel() as never,
        makeEvenementModel() as never,
        makePointageModel() as never,
        makeReinscriptionModel(0) as never,
        makeCrypto(),
        undefined,
        calendrierScolaire as never,
      );

      const result = await service.getVueEnsemble(
        ECOLE_ID.toHexString(),
        '2026-2027',
        USER_ID.toHexString(),
      );

      expect(result.presencesAujourdhui.jourFerme).toBe(true);
      expect(result.presencesAujourdhui.fermeture).toEqual({
        libelle: 'Vacances de Pâques',
        dateDebut: new Date('2026-07-24'),
        dateFin: new Date('2026-07-31'),
      });
      // 1 appel pour `presencesAujourdhui` + 1 par jour de `presences7jours`
      // (7) : aucun aller-retour supplémentaire pour peupler `fermeture`,
      // contrairement à l'ancienne implémentation qui interrogeait deux fois
      // le calendrier scolaire pour le jour courant.
      expect(calendrierScolaire.getFermetureDuJour).toHaveBeenCalledTimes(8);
    });

    it('expose fermeture: null un jour ouvré, sans requête supplémentaire', async () => {
      const calendrierScolaire = {
        getFermetureDuJour: jest.fn().mockResolvedValue(null),
      };
      const service = new DashboardService(
        makeEleveModel(10, []) as never,
        makePresenceModel([]) as never,
        makeAcquisModel([]) as never,
        makeMessageModel(0) as never,
        makeSectionModel() as never,
        makeEvenementModel() as never,
        makePointageModel() as never,
        makeReinscriptionModel(0) as never,
        makeCrypto(),
        undefined,
        calendrierScolaire as never,
      );

      const result = await service.getVueEnsemble(
        ECOLE_ID.toHexString(),
        '2026-2027',
        USER_ID.toHexString(),
      );

      expect(result.presencesAujourdhui.jourFerme).toBe(false);
      expect(result.presencesAujourdhui.fermeture).toBeNull();
      expect(calendrierScolaire.getFermetureDuJour).toHaveBeenCalledTimes(8);
    });
  });

  describe('verifyEffectifsIntegrity', () => {
    it('signale un élève dont le sectionId ne correspond à aucune section active de l’année', async () => {
      const sectionIdValide = new Types.ObjectId();
      const sectionIdOrpheline = new Types.ObjectId();
      const eleves = [
        {
          _id: new Types.ObjectId(),
          prenom: 'A',
          nom: 'B',
          sectionId: sectionIdValide,
        },
        // Référence pendante : section supprimée / archivée / autre année —
        // jamais nettoyée sur cet élève.
        {
          _id: new Types.ObjectId(),
          prenom: 'C',
          nom: 'D',
          sectionId: sectionIdOrpheline,
        },
        {
          _id: new Types.ObjectId(),
          prenom: 'E',
          nom: 'F',
          sectionId: undefined,
        },
      ];
      const elevesOrphelins = [eleves[1]];
      const eleveModel = {
        find: chainedFind(elevesOrphelins),
        countDocuments: jest.fn().mockImplementation((query) => {
          const count =
            query?.sectionId?.$in !== undefined ? 1 : query?.$or ? 1 : 3;
          return { exec: jest.fn().mockResolvedValue(count) };
        }),
      };
      const sectionModel = { find: chainedFind([{ _id: sectionIdValide }]) };

      const service = new DashboardService(
        eleveModel as never,
        makePresenceModel([]) as never,
        makeAcquisModel([]) as never,
        makeMessageModel(0) as never,
        sectionModel as never,
        makeEvenementModel() as never,
        makePointageModel() as never,
        makeReinscriptionModel(0) as never,
        makeCrypto(),
      );

      const result = await service.verifyEffectifsIntegrity(
        ECOLE_ID.toHexString(),
        '2025-2026',
      );

      expect(result.fiable).toBe(false);
      expect(result.elevesActifs).toBe(3);
      expect(result.sommeElevesParSection).toBe(1);
      expect(result.elevesSansClasse).toBe(1);
      expect(result.elevesOrphelins).toHaveLength(1);
      expect(result.elevesOrphelins[0]).toMatchObject({ nom: 'C D' });
    });

    it('est fiable quand chaque élève est soit en section active, soit sans classe', async () => {
      const sectionIdValide = new Types.ObjectId();
      const _eleves = [
        {
          _id: new Types.ObjectId(),
          prenom: 'A',
          nom: 'B',
          sectionId: sectionIdValide,
        },
      ];
      const eleveModel = {
        find: chainedFind([]),
        countDocuments: jest.fn().mockImplementation((query) => {
          const count =
            query?.sectionId?.$in !== undefined ? 1 : query?.$or ? 0 : 1;
          return { exec: jest.fn().mockResolvedValue(count) };
        }),
      };
      const sectionModel = { find: chainedFind([{ _id: sectionIdValide }]) };

      const service = new DashboardService(
        eleveModel as never,
        makePresenceModel([]) as never,
        makeAcquisModel([]) as never,
        makeMessageModel(0) as never,
        sectionModel as never,
        makeEvenementModel() as never,
        makePointageModel() as never,
        makeReinscriptionModel(0) as never,
        makeCrypto(),
      );

      const result = await service.verifyEffectifsIntegrity(
        ECOLE_ID.toHexString(),
        '2025-2026',
      );

      expect(result.fiable).toBe(true);
      expect(result.elevesOrphelins).toEqual([]);
    });
  });

  describe('getPointageJour', () => {
    it('agrège les pointages du jour sans charger tous les documents', async () => {
      const service = makeService({
        pointages: [
          { heureArrivee: '08:01', heureDepart: null },
          { heureArrivee: '08:04', heureDepart: '12:05' },
          { heureArrivee: '08:11', heureDepart: null },
        ],
      });

      await expect(
        service.getPointageJour(ECOLE_ID.toHexString()),
      ).resolves.toEqual({
        nbPointes: 3,
        nbPresents: 2,
        nbPartis: 1,
      });
    });
  });

  describe('getAlertesSecurite', () => {
    it('ne signale aucune allergie pour les huit fiches de démonstration', async () => {
      const crypto = makeCrypto();
      const service = makeService({
        elevesSante: Array.from({ length: 8 }, () => ({
          sante: { allergies: crypto.encrypt('Aucune signalée'), traitements: null },
        })),
      });

      const result = await service.getAlertesSecurite(ECOLE_ID.toHexString());
      expect(result.avecAllergie).toBe(0);
    });

    it('ignore les réponses négatives mais conserve les précisions', async () => {
      const crypto = makeCrypto();
      const service = makeService({
        elevesSante: [
          ' AUCUNE  allergie connue. ',
          'Aucun',
          'Non',
          'R.A.S.',
          'Néant',
          'Rien à signaler',
          'Aucune sauf arachides',
        ].map((text) => ({
          sante: { allergies: crypto.encrypt(text), traitements: null },
        })),
      });

      const result = await service.getAlertesSecurite(ECOLE_ID.toHexString());
      expect(result.avecAllergie).toBe(1);
    });

    it('compte uniquement les données santé déchiffrables et non vides', async () => {
      const crypto = makeCrypto();
      const service = makeService({
        elevesSante: [
          {
            sante: {
              allergies: crypto.encrypt('arachides'),
              traitements: null,
            },
          },
          {
            sante: {
              allergies: crypto.encrypt('   '),
              traitements: null,
            },
          },
          {
            sante: {
              allergies: 'donnee-invalide',
              traitements: crypto.encrypt('ventoline'),
            },
          },
          { sante: { allergies: null, traitements: null } },
        ],
      });

      const result = await service.getAlertesSecurite(ECOLE_ID.toHexString());

      expect(result).toEqual({
        avecAllergie: 1,
        avecTraitement: 1,
        sansSortieAutorisee: 0,
      });
    });
  });
});
