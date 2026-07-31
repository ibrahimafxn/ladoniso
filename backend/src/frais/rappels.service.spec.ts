import { RappelsService } from './rappels.service';
import { Types } from 'mongoose';

const ECOLE_ID = new Types.ObjectId().toHexString();
const ELEVE_ID = new Types.ObjectId().toHexString();
const PARENT_ID = new Types.ObjectId().toHexString();

function makeModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    find: jest.fn().mockReturnValue({ lean: jest.fn().mockReturnThis() }),
    findById: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    ...overrides,
  } as any;
}

function makeEleveModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    findById: jest.fn().mockReturnValue({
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

  it('envoie un SMS par parent pour chaque élève impayé', async () => {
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
      parentIds: [new Types.ObjectId(PARENT_ID)],
    };
    const model = makeModel({
      find: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue(frais),
      }),
      findById: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue(eleve),
      }),
    });
    const sms = makeSms();
    const service = new RappelsService(
      model,
      makeEleveModel({
        findById: jest.fn().mockReturnValue({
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
      findById: jest.fn().mockReturnValue({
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
        findById: jest.fn().mockReturnValue({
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
        findById: jest.fn().mockReturnValue({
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
});
