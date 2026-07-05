import { Types } from 'mongoose';
import { PilotageNationalService } from './pilotage-national.service';

function makeModel(overrides: Record<string, jest.Mock> = {}): unknown {
  return {
    countDocuments: jest.fn().mockResolvedValue(0),
    aggregate: jest.fn().mockResolvedValue([]),
    find: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    ...overrides,
  };
}

describe('PilotageNationalService', () => {
  const ecoleId1 = new Types.ObjectId();
  const ecoleId2 = new Types.ObjectId();

  describe('getCouverture', () => {
    it('agrège total + par statut/type/région + adoption mensuelle', async () => {
      const schoolModel = makeModel({
        countDocuments: jest.fn().mockResolvedValue(42),
        aggregate: jest
          .fn()
          .mockResolvedValueOnce([
            { _id: 'active', count: 30 },
            { _id: 'trial', count: 12 },
          ])
          .mockResolvedValueOnce([
            { _id: 'lycee', count: 20 },
            { _id: 'primaire', count: 22 },
          ])
          .mockResolvedValueOnce([
            { _id: 'Abidjan 1', count: 15 },
            { _id: null, count: 2 },
          ])
          .mockResolvedValueOnce([
            { _id: '2026-04', count: 3 },
            { _id: '2026-05', count: 5 },
          ]),
      });
      const svc = new PilotageNationalService(
        schoolModel as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        { format: jest.fn().mockResolvedValue(Buffer.from('')) } as never,
      );
      const out = await svc.getCouverture();
      expect(out.totalEcoles).toBe(42);
      expect(out.parStatut).toEqual({ active: 30, trial: 12 });
      expect(out.parType[0].type).toBe('lycee');
      expect(
        out.parRegion.find((r) => r.region === 'Non renseignée'),
      ).toBeDefined();
      expect(out.adoption.length).toBe(2);
    });
  });

  describe('getDemographie', () => {
    it('calcule la parité filles correctement', async () => {
      const eleveModel = makeModel({
        aggregate: jest
          .fn()
          .mockResolvedValueOnce([
            { _id: { niveau: 'CP1' }, count: 100 },
            { _id: { niveau: '6e' }, count: 80 },
          ])
          .mockResolvedValueOnce([
            { _id: 'Fille', count: 90 },
            { _id: 'Garçon', count: 90 },
          ]),
        // totalEleves = count des élèves actifs (définition canonique).
        countDocuments: jest.fn().mockResolvedValue(180),
      });
      const userModel = makeModel({
        countDocuments: jest.fn().mockResolvedValue(12),
      });
      const svc = new PilotageNationalService(
        makeModel() as never,
        eleveModel as never,
        makeModel() as never,
        userModel as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        { format: jest.fn().mockResolvedValue(Buffer.from('')) } as never,
      );
      const out = await svc.getDemographie();
      expect(out.totalEleves).toBe(180);
      expect(out.totalGarcons).toBe(90);
      expect(out.totalFilles).toBe(90);
      expect(out.tauxFilles).toBe(50);
      expect(out.totalEnseignants).toBe(12);
      expect(out.ratioGlobal).toBe(15); // 180 / 12
      expect(out.parCycle.find((c) => c.cycle === 'primaire')?.nbEleves).toBe(
        100,
      );
      expect(out.parCycle.find((c) => c.cycle === 'college')?.nbEleves).toBe(
        80,
      );
    });

    it('ratioGlobal vaut null si aucun enseignant', async () => {
      const eleveModel = makeModel({
        aggregate: jest
          .fn()
          .mockResolvedValueOnce([])
          .mockResolvedValueOnce([{ _id: 'Fille', count: 10 }]),
      });
      const userModel = makeModel({
        countDocuments: jest.fn().mockResolvedValue(0),
      });
      const svc = new PilotageNationalService(
        makeModel() as never,
        eleveModel as never,
        makeModel() as never,
        userModel as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        { format: jest.fn().mockResolvedValue(Buffer.from('')) } as never,
      );
      const out = await svc.getDemographie();
      expect(out.ratioGlobal).toBeNull();
    });

    it('totalEleves = élèves actifs (définition canonique), parité sur base genrée', async () => {
      // count(actif) = 200, mais seuls 180 ont un genre renseigné (90/90).
      // totalEleves doit suivre le compte des actifs (cohérence avec Inclusion
      // et Carte), tandis que la parité se calcule sur les 180 genrés.
      const eleveModel = makeModel({
        aggregate: jest
          .fn()
          .mockResolvedValueOnce([])
          .mockResolvedValueOnce([
            { _id: 'Fille', count: 90 },
            { _id: 'Garçon', count: 90 },
          ]),
        countDocuments: jest.fn().mockResolvedValue(200),
      });
      const userModel = makeModel({
        countDocuments: jest.fn().mockResolvedValue(10),
      });
      const svc = new PilotageNationalService(
        makeModel() as never,
        eleveModel as never,
        makeModel() as never,
        userModel as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        { format: jest.fn().mockResolvedValue(Buffer.from('')) } as never,
      );
      const out = await svc.getDemographie();
      expect(out.totalEleves).toBe(200); // suit count(actif), pas 180
      expect(out.tauxFilles).toBe(50); // 90 / (90 + 90) — base genrée
      expect(out.ratioGlobal).toBe(20); // 200 / 10
    });

    it('calcule le ratio par cycle et dédoublonne les titulaires entre niveaux', async () => {
      const A = new Types.ObjectId();
      const B = new Types.ObjectId();
      const C = new Types.ObjectId();
      const D = new Types.ObjectId();
      const eleveModel = makeModel({
        aggregate: jest
          .fn()
          // parCycle : primaire = 120 (CP1) + 80 (CP2) = 200 élèves.
          .mockResolvedValueOnce([
            { _id: { niveau: 'CP1' }, count: 120 },
            { _id: { niveau: 'CP2' }, count: 80 },
          ])
          .mockResolvedValueOnce([{ _id: 'Fille', count: 100 }]),
        countDocuments: jest.fn().mockResolvedValue(200),
      });
      const sectionModel = makeModel({
        // Titulaires : CP1 = {A,B}, CP2 = {B,C,D} → distinct primaire = 4 (B dédoublonné).
        aggregate: jest.fn().mockResolvedValue([
          { _id: 'CP1', enseignants: [A, B] },
          { _id: 'CP2', enseignants: [B, C, D] },
        ]),
      });
      const svc = new PilotageNationalService(
        makeModel() as never,
        eleveModel as never,
        sectionModel as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        { format: jest.fn().mockResolvedValue(Buffer.from('')) } as never,
      );
      const out = await svc.getDemographie();
      const primaire = out.ratioParCycle.find((r) => r.cycle === 'primaire');
      expect(primaire?.ratio).toBe(50); // 200 élèves / 4 titulaires distincts
      // Aucun titulaire connu en maternelle → ratio null (pas 0 trompeur).
      expect(
        out.ratioParCycle.find((r) => r.cycle === 'maternelle')?.ratio,
      ).toBeNull();
    });
  });

  describe('getResultats', () => {
    it('normalise les moyennes sur /20 et joint les noms des top écoles', async () => {
      const evalModel = makeModel({
        aggregate: jest
          .fn()
          // Moyenne pondérée : sommePond / sommeCoef = 3228 / 240 = 13.45.
          .mockResolvedValueOnce([
            {
              _id: 'Mathématiques',
              sommePond: 3228,
              sommeCoef: 240,
              nbNotes: 240,
            },
          ])
          .mockResolvedValueOnce([
            { _id: 'Bien', count: 50 },
            { _id: 'Passable', count: 120 },
          ])
          .mockResolvedValueOnce([
            { _id: ecoleId1, moyenneEcole: 16.5, nbNotes: 80 },
            { _id: ecoleId2, moyenneEcole: 15.1, nbNotes: 70 },
          ]),
      });
      const schoolModel = makeModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            {
              _id: ecoleId1,
              nom: 'Lycée Pilote',
              ville: 'Abidjan',
              regionDrena: 'Abidjan 1',
            },
            {
              _id: ecoleId2,
              nom: 'École Sainte-Marie',
              ville: 'Bouaké',
              regionDrena: 'Bouaké',
            },
          ]),
        }),
      });
      const svc = new PilotageNationalService(
        schoolModel as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        evalModel as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        { format: jest.fn().mockResolvedValue(Buffer.from('')) } as never,
      );
      const out = await svc.getResultats('2025-2026');
      expect(out.anneeScol).toBe('2025-2026');
      expect(out.parMatiere[0]).toEqual({
        matiere: 'Mathématiques',
        moyenne: 13.45,
        nbNotes: 240,
      });
      expect(out.distribution.find((d) => d.mention === 'Bien')?.count).toBe(
        50,
      );
      expect(out.topEcoles[0]).toMatchObject({
        nom: 'Lycée Pilote',
        moyenne: 16.5,
      });
    });
  });

  describe('getFinancier', () => {
    it('calcule taux de recouvrement et ventile par mode', async () => {
      const fraisModel = makeModel({
        aggregate: jest.fn().mockResolvedValue([
          {
            _id: 'SOLDE',
            count: 100,
            totalDu: 5_000_000,
            totalPaye: 5_000_000,
          },
          {
            _id: 'PARTIEL',
            count: 40,
            totalDu: 2_000_000,
            totalPaye: 1_200_000,
          },
          { _id: 'IMPAYE', count: 60, totalDu: 3_000_000, totalPaye: 0 },
        ]),
      });
      const paiementModel = makeModel({
        aggregate: jest
          .fn()
          .mockResolvedValueOnce([
            { _id: 'ESPECES', count: 80, total: 3_500_000 },
            { _id: 'MOBILE_MONEY', count: 50, total: 2_500_000 },
          ])
          .mockResolvedValueOnce([
            { _id: '2026-04', total: 800_000, count: 12 },
            { _id: '2026-05', total: 1_200_000, count: 18 },
          ]),
      });
      const svc = new PilotageNationalService(
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        fraisModel as never,
        paiementModel as never,
        makeModel() as never,
        { format: jest.fn().mockResolvedValue(Buffer.from('')) } as never,
      );
      const out = await svc.getFinancier('2025-2026');
      expect(out.totalDu).toBe(10_000_000);
      expect(out.totalEncaisse).toBe(6_200_000);
      expect(out.tauxRecouvrement).toBe(62);
      expect(out.parMode[0].mode).toBe('ESPECES');
      expect(out.volumeMobileMoney[1]).toEqual({
        mois: '2026-05',
        total: 1_200_000,
        nbTransactions: 18,
      });
      expect(paiementModel.aggregate).toHaveBeenNthCalledWith(
        1,
        expect.arrayContaining([
          expect.objectContaining({
            $lookup: expect.objectContaining({
              from: 'frais',
              localField: 'fraisId',
              foreignField: '_id',
            }),
          }),
          { $unwind: '$frais' },
          { $match: { 'frais.anneeScol': '2025-2026' } },
        ]),
      );
      expect(paiementModel.aggregate).toHaveBeenNthCalledWith(
        2,
        expect.arrayContaining([
          { $match: expect.objectContaining({ modePaiement: 'MOBILE_MONEY' }) },
          { $match: { 'frais.anneeScol': '2025-2026' } },
        ]),
      );
    });

    it('tauxRecouvrement = 0 si aucun frais', async () => {
      const svc = new PilotageNationalService(
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        { format: jest.fn().mockResolvedValue(Buffer.from('')) } as never,
      );
      const out = await svc.getFinancier('2025-2026');
      expect(out.tauxRecouvrement).toBe(0);
      expect(out.totalDu).toBe(0);
    });
  });

  describe('getCarteScolaire', () => {
    it('joint les enseignants aux écoles malgré ecoleId stocké en chaîne', async () => {
      const schoolModel = makeModel({
        aggregate: jest
          .fn()
          .mockResolvedValue([
            { _id: 'Abidjan 1', nbEcoles: 2, types: ['primaire'] },
          ]),
      });
      const eleveModel = makeModel({
        aggregate: jest
          .fn()
          .mockResolvedValue([
            { _id: 'Abidjan 1', nbEleves: 120, nbFilles: 60 },
          ]),
      });
      const evalModel = makeModel({
        aggregate: jest.fn().mockResolvedValue([]),
      });
      const fraisModel = makeModel({
        aggregate: jest.fn().mockResolvedValue([]),
      });
      const userModel = makeModel({
        aggregate: jest
          .fn()
          .mockResolvedValue([{ _id: 'Abidjan 1', nbEnseignants: 6 }]),
      });
      const svc = new PilotageNationalService(
        schoolModel as never,
        eleveModel as never,
        makeModel() as never,
        userModel as never,
        evalModel as never,
        fraisModel as never,
        makeModel() as never,
        makeModel() as never,
        { format: jest.fn().mockResolvedValue(Buffer.from('')) } as never,
      );

      const out = await svc.getCarteScolaire('2025-2026');

      expect(out.totaux.nbEnseignants).toBe(6);
      expect(out.regions[0].ratioElevesEnseignant).toBe(20);
      expect(userModel.aggregate).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            $addFields: expect.objectContaining({
              ecoleObjectId: expect.objectContaining({
                $convert: expect.objectContaining({
                  input: '$ecoleId',
                  to: 'objectId',
                }),
              }),
            }),
          }),
          expect.objectContaining({
            $lookup: expect.objectContaining({
              localField: 'ecoleObjectId',
              foreignField: '_id',
            }),
          }),
        ]),
      );
      expect(eleveModel.aggregate).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            $addFields: expect.objectContaining({
              ecoleObjectId: expect.objectContaining({
                $convert: expect.objectContaining({
                  input: '$ecoleId',
                  to: 'objectId',
                }),
              }),
            }),
          }),
          expect.objectContaining({
            $lookup: expect.objectContaining({
              localField: 'ecoleObjectId',
              foreignField: '_id',
            }),
          }),
        ]),
      );
    });
  });

  describe('getCartographieEcoles', () => {
    it('compte les élèves même si ecoleId est stocké historiquement en chaîne', async () => {
      const schoolModel = makeModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            {
              _id: ecoleId1,
              nom: 'La Coccinelle Montessori',
              ville: 'Abidjan',
              regionDrena: 'Abidjan 1',
              codeIepp: 'IEPP-ABJ-01',
              typeEtablissement: 'maternelle_primaire',
              statut: 'active',
              latitude: 5.341125,
              longitude: -4.022008,
              statutGeolocalisation: 'a_verifier',
              sourceGeolocalisation: 'demo_estimee_ville',
            },
          ]),
        }),
      });
      const eleveModel = makeModel({
        aggregate: jest
          .fn()
          .mockResolvedValue([{ _id: ecoleId1.toString(), count: 183 }]),
      });
      const userModel = makeModel({
        aggregate: jest
          .fn()
          .mockResolvedValue([{ _id: ecoleId1.toString(), count: 12 }]),
      });
      const facilityModel = makeModel({
        aggregate: jest.fn().mockResolvedValue([
          {
            _id: ecoleId1,
            total: 26,
            degrade: 0,
            urgents: 0,
            capaciteClasses: 280,
          },
        ]),
      });
      const svc = new PilotageNationalService(
        schoolModel as never,
        eleveModel as never,
        makeModel() as never,
        userModel as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        facilityModel as never,
      );

      const out = await svc.getCartographieEcoles();

      expect(out.ecoles[0].indicateurs).toMatchObject({
        nbEleves: 183,
        nbEnseignants: 12,
        ratioElevesEnseignant: 15.3,
      });
      expect(eleveModel.aggregate).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            $match: {
              ecoleId: { $in: [ecoleId1, ecoleId1.toString()] },
              actif: true,
            },
          }),
          expect.objectContaining({
            $group: {
              _id: { $toString: '$ecoleId' },
              count: { $sum: 1 },
            },
          }),
        ]),
      );
    });
  });

  describe('getConformiteArtci', () => {
    it('retourne un pré-audit agrégé sans revendiquer de certification', async () => {
      const eleveModel = makeModel({
        countDocuments: jest
          .fn()
          .mockResolvedValueOnce(100)
          .mockResolvedValueOnce(62)
          .mockResolvedValueOnce(18)
          .mockResolvedValueOnce(5)
          .mockResolvedValueOnce(12),
      });
      const userModel = makeModel({
        countDocuments: jest
          .fn()
          .mockResolvedValueOnce(10)
          .mockResolvedValueOnce(7)
          .mockResolvedValueOnce(2),
      });
      const journalModel = makeModel({
        countDocuments: jest
          .fn()
          .mockResolvedValueOnce(240)
          .mockResolvedValueOnce(65)
          .mockResolvedValueOnce(8)
          .mockResolvedValueOnce(3)
          .mockResolvedValueOnce(21)
          .mockResolvedValueOnce(9),
      });
      const svc = new PilotageNationalService(
        makeModel() as never,
        eleveModel as never,
        makeModel() as never,
        userModel as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        { format: jest.fn().mockResolvedValue(Buffer.from('')) } as never,
        journalModel as never,
      );

      const out = await svc.getConformiteArtci();

      expect(out.statut.certification).toBe('Non revendiquée');
      expect(out.consentements).toMatchObject({
        totalEleves: 100,
        documentes: 85,
        nonRenseignes: 15,
        tauxDocumentation: 85,
      });
      expect(out.donneesSensibles.elevesAvecSante).toBe(12);
      expect(out.accesPrivilegies.tauxMfa).toBe(70);
      expect(out.audit.disi30j).toBe(65);
      expect(out.pointsCadrage.length).toBeGreaterThan(0);
    });
  });

  describe('getBilan', () => {
    it('enrobe la synthèse avec année scolaire et période', async () => {
      const svc = new PilotageNationalService(
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        makeModel() as never,
        { format: jest.fn().mockResolvedValue(Buffer.from('')) } as never,
      );
      const bilan = await svc.getBilan('2025-2026', 'semestre_1');
      expect(bilan.anneeScol).toBe('2025-2026');
      expect(bilan.periode).toBe('semestre_1');
      expect(bilan.couverture).toBeDefined();
      expect(bilan.demographie).toBeDefined();
      expect(bilan.resultats).toBeDefined();
      expect(bilan.financier).toBeDefined();
    });
  });
});
