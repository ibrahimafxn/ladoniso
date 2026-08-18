import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { RgpdService } from './rgpd.service';
import { CryptoService } from '../crypto/crypto.service';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';

const VALID_KEY = 'a'.repeat(64);
const ELEVE_ID = new Types.ObjectId();
const ECOLE_ID = new Types.ObjectId();
const USER = {
  userId: 'staff-1',
  roles: ['ADMIN'],
  ecoleId: ECOLE_ID.toString(),
};

function makeCrypto(): CryptoService {
  const cfg = {
    getOrThrow: jest.fn().mockReturnValue(VALID_KEY),
  } as unknown as ConfigService;
  return new CryptoService(cfg);
}

const baseEleve = {
  _id: ELEVE_ID,
  ecoleId: ECOLE_ID,
  prenom: 'Aminata',
  nom: 'Diallo',
  dateNaissance: new Date('2021-01-15'),
  actif: true,
  sante: null,
  responsablesLegaux: [],
  consentementImage: null,
};

function makeEleveModel(doc: unknown) {
  return {
    findById: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(doc),
    }),
    findByIdAndUpdate: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
  };
}

function makeSimpleModel(docs: unknown[] = []) {
  return {
    find: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(docs),
    }),
    deleteMany: jest.fn().mockResolvedValue({ deletedCount: 0 }),
  };
}

/**
 * Les 14 collections ajoutées lors de la correction de l'effacement/export
 * partiel (cf. audit — seuls presences/acquis/portfolio étaient couverts).
 * Noms de clés alignés sur les paramètres du constructeur `RgpdService`,
 * ajoutés après `upload` — `extraArgs` reproduit cet ordre exact.
 */
function makeExtraModels(docs: Partial<Record<string, unknown[]>> = {}) {
  return {
    galeriePhoto: makeSimpleModel(docs.galeriePhoto),
    observation: makeSimpleModel(docs.observation),
    vieQuotidienne: makeSimpleModel(docs.vieQuotidienne),
    evaluation: makeSimpleModel(docs.evaluation),
    appreciation: makeSimpleModel(docs.appreciation),
    cantineRepas: makeSimpleModel(docs.cantineRepas),
    presenceActivite: makeSimpleModel(docs.presenceActivite),
    pointage: makeSimpleModel(docs.pointage),
    recommandationParentale: makeSimpleModel(docs.recommandationParentale),
    animation: makeSimpleModel(docs.animation),
    reinscription: makeSimpleModel(docs.reinscription),
    frais: makeSimpleModel(docs.frais),
    paiement: makeSimpleModel(docs.paiement),
    paiementCinetpay: makeSimpleModel(docs.paiementCinetpay),
  };
}

type ExtraModels = ReturnType<typeof makeExtraModels>;

/** Ordre positionnel exact attendu par le constructeur `RgpdService`. */
function extraArgs(extra: ExtraModels) {
  return [
    extra.galeriePhoto,
    extra.observation,
    extra.vieQuotidienne,
    extra.evaluation,
    extra.appreciation,
    extra.cantineRepas,
    extra.presenceActivite,
    extra.pointage,
    extra.recommandationParentale,
    extra.animation,
    extra.reinscription,
    extra.frais,
    extra.paiement,
    extra.paiementCinetpay,
  ];
}

/** Construit un service avec des collections associées pré-remplies. */
function makeServiceWith(opts: {
  eleve?: unknown;
  presences?: unknown[];
  acquis?: unknown[];
  portfolio?: unknown[];
  messages?: unknown[];
  extra?: ExtraModels;
}) {
  const extra = opts.extra ?? makeExtraModels();
  return new RgpdService(
    makeEleveModel('eleve' in opts ? opts.eleve : baseEleve) as never,
    makeSimpleModel(opts.presences) as never,
    makeSimpleModel(opts.acquis) as never,
    makeSimpleModel(opts.portfolio) as never,
    makeSimpleModel(opts.messages) as never,
    makeJournalModel() as never,
    makeCrypto(),
    makeUpload() as never,
    ...(extraArgs(extra) as never[]),
  );
}

function makeJournalModel() {
  return { create: jest.fn().mockResolvedValue(undefined) };
}

function makeUpload() {
  return { deletePhoto: jest.fn().mockResolvedValue(undefined) };
}

