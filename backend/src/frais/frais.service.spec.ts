import { CampagneInscription } from '../inscriptions/campagne-inscription.schema';
import { Test, TestingModule } from '@nestjs/testing';
import {
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { FraisService } from './frais.service';
import { Frais } from './frais.schema';
import { Paiement } from './paiement.schema';
import { Counter } from './counter.schema';
import { GrilleTarifaire } from './grille-tarifaire.schema';
import { Foyer } from './foyer.schema';
import { EngagementFinancier } from './engagement-financier.schema';
import { FraisIntegriteCache } from './frais-integrite-cache.schema';
import { Eleve } from '../eleves/eleve.schema';
import { School } from '../schools/school.schema';
import { Section } from '../sections/section.schema';
import { PlanPaiementLifecycleService } from './plan-paiement-lifecycle.service';

const ECOLE_ID = new Types.ObjectId().toHexString();
const ELEVE_ID = new Types.ObjectId().toHexString();
const PARENT_ID = new Types.ObjectId().toHexString();
const FRAIS_ID = new Types.ObjectId().toHexString();
const PAIEMENT_ID = new Types.ObjectId().toHexString();

const makeSortLeanQuery = (result: unknown) => ({
  sort: jest.fn().mockReturnThis(),
  lean: jest.fn().mockResolvedValue(result),
});

const makeSelectLeanQuery = (result: unknown) => ({
  select: jest.fn().mockReturnThis(),
  lean: jest.fn().mockResolvedValue(result),
});

const makeSelectLeanExecQuery = (result: unknown) => ({
  select: jest.fn().mockReturnThis(),
  lean: jest.fn().mockReturnThis(),
  exec: jest.fn().mockResolvedValue(result),
});

const makeSelectSortLeanExecQuery = (result: unknown) => ({
  select: jest.fn().mockReturnThis(),
  sort: jest.fn().mockReturnThis(),
  lean: jest.fn().mockReturnThis(),
  exec: jest.fn().mockResolvedValue(result),
});

const makeLeanQuery = (result: unknown) => ({
  lean: jest.fn().mockResolvedValue(result),
});

const makeSessionLeanQuery = (result: unknown) => ({
  session: jest.fn().mockReturnThis(),
  lean: jest.fn().mockResolvedValue(result),
});

// Simule `query.session(session)` directement awaité (sans `.exec()`), tel
// qu'utilisé par les chemins transactionnels (deleteFrais, enregistrerPaiement).
const makeSessionQuery = (result: unknown) => ({
  session: jest.fn().mockResolvedValue(result),
});

const makeExecQuery = (result: unknown) => ({
  exec: jest.fn().mockResolvedValue(result),
});

const makeLeanExecQuery = (result: unknown) => ({
  lean: jest.fn().mockReturnThis(),
  exec: jest.fn().mockResolvedValue(result),
});

const makeSession = () => ({
  withTransaction: jest.fn(async (fn: () => Promise<unknown>) => fn()),
  endSession: jest.fn().mockResolvedValue(undefined),
});

type MockModel = Partial<Record<keyof Model<unknown>, jest.Mock>> & {
  findOne?: jest.Mock;
  find?: jest.Mock;
  findById?: jest.Mock;
  findByIdAndUpdate?: jest.Mock;
  findOneAndUpdate?: jest.Mock;
  findOneAndDelete?: jest.Mock;
  create?: jest.Mock;
  countDocuments?: jest.Mock;
  deleteMany?: jest.Mock;
};

const makeModel = (overrides: MockModel = {}) => ({
  findOne: jest.fn(),
  find: jest.fn(),
  findById: jest.fn(),
  findByIdAndUpdate: jest.fn(),
  findOneAndUpdate: jest.fn(),
  findOneAndDelete: jest.fn(),
  create: jest.fn(),
  countDocuments: jest.fn(),
  deleteMany: jest.fn(),
  aggregate: jest.fn(),
  ...overrides,
});

describe('FraisService', () => {
  let service: FraisService;
  let fraisModel: ReturnType<typeof makeModel>;
  let paiementModel: ReturnType<typeof makeModel>;
  let counterModel: ReturnType<typeof makeModel>;
  let grilleModel: ReturnType<typeof makeModel>;
  let foyerModel: ReturnType<typeof makeModel>;
  let engagementModel: ReturnType<typeof makeModel>;
  let integriteCacheModel: ReturnType<typeof makeModel>;
  let eleveModel: ReturnType<typeof makeModel>;
  let schoolModel: ReturnType<typeof makeModel>;
  let sectionModel: ReturnType<typeof makeModel>;
  let session: ReturnType<typeof makeSession>;
  let connection: { startSession: jest.Mock };

  beforeEach(async () => {
    fraisModel = makeModel();
    paiementModel = makeModel();
    counterModel = makeModel();
    grilleModel = makeModel();
    foyerModel = makeModel();
    engagementModel = makeModel();
    integriteCacheModel = makeModel();
    eleveModel = makeModel();
    schoolModel = makeModel();
    sectionModel = makeModel();
    session = makeSession();
    connection = { startSession: jest.fn().mockResolvedValue(session) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FraisService,
        { provide: getModelToken(CampagneInscription.name), useValue: makeModel() },
        { provide: getModelToken(Frais.name), useValue: fraisModel },
        { provide: getModelToken(Paiement.name), useValue: paiementModel },
        { provide: getModelToken(Counter.name), useValue: counterModel },
        { provide: getModelToken(GrilleTarifaire.name), useValue: grilleModel },
        { provide: getModelToken(Foyer.name), useValue: foyerModel },
        {
          provide: getModelToken(EngagementFinancier.name),
          useValue: engagementModel,
        },
        {
          provide: getModelToken(FraisIntegriteCache.name),
          useValue: integriteCacheModel,
        },
        { provide: getModelToken(Eleve.name), useValue: eleveModel },
        { provide: getModelToken(School.name), useValue: schoolModel },
        { provide: getModelToken(Section.name), useValue: sectionModel },
        { provide: getConnectionToken(), useValue: connection },
        {
          provide: PlanPaiementLifecycleService,
          useValue: {
            verifierAvantPaiement: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    service = module.get<FraisService>(FraisService);
  });

  describe('createFrais', () => {
    const dto = {
      eleveId: ELEVE_ID,
      libelle: 'Frais cantine',
      type: 'CANTINE' as const,
      montantDu: 1000,
      anneeScol: '2025-2026',
    };

    it("rejette si l'élève n'appartient pas à l'école de l'appelant", async () => {
      eleveModel.findOne.mockReturnValue(makeSelectLeanExecQuery(null));
      await expect(service.createFrais(ECOLE_ID, dto)).rejects.toThrow(
        NotFoundException,
      );
      expect(fraisModel.create).not.toHaveBeenCalled();
    });

    it("crée le frais quand l'élève appartient bien à l'école", async () => {
      eleveModel.findOne.mockReturnValue(
        makeSelectLeanExecQuery({ _id: ELEVE_ID }),
      );
      fraisModel.create.mockResolvedValue({ _id: FRAIS_ID, ...dto });
      await service.createFrais(ECOLE_ID, dto);
      expect(fraisModel.create).toHaveBeenCalled();
    });
  });

  describe('listElevesPourFrais', () => {
    it('renvoie les élèves actifs avec leur classe, filtrés par école', async () => {
      const sectionId = new Types.ObjectId();
      eleveModel.find.mockReturnValue(
        makeSelectSortLeanExecQuery([
          {
            _id: new Types.ObjectId(ELEVE_ID),
            prenom: 'Awa',
            nom: 'Kone',
            sectionId,
            actif: true,
          },
        ]),
      );
      sectionModel.find.mockReturnValue(
        makeSelectLeanExecQuery([
          { _id: sectionId, nom: 'CP1 A', niveau: 'CP1' },
        ]),
      );

      const result = await service.listElevesPourFrais(ECOLE_ID);

      expect(eleveModel.find).toHaveBeenCalledWith({
        ecoleId: expect.any(Types.ObjectId),
        actif: true,
      });
      expect(sectionModel.find).toHaveBeenCalledWith({
        _id: { $in: [expect.any(Types.ObjectId)] },
        ecoleId: expect.any(Types.ObjectId),
      });
      expect(result).toEqual([
        {
          _id: ELEVE_ID,
          prenom: 'Awa',
          nom: 'Kone',
          sectionId: sectionId.toString(),
          actif: true,
          classe: 'CP1 A (CP1)',
        },
      ]);
    });
  });

  describe('listFraisEleve', () => {
    it('refuse l’accès si le parent n’est pas autorisé', async () => {
      eleveModel.findOne.mockReturnValue(makeSelectLeanExecQuery(null));
      await expect(
        service.listFraisEleve(ECOLE_ID, ELEVE_ID, PARENT_ID),
      ).rejects.toThrow(ForbiddenException);
      expect(eleveModel.findOne).toHaveBeenCalledWith({
        _id: expect.any(Types.ObjectId),
        ecoleId: expect.any(Types.ObjectId),
        parentIds: new Types.ObjectId(PARENT_ID),
        parentIdsRevoques: { $ne: new Types.ObjectId(PARENT_ID) },
      });
    });
  });

  describe('listFraisEcole', () => {
    it('renvoie le nom de l’élève pour chaque frais', async () => {
      fraisModel.find.mockReturnValue(
        makeSortLeanQuery([
          {
            _id: 'frais-1',
            eleveId: { toString: () => ELEVE_ID },
            libelle: 'Frais cantine',
            montantDu: 1000,
            montantPaye: 0,
            statut: 'IMPAYE',
          },
        ]),
      );
      eleveModel.find.mockReturnValue(
        makeSelectLeanQuery([{ _id: ELEVE_ID, prenom: 'A', nom: 'B' }]),
      );

      const result = await service.listFraisEcole(ECOLE_ID, '2025-2026');

      expect(result).toHaveLength(1);
      expect(result[0].eleveNom).toBe('A B');
    });
  });

  describe('deleteFrais', () => {
    it('supprime le frais et ses paiements associés dans une transaction', async () => {
      fraisModel.findOneAndDelete.mockReturnValue(
        makeSessionQuery({ _id: 'frais-1' }),
      );
      paiementModel.deleteMany.mockReturnValue(
        makeSessionQuery({ deletedCount: 1 }),
      );

      const result = await service.deleteFrais(ECOLE_ID, FRAIS_ID);

      expect(result).toEqual({ deleted: true });
      expect(paiementModel.deleteMany).toHaveBeenCalledWith({
        ecoleId: expect.anything(),
        fraisId: expect.anything(),
      });
      expect(session.withTransaction).toHaveBeenCalled();
      expect(session.endSession).toHaveBeenCalled();
    });

    it('lève NotFoundException lorsque le frais est introuvable', async () => {
      fraisModel.findOneAndDelete.mockReturnValue(makeSessionQuery(null));
      await expect(
        service.deleteFrais(ECOLE_ID, new Types.ObjectId().toHexString()),
      ).rejects.toThrow(NotFoundException);
      expect(session.endSession).toHaveBeenCalled();
    });
  });

  describe('listPaiementsEleve', () => {
    it('borne la résolution des libellés de frais à l’école courante', async () => {
      const fraisId = new Types.ObjectId();
      paiementModel.find.mockReturnValue(
        makeSortLeanQuery([
          {
            _id: PAIEMENT_ID,
            ecoleId: ECOLE_ID,
            fraisId,
            eleveId: ELEVE_ID,
            montant: 1000,
          },
        ]),
      );
      fraisModel.find.mockReturnValue(
        makeSelectLeanQuery([{ _id: fraisId, libelle: 'Scolarité' }]),
      );

      const result = await service.listPaiementsEleve(ECOLE_ID, ELEVE_ID);

      expect(result[0].libelle).toBe('Scolarité');
      expect(fraisModel.find).toHaveBeenCalledWith({
        _id: { $in: [fraisId] },
        ecoleId: expect.any(Types.ObjectId),
      });
    });
  });

  describe('enregistrerPaiement', () => {
    const fraisMock = {
      _id: 'frais-1',
      ecoleId: 'ecole-1',
      eleveId: 'eleve-1',
      montantDu: 1000,
      montantPaye: 0,
    };

    it('lève BadRequestException pour un montant invalide sans ouvrir de transaction', async () => {
      await expect(
        service.enregistrerPaiement(ECOLE_ID, 'user-1', {
          fraisId: FRAIS_ID,
          montant: 0,
          modePaiement: 'ESPECES',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(connection.startSession).not.toHaveBeenCalled();
    });

    it('lève BadRequestException lorsque la mise à jour atomique ne trouve pas de restant suffisant', async () => {
      fraisModel.findOne.mockReturnValue(makeSessionQuery(fraisMock));
      // La garde $expr n'a matché aucun document : dépassement détecté au
      // moment précis de l'écriture (concurrence ou incohérence).
      fraisModel.findOneAndUpdate.mockReturnValue(makeExecQuery(null));
      // Le restant annoncé dans l'erreur doit refléter une relecture fraîche,
      // pas l'état lu avant la tentative d'écriture.
      fraisModel.findById.mockReturnValue(
        makeSessionLeanQuery({ montantDu: 1000, montantPaye: 700 }),
      );

      await expect(
        service.enregistrerPaiement(ECOLE_ID, 'user-1', {
          fraisId: FRAIS_ID,
          montant: 1500,
          modePaiement: 'ESPECES',
        }),
      ).rejects.toThrow('Montant dépasse le restant dû (300 FCFA)');
      expect(session.endSession).toHaveBeenCalled();
    });

    it('refuse un paiement guichet si un paiement mobile est déjà en cours', async () => {
      fraisModel.findOne.mockReturnValue(
        makeSessionQuery({
          ...fraisMock,
          verrouPaiementId: new Types.ObjectId(),
        }),
      );

      await expect(
        service.enregistrerPaiement(ECOLE_ID, 'user-1', {
          fraisId: FRAIS_ID,
          montant: 250,
          modePaiement: 'ESPECES',
        }),
      ).rejects.toThrow(ConflictException);
      expect(fraisModel.findOneAndUpdate).not.toHaveBeenCalled();
      expect(paiementModel.create).not.toHaveBeenCalled();
      expect(session.endSession).toHaveBeenCalled();
    });

    it('enregistre un paiement partiel de façon atomique et transactionnelle', async () => {
      fraisModel.findOne.mockReturnValue(makeSessionQuery(fraisMock));
      fraisModel.findOneAndUpdate.mockReturnValue(
        makeExecQuery({ ...fraisMock, montantPaye: 250, statut: 'PARTIEL' }),
      );
      counterModel.findOneAndUpdate.mockReturnValue(makeExecQuery({ seq: 1 }));
      paiementModel.create.mockResolvedValue([
        {
          montant: 250,
          modePaiement: 'ESPECES',
          numeroRecu: `REC-${new Date().getFullYear()}-00001`,
        },
      ]);

      const result = await service.enregistrerPaiement(ECOLE_ID, 'user-1', {
        fraisId: FRAIS_ID,
        montant: 250,
        modePaiement: 'ESPECES',
        reference: 'REF123',
      });

      expect(result).toMatchObject({ montant: 250, modePaiement: 'ESPECES' });
      expect(fraisModel.findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          _id: fraisMock._id,
          ecoleId: expect.any(Types.ObjectId),
          verrouPaiementId: null,
        }),
        expect.any(Array),
        expect.objectContaining({ session }),
      );
      expect(paiementModel.create).toHaveBeenCalledWith(
        [expect.objectContaining({ numeroRecu: `REC-${new Date().getFullYear()}-00001` })],
        { session },
      );
      expect(session.withTransaction).toHaveBeenCalled();
      expect(session.endSession).toHaveBeenCalled();
    });
  });

  describe('verifyFraisIntegrity', () => {
    it('ne signale aucune anomalie quand le cache correspond aux paiements réels', async () => {
      fraisModel.find.mockReturnValue(
        makeLeanQuery([
          {
            _id: 'frais-1',
            eleveId: { toString: () => ELEVE_ID },
            libelle: 'Cantine',
            montantDu: 1000,
            montantPaye: 400,
            statut: 'PARTIEL',
          },
        ]),
      );
      paiementModel.aggregate.mockResolvedValue([
        { _id: { toString: () => 'frais-1' }, total: 400 },
      ]);

      const anomalies = await service.verifyFraisIntegrity(ECOLE_ID);
      expect(anomalies).toEqual([]);
    });

    it('détecte un écart entre montantPaye en cache et la somme réelle des paiements', async () => {
      fraisModel.find.mockReturnValue(
        makeLeanQuery([
          {
            _id: 'frais-1',
            eleveId: { toString: () => ELEVE_ID },
            libelle: 'Cantine',
            montantDu: 1000,
            montantPaye: 400,
            statut: 'PARTIEL',
          },
        ]),
      );
      // Somme réelle des paiements (650) désynchronisée du cache (400) —
      // ex. correction manuelle en base hors du chemin applicatif.
      paiementModel.aggregate.mockResolvedValue([
        { _id: { toString: () => 'frais-1' }, total: 650 },
      ]);

      const anomalies = await service.verifyFraisIntegrity(ECOLE_ID);
      expect(anomalies).toHaveLength(1);
      expect(anomalies[0]).toMatchObject({
        fraisId: 'frais-1',
        montantPayeEnregistre: 400,
        montantPayeReel: 650,
        ecart: -250,
        statutEnregistre: 'PARTIEL',
        statutAttendu: 'PARTIEL',
      });
    });
  });

  describe('getIntegriteRecouvrement', () => {
    it('ignore un cache périmé (au-delà du TTL) et recalcule', async () => {
      const perime = new Date(Date.now() - 31 * 60 * 1000); // 31 min > TTL 30 min
      integriteCacheModel.findOne.mockReturnValue(
        makeLeanExecQuery({
          fiable: true,
          anomaliesDetectees: 0,
          verifieLe: perime,
        }),
      );
      integriteCacheModel.findOneAndUpdate.mockReturnValue(makeExecQuery({}));
      fraisModel.find.mockReturnValue(makeLeanQuery([]));
      paiementModel.aggregate.mockResolvedValue([]);

      await service.getIntegriteRecouvrement(ECOLE_ID, '2025-2026');

      expect(fraisModel.find).toHaveBeenCalled();
      expect(integriteCacheModel.findOneAndUpdate).toHaveBeenCalled();
    });
  });

  describe('getDashboard', () => {
    it('calcule les indicateurs de recouvrement et le signal d’intégrité', async () => {
      fraisModel.aggregate.mockResolvedValue([
        {
          encaissements: [],
          stats: [
            {
              _id: 'IMPAYE',
              count: 1,
              totalDu: 1000,
              totalPaye: 0,
              sansDate: 1,
            },
            {
              _id: 'PARTIEL',
              count: 1,
              totalDu: 400,
              totalPaye: 200,
              duEchu: 400,
              payeEchu: 200,
            },
            {
              _id: 'SOLDE',
              count: 1,
              totalDu: 600,
              totalPaye: 600,
              avances: 600,
            },
          ],
        },
      ]);
      // Pas de cache d'intégrité encore calculé pour cette année : le
      // chemin rapide de getIntegriteRecouvrement retombe sur un calcul
      // complet (verifyFraisIntegrity), qui ne trouve ici aucune anomalie.
      integriteCacheModel.findOne.mockReturnValue(makeLeanExecQuery(null));
      integriteCacheModel.findOneAndUpdate.mockReturnValue(makeExecQuery({}));
      fraisModel.find.mockReturnValue(makeLeanQuery([]));
      paiementModel.aggregate.mockResolvedValue([]);

      const result = await service.getDashboard(ECOLE_ID, '2025-2026');

      expect(result.totalDu).toBe(2000);
      expect(result.totalEncaisse).toBe(800);
      expect(result.tauxRecouvrement).toBe(40);
      expect(result.exigible).toEqual({
        au: expect.any(Date),
        du: 400,
        paye: 200,
        reste: 200,
        avances: 600,
        sansDate: 1,
        taux: 50,
      });
      expect(result.IMPAYE.count).toBe(1);
      expect(result.integrite.fiable).toBe(true);
      expect(result.integrite.anomaliesDetectees).toBe(0);
    });

    it('sert le signal d’intégrité depuis le cache quand il est encore frais (évite le scan complet)', async () => {
      fraisModel.aggregate.mockResolvedValue([
        { stats: [], encaissements: [] },
      ]);
      integriteCacheModel.findOne.mockReturnValue(
        makeLeanExecQuery({
          fiable: false,
          anomaliesDetectees: 2,
          verifieLe: new Date(),
        }),
      );

      const result = await service.getDashboard(ECOLE_ID, '2025-2026');

      expect(result.exigible.taux).toBeNull();
      expect(result.tauxRecouvrement).toBeNull();
      expect(result.integrite).toEqual({
        fiable: false,
        anomaliesDetectees: 2,
        verifieLe: expect.any(Date),
      });
      // Le cache est frais : aucun recalcul complet ne doit être déclenché.
      expect(fraisModel.find).not.toHaveBeenCalled();
      expect(paiementModel.aggregate).not.toHaveBeenCalled();
    });
  });

  describe('getImpayesParFamille', () => {
    it('regroupe les impayés par élève et ajoute le nom', async () => {
      const autreEleveId = new Types.ObjectId().toHexString();
      fraisModel.find.mockReturnValue(
        makeSortLeanQuery([
          {
            eleveId: { toString: () => ELEVE_ID },
            montantDu: 1000,
            montantPaye: 500,
          },
          {
            eleveId: { toString: () => autreEleveId },
            montantDu: 800,
            montantPaye: 0,
          },
        ]),
      );
      eleveModel.find.mockReturnValue(
        makeSelectLeanQuery([
          { _id: ELEVE_ID, prenom: 'A', nom: 'B' },
          { _id: autreEleveId, prenom: 'C', nom: 'D' },
        ]),
      );

      const result = await service.getImpayesParFamille(ECOLE_ID, '2025-2026');

      expect(result).toEqual([
        { eleveId: autreEleveId, restant: 800, eleveNom: 'C D' },
        { eleveId: ELEVE_ID, restant: 500, eleveNom: 'A B' },
      ]);
    });
  });

  describe('generateRecu', () => {
    it('retourne un Buffer PDF pour un paiement existant', async () => {
      paiementModel.findOne.mockReturnValue(
        makeLeanQuery({
          _id: PAIEMENT_ID,
          ecoleId: 'ecole-1',
          fraisId: 'frais-1',
          eleveId: 'eleve-1',
          montant: 1000,
          modePaiement: 'ESPECES',
          numeroRecu: 'REC-2026-00001',
          date: new Date().toISOString(),
          reference: 'REF123',
        }),
      );
      fraisModel.findOne.mockReturnValue(
        makeLeanQuery({
          libelle: 'Frais de scolarité',
          montantDu: 1000,
          montantPaye: 1000,
        }),
      );
      eleveModel.findOne.mockReturnValue(
        makeSelectLeanQuery({ prenom: 'A', nom: 'B' }),
      );
      schoolModel.findOne.mockReturnValue(
        makeSelectLeanQuery({
          nom: 'École Test',
          adresse: 'Rue 1',
          telephone: '000',
        }),
      );

      const result = await service.generateRecu(ECOLE_ID, PAIEMENT_ID);
      expect(Buffer.isBuffer(result)).toBe(true);
      expect(result.length).toBeGreaterThan(0);
      expect(fraisModel.findOne).toHaveBeenCalledWith({
        _id: 'frais-1',
        ecoleId: expect.any(Types.ObjectId),
      });
      expect(eleveModel.findOne).toHaveBeenCalledWith({
        _id: 'eleve-1',
        ecoleId: expect.any(Types.ObjectId),
      });
    });

    it('lève NotFoundException si le paiement est introuvable', async () => {
      paiementModel.findOne.mockReturnValue(makeLeanQuery(null));
      await expect(
        service.generateRecu(ECOLE_ID, new Types.ObjectId().toHexString()),
      ).rejects.toThrow(NotFoundException);
    });

    it('refuse le reçu parent avec un filtre élève borné à l’école', async () => {
      paiementModel.findOne.mockReturnValue(
        makeLeanQuery({
          _id: PAIEMENT_ID,
          ecoleId: ECOLE_ID,
          fraisId: FRAIS_ID,
          eleveId: new Types.ObjectId(ELEVE_ID),
          montant: 1000,
          modePaiement: 'ESPECES',
          numeroRecu: 'REC-2026-00002',
          date: new Date().toISOString(),
          reference: null,
        }),
      );
      eleveModel.findOne.mockReturnValue(makeSelectLeanExecQuery(null));

      await expect(
        service.generateRecu(ECOLE_ID, PAIEMENT_ID, PARENT_ID),
      ).rejects.toThrow(ForbiddenException);
      expect(eleveModel.findOne).toHaveBeenCalledWith({
        _id: expect.any(Types.ObjectId),
        ecoleId: expect.any(Types.ObjectId),
        parentIds: new Types.ObjectId(PARENT_ID),
        parentIdsRevoques: { $ne: new Types.ObjectId(PARENT_ID) },
      });
    });
  });
});
