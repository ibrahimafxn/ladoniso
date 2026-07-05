import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { EwsService } from './ews.service';

function query<T>(value: T) {
  const chain = {
    select: jest.fn(() => chain),
    lean: jest.fn().mockResolvedValue(value),
  };
  return chain;
}

describe('EwsService — intégrité des agrégations', () => {
  const ecoleId = new Types.ObjectId();
  const sectionId = new Types.ObjectId();
  const eleveCompletId = new Types.ObjectId();
  const eleveIncompletId = new Types.ObjectId();
  const eleveSignaleId = new Types.ObjectId();

  function setup() {
    const sectionModel = {
      find: jest
        .fn()
        .mockReturnValue(query([{ _id: sectionId, niveau: 'CM1' }])),
    };
    const eleveModel = {
      find: jest.fn().mockReturnValue(
        query([
          {
            _id: eleveCompletId,
            prenom: 'Awa',
            nom: 'Kone',
            sectionId,
            vulnerabilite: { risqueDecrochage: 'aucun' },
          },
          {
            _id: eleveIncompletId,
            prenom: 'Mariam',
            nom: 'Traore',
            sectionId,
            vulnerabilite: { risqueDecrochage: 'aucun' },
          },
          {
            _id: eleveSignaleId,
            prenom: 'Yao',
            nom: 'Nguessan',
            sectionId,
            vulnerabilite: { risqueDecrochage: 'surveille' },
          },
        ]),
      ),
    };
    const presenceModel = {
      aggregate: jest.fn().mockResolvedValue([
        {
          _id: eleveCompletId,
          total: 40,
          absent: 2,
          totalRecent: 10,
          absentRecent: 1,
          cantine: 10,
          cantineRecent: 2,
        },
      ]),
    };
    const evaluationModel = {
      aggregate: jest.fn().mockResolvedValue([
        {
          _id: eleveCompletId,
          sumPonderee: 120,
          sommeCoefficients: 10,
          nb: 5,
          sumPondereeReference: 96,
          sommeCoefficientsReference: 8,
          sumPondereeRecent: 24,
          sommeCoefficientsRecent: 2,
          nbRecent: 2,
        },
      ]),
    };
    const fraisModel = { aggregate: jest.fn().mockResolvedValue([]) };
    const service = new EwsService(
      eleveModel as never,
      sectionModel as never,
      presenceModel as never,
      evaluationModel as never,
      fraisModel as never,
    );
    return {
      service,
      eleveModel,
      sectionModel,
      presenceModel,
      evaluationModel,
      fraisModel,
    };
  }

  it('sépare sans alerte, signalement humain et données insuffisantes', async () => {
    const { service } = setup();

    const result = await service.evaluerEcole(ecoleId.toString(), '2025-2026');

    expect(result.meta).toEqual(
      expect.objectContaining({
        format: 'DONISO-EWS-v2',
        nbEleves: 3,
        nbElevesEvalues: 2,
        nbDonneesInsuffisantes: 1,
      }),
    );
    expect(result.resume).toEqual(
      expect.objectContaining({
        eleve: 0,
        surveille: 1,
        aucun: 1,
        indetermine: 1,
        qualiteDonnees: {
          complete: 1,
          partielle: 1,
          insuffisante: 1,
        },
      }),
    );
    expect(
      result.eleves.find((e) => e.eleveId === eleveIncompletId.toString()),
    ).toEqual(
      expect.objectContaining({
        niveauRisque: 'indetermine',
        qualiteDonnees: 'insuffisante',
      }),
    );
    expect(
      result.eleves.find((e) => e.eleveId === eleveSignaleId.toString()),
    ).toEqual(
      expect.objectContaining({
        niveauRisque: 'surveille',
        qualiteDonnees: 'partielle',
      }),
    );
  });

  it('applique le périmètre annuel et les garde-fous de qualité aux requêtes', async () => {
    const { service, eleveModel, sectionModel, evaluationModel, fraisModel } =
      setup();

    await service.evaluerEcole(ecoleId.toString(), '2025-2026');

    expect(sectionModel.find).toHaveBeenCalledWith({
      ecoleId,
      anneeScol: '2025-2026',
    });
    expect(eleveModel.find).toHaveBeenCalledWith(
      expect.objectContaining({
        ecoleId,
        actif: true,
        sectionId: { $in: [sectionId] },
      }),
    );
    const notesPipeline = evaluationModel.aggregate.mock.calls[0][0];
    expect(notesPipeline[0].$match).toEqual(
      expect.objectContaining({
        anneeScol: '2025-2026',
        bareme: { $gt: 0 },
      }),
    );
    expect(notesPipeline[1].$set).toHaveProperty('_ewsCoefficient');
    const fraisPipeline = fraisModel.aggregate.mock.calls[0][0];
    expect(fraisPipeline[0].$match.dateEcheance).toEqual({
      $ne: null,
      $lte: expect.any(Date),
    });
  });

  it.each(['2025', '2025-2027', 'abcd-efgh'])(
    'rejette une année scolaire invalide : %s',
    async (anneeScol) => {
      const { service } = setup();

      await expect(
        service.evaluerEcole(ecoleId.toString(), anneeScol),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );
});
