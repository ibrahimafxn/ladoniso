import { Test, TestingModule } from '@nestjs/testing';
import {
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { FraisService } from './frais.service';
import { Frais } from './frais.schema';
import { Paiement } from './paiement.schema';
import { Eleve } from '../eleves/eleve.schema';
import { School } from '../schools/school.schema';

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

const makeLeanQuery = (result: unknown) => ({
  lean: jest.fn().mockResolvedValue(result),
});

type MockModel = Partial<Record<keyof Model<unknown>, jest.Mock>> & {
  findOne?: jest.Mock;
  find?: jest.Mock;
  findById?: jest.Mock;
  findByIdAndUpdate?: jest.Mock;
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
  let eleveModel: ReturnType<typeof makeModel>;
  let schoolModel: ReturnType<typeof makeModel>;

  beforeEach(async () => {
    fraisModel = makeModel();
    paiementModel = makeModel();
    eleveModel = makeModel();
    schoolModel = makeModel();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FraisService,
        { provide: getModelToken(Frais.name), useValue: fraisModel },
        { provide: getModelToken(Paiement.name), useValue: paiementModel },
        { provide: getModelToken(Eleve.name), useValue: eleveModel },
        { provide: getModelToken(School.name), useValue: schoolModel },
      ],
    }).compile();

    service = module.get<FraisService>(FraisService);
  });

  describe('listFraisEleve', () => {
    it('refuse l’accès si le parent n’est pas autorisé', async () => {
      eleveModel.findOne.mockReturnValue(makeSelectLeanExecQuery(null));
      await expect(
        service.listFraisEleve(ECOLE_ID, ELEVE_ID, PARENT_ID),
      ).rejects.toThrow(ForbiddenException);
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
    it('supprime le frais et ses paiements associés', async () => {
      fraisModel.findOneAndDelete.mockResolvedValue({ _id: 'frais-1' });
      paiementModel.deleteMany.mockResolvedValue({ deletedCount: 1 });

      const result = await service.deleteFrais(ECOLE_ID, FRAIS_ID);

      expect(result).toEqual({ deleted: true });
      expect(paiementModel.deleteMany).toHaveBeenCalledWith({
        fraisId: expect.anything(),
      });
    });

    it('lève NotFoundException lorsque le frais est introuvable', async () => {
      fraisModel.findOneAndDelete.mockResolvedValue(null);
      await expect(
        service.deleteFrais(ECOLE_ID, new Types.ObjectId().toHexString()),
      ).rejects.toThrow(NotFoundException);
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

    it('lève BadRequestException pour un montant invalide', async () => {
      fraisModel.findOne.mockResolvedValue(fraisMock);
      await expect(
        service.enregistrerPaiement(ECOLE_ID, 'user-1', {
          fraisId: FRAIS_ID,
          montant: 0,
          modePaiement: 'ESPECES',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('lève BadRequestException lorsque le montant dépasse le restant dû', async () => {
      fraisModel.findOne.mockResolvedValue(fraisMock);
      await expect(
        service.enregistrerPaiement(ECOLE_ID, 'user-1', {
          fraisId: FRAIS_ID,
          montant: 1500,
          modePaiement: 'ESPECES',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('enregistre un paiement partiel et met à jour le statut', async () => {
      fraisModel.findOne.mockResolvedValue(fraisMock);
      paiementModel.countDocuments.mockResolvedValue(0);
      paiementModel.create.mockResolvedValue({
        montant: 250,
        modePaiement: 'ESPECES',
        numeroRecu: 'REC-2026-00001',
      });
      fraisModel.findByIdAndUpdate.mockResolvedValue({});

      const result = await service.enregistrerPaiement(ECOLE_ID, 'user-1', {
        fraisId: FRAIS_ID,
        montant: 250,
        modePaiement: 'ESPECES',
        reference: 'REF123',
      });

      expect(result).toMatchObject({ montant: 250, modePaiement: 'ESPECES' });
      expect(fraisModel.findByIdAndUpdate).toHaveBeenCalledWith('frais-1', {
        $set: { montantPaye: 250, statut: 'PARTIEL' },
      });
    });
  });

  describe('getDashboard', () => {
    it('calcule les indicateurs de recouvrement correctement', async () => {
      fraisModel.aggregate.mockResolvedValue([
        { _id: 'IMPAYE', count: 1, totalDu: 1000, totalPaye: 0 },
        { _id: 'PARTIEL', count: 1, totalDu: 400, totalPaye: 200 },
        { _id: 'SOLDE', count: 1, totalDu: 600, totalPaye: 600 },
      ]);

      const result = await service.getDashboard(ECOLE_ID, '2025-2026');

      expect(result.totalDu).toBe(2000);
      expect(result.totalEncaisse).toBe(800);
      expect(result.tauxRecouvrement).toBe(40);
      expect(result.IMPAYE.count).toBe(1);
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
      fraisModel.findById.mockReturnValue(
        makeLeanQuery({
          libelle: 'Frais de scolarité',
          montantDu: 1000,
          montantPaye: 1000,
        }),
      );
      eleveModel.findById.mockReturnValue(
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
    });

    it('lève NotFoundException si le paiement est introuvable', async () => {
      paiementModel.findOne.mockReturnValue(makeLeanQuery(null));
      await expect(
        service.generateRecu(ECOLE_ID, new Types.ObjectId().toHexString()),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
