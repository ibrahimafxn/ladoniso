import { NotFoundException, ConflictException } from '@nestjs/common';
import { Types } from 'mongoose';
import { ReferentielService } from './referentiel.service';

const ECOLE_ID = new Types.ObjectId().toHexString();

function makeModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    create: jest.fn().mockResolvedValue({ _id: '1' }),
    findByIdAndUpdate: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    findById: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    findByIdAndDelete: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(undefined) }),
    countDocuments: jest.fn().mockResolvedValue(0),
    deleteMany: jest.fn().mockResolvedValue(undefined),
    insertMany: jest.fn().mockResolvedValue([]),
    ...overrides,
  } as any;
}

function makeSchoolModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    findById: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({ typeEtablissement: 'maternelle' }),
    }),
    ...overrides,
  } as any;
}

function makeAcquis(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    countByCompetenceLibelle: jest.fn().mockResolvedValue(0),
    ...overrides,
  } as any;
}

function makeUpload(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    ...overrides,
  } as any;
}

describe('ReferentielService', () => {
  it('cherche un référentiel par école', async () => {
    const model = makeModel();
    const service = new ReferentielService(
      model,
      makeSchoolModel(),
      makeAcquis(),
      makeUpload(),
    );
    await service.findByEcole(ECOLE_ID, 'TPS');
    expect(model.find).toHaveBeenCalledWith({
      ecoleId: expect.any(Object),
      niveau: 'TPS',
    });
  });

  it('crée une compétence', async () => {
    const model = makeModel();
    const service = new ReferentielService(
      model,
      makeSchoolModel(),
      makeAcquis(),
      makeUpload(),
    );
    const dto = {
      ecoleId: ECOLE_ID,
      niveau: 'TPS',
      domaine: 'D',
      libelle: 'L',
      ordre: 2,
    } as any;
    const result = await service.create(dto);
    expect(result).toEqual({ _id: '1' });
    expect(model.create).toHaveBeenCalled();
  });

  it('met à jour une compétence existante', async () => {
    const model = makeModel({
      findByIdAndUpdate: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({ _id: '1' }),
      }),
    });
    const service = new ReferentielService(
      model,
      makeSchoolModel(),
      makeAcquis(),
      makeUpload(),
    );
    const result = await service.update('1', { niveau: 'PS' } as any);
    expect(result).toEqual({ _id: '1' });
  });

  it('rejette la mise à jour d’une compétence absente', async () => {
    const service = new ReferentielService(
      makeModel(),
      makeSchoolModel(),
      makeAcquis(),
      makeUpload(),
    );
    await expect(
      service.update('missing', { niveau: 'PS' } as any),
    ).rejects.toThrow(NotFoundException);
  });

  it('rejette la suppression si la compétence est utilisée', async () => {
    const model = makeModel({
      findById: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({
          _id: '1',
          ecoleId: new Types.ObjectId(ECOLE_ID),
          libelle: 'L',
        }),
      }),
    });
    const acquis = makeAcquis({
      countByCompetenceLibelle: jest.fn().mockResolvedValue(2),
    });
    const service = new ReferentielService(
      model,
      makeSchoolModel(),
      acquis,
      makeUpload(),
    );
    await expect(service.remove('1')).rejects.toThrow(ConflictException);
  });

  it('supprime une compétence libre', async () => {
    const model = makeModel({
      findById: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({
          _id: '1',
          ecoleId: new Types.ObjectId(ECOLE_ID),
          libelle: 'L',
        }),
      }),
      findByIdAndDelete: jest
        .fn()
        .mockReturnValue({ exec: jest.fn().mockResolvedValue(undefined) }),
    });
    const service = new ReferentielService(
      model,
      makeSchoolModel(),
      makeAcquis(),
      makeUpload(),
    );
    const result = await service.remove('1');
    expect(result).toEqual({ deleted: true });
  });

  it('skip le seed si des compétences existent déjà', async () => {
    const model = makeModel({ countDocuments: jest.fn().mockResolvedValue(5) });
    const service = new ReferentielService(
      model,
      makeSchoolModel(),
      makeAcquis(),
      makeUpload(),
    );
    await expect(service.seed(ECOLE_ID)).resolves.toEqual({
      skipped: true,
      count: 5,
    });
  });

  it('réinitialise et insère le référentiel MENA CI', async () => {
    const model = makeModel({
      deleteMany: jest.fn().mockResolvedValue(undefined),
      insertMany: jest.fn().mockResolvedValue([{ _id: '1' }]),
    });
    const schoolModel = makeSchoolModel({
      findById: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({ typeEtablissement: 'maternelle' }),
      }),
    });
    const service = new ReferentielService(
      model,
      schoolModel,
      makeAcquis(),
      makeUpload(),
    );
    const result = await service.resetAndSeedMenaCI(ECOLE_ID);
    expect(model.deleteMany).toHaveBeenCalled();
    expect(model.insertMany).toHaveBeenCalled();
    expect(result).toEqual({
      cycles: ['maternelle'],
      inserted: 1,
      source: 'MENA-CI',
    });
  });
});
