import { RappelsService } from './rappels.service';
import { Types } from 'mongoose';

const ECOLE_ID = new Types.ObjectId().toHexString();
const ELEVE_ID = new Types.ObjectId().toHexString();
const PARENT_ID = new Types.ObjectId().toHexString();

function makeModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    find: jest.fn().mockReturnValue({ lean: jest.fn().mockReturnThis() }),
    findOne: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    ...overrides,
  } as any;
}

function makeEleveModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    findOne: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue(null),
    }),
    ...overrides,
  } as any;
}

function makeSms(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    triggerPaiementRetard: jest.fn().mockResolvedValue(true),
    ...overrides,
  } as any;
}

describe('RappelsService', () => {
  it('retourne 0 si aucun impayé', async () => {
    const model = makeModel({
      find: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue([]),
      }),
    });
    const service = new RappelsService(
      model,
      makeModel() as any,
      makeModel() as any,
      makeSms(),
    );
    await expect(
      service.envoyerRappelsEcole(ECOLE_ID, '2025-2026'),
    ).resolves.toEqual({ envoyes: 0 });
  });

  it('relance uniquement le responsable encore habilité', async () => {
    const revoked = new Types.ObjectId();
    const frais = [
      {
        ecoleId: new Types.ObjectId(ECOLE_ID),
        anneeScol: '2025-2026',
        statut: 'IMPAYE',
        montantDu: 100,
        montantPaye: 20,
        eleveId: new Types.ObjectId(ELEVE_ID),
      },
    ];
    const eleve = {
      _id: new Types.ObjectId(ELEVE_ID),
      prenom: 'Amina',
      nom: 'Diallo',
      parentIds: [new Types.ObjectId(PARENT_ID), revoked],
      parentIdsRevoques: [revoked],
    };
    const model = makeModel({
      find: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue(frais),
      }),
      findOne: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue(eleve),
      }),
    });
    const sms = makeSms();
    const service = new RappelsService(
      model,
      makeEleveModel({
        findOne: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockResolvedValue(eleve),
        }),
      }) as any,
      makeModel() as any,
      sms,
    );
    const result = await service.envoyerRappelsEcole(ECOLE_ID, '2025-2026');
    expect(model.find).toHaveBeenCalled();
    expect(sms.triggerPaiementRetard).toHaveBeenCalledTimes(1);
    expect(result.envoyes).toBe(1);
    expect(sms.triggerPaiementRetard).toHaveBeenCalledWith(
      ECOLE_ID,
      PARENT_ID,
      'Amina Diallo',
      80,
    );
  });

  it('écarte une référence élève extérieure à l’école facturée', async () => {
    const frais = makeModel({find: jest.fn().mockReturnValue({lean: jest.fn().mockResolvedValue([
      {eleveId: new Types.ObjectId(ELEVE_ID), montantDu: 100, montantPaye: 0}
    ])})});
    const eleves = makeEleveModel();
    const sms = makeSms();
    const service = new RappelsService(frais, eleves, makeModel(), sms);
    expect(await service.envoyerRappelsEcole(ECOLE_ID, '2026-2027')).toEqual({envoyes: 0});
    expect(eleves.findOne).toHaveBeenCalledWith({_id: new Types.ObjectId(ELEVE_ID), ecoleId: new Types.ObjectId(ECOLE_ID)});
    expect(sms.triggerPaiementRetard).not.toHaveBeenCalled();
  });

  it('ignore les élèves sans parent', async () => {
    const frais = [
      {
        ecoleId: new Types.ObjectId(ECOLE_ID),
        anneeScol: '2025-2026',
        statut: 'IMPAYE',
        montantDu: 100,
        montantPaye: 0,
        eleveId: new Types.ObjectId(ELEVE_ID),
      },
    ];
    const model = makeModel({
      find: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue(frais),
      }),
      findOne: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue({
          _id: new Types.ObjectId(ELEVE_ID),
          prenom: 'Amina',
          nom: 'Diallo',
          parentIds: [],
        }),
      }),
    });
    const sms = makeSms();
    const service = new RappelsService(
      model,
      makeEleveModel({
        findOne: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockResolvedValue({
            _id: new Types.ObjectId(ELEVE_ID),
            prenom: 'Amina',
            nom: 'Diallo',
            parentIds: [],
          }),
        }),
      }) as any,
      makeModel() as any,
      sms,
    );
    const result = await service.envoyerRappelsEcole(ECOLE_ID, '2025-2026');
    expect(result.envoyes).toBe(0);
    expect(sms.triggerPaiementRetard).not.toHaveBeenCalled();
  });

  it("ne compte pas un rappel comme envoyé si le SMS a été silencieusement ignoré (pas d'exception, mais false)", async () => {
    const frais = [
      {
        ecoleId: new Types.ObjectId(ECOLE_ID),
        anneeScol: '2025-2026',
        statut: 'IMPAYE',
        montantDu: 100,
        montantPaye: 0,
        eleveId: new Types.ObjectId(ELEVE_ID),
      },
    ];
    const eleve = {
      _id: new Types.ObjectId(ELEVE_ID),
      prenom: 'Amina',
      nom: 'Diallo',
      parentIds: [new Types.ObjectId(PARENT_ID)],
    };
    const model = makeModel({
      find: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue(frais),
      }),
    });
    // Ex. type de rappel désactivé pour l'école, ou parent sans téléphone :
    // `triggerPaiementRetard` résout `false` sans lever d'exception.
    const sms = makeSms({
      triggerPaiementRetard: jest.fn().mockResolvedValue(false),
    });
    const service = new RappelsService(
      model,
      makeEleveModel({
        findOne: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockResolvedValue(eleve),
        }),
      }) as any,
      makeModel() as any,
      sms,
    );
    const result = await service.envoyerRappelsEcole(ECOLE_ID, '2025-2026');
    expect(sms.triggerPaiementRetard).toHaveBeenCalledTimes(1);
    expect(result.envoyes).toBe(0);
  });

  describe('cron hebdomadaire', () => {
    function serviceAvecEcoles(ecoles: unknown[]) {
      const schoolModel = makeModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockResolvedValue(ecoles),
        }),
      });
      const service = new RappelsService(
        makeModel(),
        makeEleveModel(),
        schoolModel,
        makeSms(),
      );
      const envoi = jest.fn().mockResolvedValue({ envoyes: 0 });
      service.envoyerRappelsEcole = envoi;
      return { service, envoi };
    }

    it("relance sur l'année ouverte par l'école, pas sur celle du calendrier", async () => {
      // Une année que l'horloge ne peut pas produire : si la valeur remonte
      // jusqu'à l'envoi, c'est bien la fiche école qui l'a dictée. La relance
      // suivait le calendrier, donc l'année close dès qu'une école ouvrait la
      // rentrée suivante — elle réclamait des soldes gelés en laissant filer
      // les impayés de l'année en cours.
      const { service, envoi } = serviceAvecEcoles([
        { _id: new Types.ObjectId(ECOLE_ID), anneeScolaireActive: '2031-2032' },
      ]);

      await service.rappelsHebdo();

      expect(envoi).toHaveBeenCalledWith(ECOLE_ID, '2031-2032');
    });

    it('retombe sur le calendrier pour une école sans année déclarée', async () => {
      const { service, envoi } = serviceAvecEcoles([
        { _id: new Types.ObjectId(ECOLE_ID) },
      ]);

      await service.rappelsHebdo();

      const annee = envoi.mock.calls[0][1] as string;
      expect(annee).toMatch(/^\d{4}-\d{4}$/);
    });

    it("n'interrompt pas la tournée quand une école échoue", async () => {
      const secondeEcole = new Types.ObjectId().toHexString();
      const { service, envoi } = serviceAvecEcoles([
        { _id: new Types.ObjectId(ECOLE_ID), anneeScolaireActive: '2026-2027' },
        {
          _id: new Types.ObjectId(secondeEcole),
          anneeScolaireActive: '2026-2027',
        },
      ]);
      envoi
        .mockRejectedValueOnce(new Error('mongo indisponible'))
        .mockResolvedValueOnce({ envoyes: 3 });

      await expect(service.rappelsHebdo()).resolves.toBeUndefined();

      expect(envoi).toHaveBeenCalledTimes(2);
      expect(envoi).toHaveBeenLastCalledWith(secondeEcole, '2026-2027');
    });
  });
});