function makeService(eleveDoc: unknown = baseEleve) {
  const crypto = makeCrypto();
  return new RgpdService(
    makeEleveModel(eleveDoc) as never,
    makeSimpleModel() as never, // presences
    makeSimpleModel() as never, // acquis
    makeSimpleModel() as never, // portfolio
    makeSimpleModel() as never, // messages
    makeJournalModel() as never,
    crypto,
    makeUpload() as never,
    ...(extraArgs(makeExtraModels()) as never[]),
  );
}

describe('RgpdService', () => {
  describe('getRegistre', () => {
    it('retourne le registre des traitements Art.30', () => {
      const service = makeService();
      const registre = service.getRegistre();
      expect(registre.traitements.length).toBeGreaterThan(5);
      expect(registre.traitements[0]).toHaveProperty('module');
      expect(registre.traitements[0]).toHaveProperty('base_legale');
    });
  });

  describe('exportPortabilite', () => {
    it('lève NotFoundException si élève inexistant', async () => {
      const service = makeService(null);
      await expect(
        service.exportPortabilite(ELEVE_ID.toHexString(), USER),
      ).rejects.toThrow(NotFoundException);
    });

    it("retourne les données de l'élève", async () => {
      const service = makeService();
      const result = await service.exportPortabilite(
        ELEVE_ID.toHexString(),
        USER,
      );
      expect(result).toHaveProperty('eleve');
      expect(result).toHaveProperty('presences');
      expect(result).toHaveProperty('acquis');
      expect(result).toHaveProperty('portfolio');
      expect(result).toHaveProperty('messages');
      expect(result).toHaveProperty('exportDate');
    });

    // Non-régression : l'effacement/l'export ne couvraient que 3 collections
    // (presences/acquis/portfolio) sur une quinzaine liées à un dossier
    // élève — photos, carnet numérique, notes, cantine, etc. restaient hors
    // périmètre. Cf. rapport d'audit RGPD.
    it('inclut les 14 collections ajoutées lors de la correction du périmètre RGPD', async () => {
      const service = makeService();
      const result = await service.exportPortabilite(
        ELEVE_ID.toHexString(),
        USER,
      );
      for (const key of [
        'photos',
        'observationsCarnetNumerique',
        'vieQuotidienne',
        'evaluations',
        'appreciations',
        'cantine',
        'activitesExtraScolaire',
        'pointages',
        'recommandationsAideMaison',
        'animations',
        'reinscriptions',
        'frais',
        'paiements',
        'paiementsMobile',
      ]) {
        expect(result).toHaveProperty(key);
      }
    });

    it("déchiffre le texte des observations du carnet numérique dans l'export", async () => {
      const crypto = makeCrypto();
      const extra = makeExtraModels({
        observation: [
          {
            periode: '2026-T1',
            texteChiffre: crypto.encrypt('Progrès notable en lecture'),
          },
        ],
      });
      const service = makeServiceWith({ extra });
      const result = await service.exportPortabilite(
        ELEVE_ID.toHexString(),
        USER,
      );
      const observations =
        result.observationsCarnetNumerique as unknown as Array<{
          texte: string;
          texteChiffre?: string;
        }>;
      expect(observations[0].texte).toBe('Progrès notable en lecture');
      expect(observations[0].texteChiffre).toBeUndefined();
    });

    it('inclut frais/paiements dans la portabilité (dus au parent, contrairement à l’effacement)', async () => {
      const extra = makeExtraModels({
        frais: [{ libelle: 'Mensualité janvier', montantDu: 15000 }],
        paiement: [{ montant: 15000, numeroRecu: 'REC-2026-00001' }],
      });
      const service = makeServiceWith({ extra });
      const result = await service.exportPortabilite(
        ELEVE_ID.toHexString(),
        USER,
      );
      expect(result.frais).toHaveLength(1);
      expect(result.paiements).toHaveLength(1);
    });

    it("déchiffre les données santé dans l'export", async () => {
      const crypto = makeCrypto();
      const eleve = {
        ...baseEleve,
        sante: {
          allergies: crypto.encrypt('arachides'),
          pathologies: null,
          traitements: null,
          medecinContact: null,
          updatedAt: new Date(),
        },
      };
      const service = new RgpdService(
        makeEleveModel(eleve) as never,
        makeSimpleModel() as never,
        makeSimpleModel() as never,
        makeSimpleModel() as never,
        makeSimpleModel() as never,
        makeJournalModel() as never,
        crypto,
        makeUpload() as never,
        ...(extraArgs(makeExtraModels()) as never[]),
      );
      const result = await service.exportPortabilite(
        ELEVE_ID.toHexString(),
        USER,
      );
      expect(
        (result.eleve as { sante: { allergies: string } }).sante?.allergies,
      ).toBe('arachides');
    });

    it("refuse l'export à un parent pour un enfant qui n'est pas le sien (IDOR)", async () => {
      const service = makeService({
        ...baseEleve,
        parentIds: [new Types.ObjectId()],
      });
      const parent = {
        userId: 'autre-parent',
        roles: ['PARENT'],
        ecoleId: ECOLE_ID.toString(),
      };
      await expect(
        service.exportPortabilite(ELEVE_ID.toHexString(), parent),
      ).rejects.toThrow(ForbiddenException);
    });

    it("refuse l'export inter-établissement (isolation multi-tenant)", async () => {
      const service = makeService(baseEleve);
      const autreEcole = {
        userId: 'admin-2',
        roles: ['ADMIN'],
        ecoleId: new Types.ObjectId().toString(),
      };
      await expect(
        service.exportPortabilite(ELEVE_ID.toHexString(), autreEcole),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('effacer', () => {
    it('lève NotFoundException si élève inexistant', async () => {
      const service = makeService(null);
      await expect(
        service.effacer(ELEVE_ID.toHexString(), USER),
      ).rejects.toThrow(NotFoundException);
    });

    it('anonymise les données et supprime les entrées associées', async () => {
      const presenceModel = makeSimpleModel();
      const acquisModel = makeSimpleModel();
      const portfolioModel = makeSimpleModel();
      const eleveModel = makeEleveModel(baseEleve);
      const journalModel = makeJournalModel();
      const extra = makeExtraModels();

      const service = new RgpdService(
        eleveModel as never,
        presenceModel as never,
        acquisModel as never,
        portfolioModel as never,
        makeSimpleModel() as never,
        journalModel as never,
        makeCrypto(),
        makeUpload() as never,
        ...(extraArgs(extra) as never[]),
      );

      const result = await service.effacer(ELEVE_ID.toHexString(), USER);
      expect(eleveModel.findByIdAndUpdate).toHaveBeenCalledWith(
        ELEVE_ID,
        expect.objectContaining({ prenom: 'ANONYMISÉ', nom: 'ANONYMISÉ' }),
      );
      expect(presenceModel.deleteMany).toHaveBeenCalled();
      expect(acquisModel.deleteMany).toHaveBeenCalled();
      expect(portfolioModel.deleteMany).toHaveBeenCalled();
      expect(journalModel.create).toHaveBeenCalled();
      expect(result.message).toContain('Art. 17 RGPD');
    });

    // Non-régression : effacer() ne purgeait que presences/acquis/portfolio.
    // Photos, carnet numérique, vie quotidienne, notes, cantine, extra-
    // scolaire, pointage, recommandations, animations et réinscriptions
    // restaient en base malgré la confirmation "données effacées".
    it('purge les 11 collections personnelles ajoutées lors de la correction du périmètre RGPD', async () => {
      const extra = makeExtraModels();
      const service = new RgpdService(
        makeEleveModel(baseEleve) as never,
        makeSimpleModel() as never,
        makeSimpleModel() as never,
        makeSimpleModel() as never,
        makeSimpleModel() as never,
        makeJournalModel() as never,
        makeCrypto(),
        makeUpload() as never,
        ...(extraArgs(extra) as never[]),
      );

      await service.effacer(ELEVE_ID.toHexString(), USER);

      expect(extra.galeriePhoto.deleteMany).toHaveBeenCalledWith({
        eleveId: ELEVE_ID,
      });
      expect(extra.observation.deleteMany).toHaveBeenCalledWith({
        eleveId: ELEVE_ID,
      });
      expect(extra.vieQuotidienne.deleteMany).toHaveBeenCalledWith({
        eleveId: ELEVE_ID,
      });
      expect(extra.evaluation.deleteMany).toHaveBeenCalledWith({
        eleveId: ELEVE_ID,
      });
      expect(extra.appreciation.deleteMany).toHaveBeenCalledWith({
        eleveId: ELEVE_ID,
      });
      expect(extra.cantineRepas.deleteMany).toHaveBeenCalledWith({
        eleveId: ELEVE_ID,
      });
      expect(extra.presenceActivite.deleteMany).toHaveBeenCalledWith({
        eleveId: ELEVE_ID,
      });
      expect(extra.pointage.deleteMany).toHaveBeenCalledWith({
        eleveId: ELEVE_ID,
      });
      expect(extra.recommandationParentale.deleteMany).toHaveBeenCalledWith({
        eleveId: ELEVE_ID,
      });
      expect(extra.animation.deleteMany).toHaveBeenCalledWith({
        eleveId: ELEVE_ID,
      });
      expect(extra.reinscription.deleteMany).toHaveBeenCalledWith({
        eleveId: ELEVE_ID,
      });
    });

    // Choix produit assumé : les dossiers financiers (obligation légale de
    // conservation comptable, Art.17.3.b) ne sont PAS supprimés par le droit
    // à l'oubli, contrairement au reste des données personnelles.
    it('ne supprime PAS les collections financières (obligation légale de conservation)', async () => {
      const extra = makeExtraModels();
      const service = new RgpdService(
        makeEleveModel(baseEleve) as never,
        makeSimpleModel() as never,
        makeSimpleModel() as never,
        makeSimpleModel() as never,
        makeSimpleModel() as never,
        makeJournalModel() as never,
        makeCrypto(),
        makeUpload() as never,
        ...(extraArgs(extra) as never[]),
      );

      await service.effacer(ELEVE_ID.toHexString(), USER);

      expect(extra.frais.deleteMany).not.toHaveBeenCalled();
      expect(extra.paiement.deleteMany).not.toHaveBeenCalled();
      expect(extra.paiementCinetpay.deleteMany).not.toHaveBeenCalled();
    });

    it('supprime aussi les fichiers MinIO des photos de galerie taguées à l’élève', async () => {
      const upload = makeUpload();
      const extra = makeExtraModels({
        galeriePhoto: [{ minioPath: 'schools/x/galerie/photo-1.jpg' }],
      });
      const service = new RgpdService(
        makeEleveModel(baseEleve) as never,
        makeSimpleModel() as never,
        makeSimpleModel() as never,
        makeSimpleModel() as never,
        makeSimpleModel() as never,
        makeJournalModel() as never,
        makeCrypto(),
        upload as never,
        ...(extraArgs(extra) as never[]),
      );

      await service.effacer(ELEVE_ID.toHexString(), USER);

      expect(upload.deletePhoto).toHaveBeenCalledWith(
        'schools/x/galerie/photo-1.jpg',
      );
    });
  });

  describe('opposition', () => {
    it('lève NotFoundException si élève inexistant', async () => {
      const service = makeService(null);
      await expect(
        service.opposition(
          { eleveId: ELEVE_ID.toHexString(), module: 'sante', motif: 'test' },
          USER,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it("enregistre l'opposition et retourne les détails", async () => {
      const journalModel = makeJournalModel();
      const service = new RgpdService(
        makeEleveModel(baseEleve) as never,
        makeSimpleModel() as never,
        makeSimpleModel() as never,
        makeSimpleModel() as never,
        makeSimpleModel() as never,
        journalModel as never,
        makeCrypto(),
        makeUpload() as never,
        ...(extraArgs(makeExtraModels()) as never[]),
      );
      const result = await service.opposition(
        {
          eleveId: ELEVE_ID.toHexString(),
          module: 'presences',
          motif: 'vie privée',
        },
        USER,
      );
      expect(journalModel.create).toHaveBeenCalled();
      expect(result.module).toBe('presences');
      expect(result.message).toContain('Opposition');
    });

    it("refuse l'opposition d'un parent sur un enfant tiers", async () => {
      const service = makeService({
        ...baseEleve,
        parentIds: [new Types.ObjectId()],
      });
      const parent = {
        userId: 'autre-parent',
        roles: ['PARENT'],
        ecoleId: ECOLE_ID.toString(),
      };
      await expect(
        service.opposition(
          { eleveId: ELEVE_ID.toHexString(), module: 'sante', motif: 'x' },
          parent,
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('rectification', () => {
    it('lève NotFoundException si élève inexistant', async () => {
      const service = makeService(null);
      await expect(
        service.rectification(
          {
            eleveId: ELEVE_ID.toHexString(),
            champ: 'prenom',
            valeurSouhaitee: 'Aminata',
            motif: 'faute de frappe',
          },
          USER,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('journalise la demande et renvoie une échéance légale (< 30 j)', async () => {
      const journalModel = makeJournalModel();
      const service = new RgpdService(
        makeEleveModel(baseEleve) as never,
        makeSimpleModel() as never,
        makeSimpleModel() as never,
        makeSimpleModel() as never,
        makeSimpleModel() as never,
        journalModel as never,
        makeCrypto(),
        makeUpload() as never,
        ...(extraArgs(makeExtraModels()) as never[]),
      );
      const result = await service.rectification(
        {
          eleveId: ELEVE_ID.toHexString(),
          champ: 'dateNaissance',
          valeurSouhaitee: '2021-01-15',
          motif: 'date erronée',
        },
        USER,
      );
      expect(journalModel.create).toHaveBeenCalled();
      expect(result.statut).toBe('EN_ATTENTE_VALIDATION');
      expect(result.champ).toBe('dateNaissance');
      const jours =
        (new Date(result.echeanceLegale).getTime() - Date.now()) / 86_400_000;
      expect(jours).toBeGreaterThan(29);
      expect(jours).toBeLessThanOrEqual(30);
    });
  });

  describe('exportPortabilitePdf', () => {
    it('lève NotFoundException si élève inexistant', async () => {
      const service = makeServiceWith({ eleve: null });
      await expect(
        service.exportPortabilitePdf(ELEVE_ID.toHexString(), USER),
      ).rejects.toThrow(NotFoundException);
    });

    it('génère un PDF non vide pour un élève sans données associées', async () => {
      const service = makeServiceWith({ eleve: baseEleve });
      const buf = await service.exportPortabilitePdf(
        ELEVE_ID.toHexString(),
        USER,
      );
      expect(Buffer.isBuffer(buf)).toBe(true);
      expect(buf.length).toBeGreaterThan(500);
      // En-tête PDF
      expect(buf.subarray(0, 4).toString()).toBe('%PDF');
    });

    it('génère un PDF complet exerçant toutes les sections', async () => {
      const crypto = makeCrypto();
      const eleve = {
        ...baseEleve,
        genre: 'F',
        section: 'Petite Section A',
        sante: {
          allergies: crypto.encrypt('arachides'),
          pathologies: crypto.encrypt('asthme léger'),
          traitements: crypto.encrypt('ventoline'),
          medecinContact: crypto.encrypt('Dr Traoré'),
          updatedAt: new Date('2026-02-01'),
        },
        responsablesLegaux: [
          {
            type: 'mere',
            prenom: 'Fatou',
            nom: 'Diallo',
            telephone: '+2250700000000',
            email: 'fatou@example.ci',
            autoriteParentale: true,
          },
          { type: 'pere', prenom: 'Moussa', nom: 'Diallo' },
        ],
        consentementImage: {
          accord: true,
          dateSignature: new Date('2025-09-01'),
          dateRetrait: new Date('2026-05-01'),
        },
      };
      // 18 présences → déclenche le résumé + la troncature « … et N entrée(s) »
      const presences = Array.from({ length: 18 }, (_, i) => ({
        date: new Date(2026, 0, i + 1),
        present: i % 3 !== 0,
        motif: i % 3 === 0 ? 'maladie' : null,
      }));
      const acquis = [
        { periode: 'T1', competence: 'Compter jusqu’à 10', niveau: 'acquis' },
        {
          periode: 'T1',
          competence: 'Reconnaître les couleurs',
          niveau: 'en_cours',
        },
        {
          periode: 'T2',
          competence: 'Écrire son prénom',
          niveau: 'non_evalue',
        },
      ];
      // 22 messages → déclenche la troncature « … et N autre(s) »
      const messages = Array.from({ length: 22 }, (_, i) => ({
        createdAt: new Date(2026, 1, i + 1),
        sujet: `Message ${i + 1}`,
        corps: crypto.encrypt(`corps ${i + 1}`),
      }));

      const service = new RgpdService(
        makeEleveModel(eleve) as never,
        makeSimpleModel(presences) as never,
        makeSimpleModel(acquis) as never,
        makeSimpleModel([]) as never,
        makeSimpleModel(messages) as never,
        makeJournalModel() as never,
        crypto,
        makeUpload() as never,
        ...(extraArgs(makeExtraModels()) as never[]),
      );

      const buf = await service.exportPortabilitePdf(
        ELEVE_ID.toHexString(),
        USER,
      );
      expect(Buffer.isBuffer(buf)).toBe(true);
      expect(buf.subarray(0, 4).toString()).toBe('%PDF');
      expect(buf.length).toBeGreaterThan(2000);
    });
  });
});
