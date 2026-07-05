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

  it('synchronise sans dupliquer les compétences déjà présentes', async () => {
    const existing = {
      niveau: 'TPS',
      libelle: "Accepte de se séparer de sa famille pour venir à l'école",
    };
    const find = jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([existing]),
    });
    const insertMany = jest.fn().mockImplementation(async (rows) => rows);
    const model = makeModel({ find, insertMany });
    const service = new ReferentielService(
      model,
      makeSchoolModel(),
      makeAcquis(),
      makeUpload(),
    );

    const result = await service.seed(ECOLE_ID);
    const inserted = insertMany.mock.calls[0][0] as Array<{
      niveau: string;
      libelle: string;
    }>;

    expect(result.inserted).toBeGreaterThan(0);
    expect(inserted).not.toContainEqual(expect.objectContaining(existing));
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

  it('insère des compétences primaires différentes pour CP1 et CM2', async () => {
    const insertMany = jest.fn().mockImplementation(async (rows) => rows);
    const model = makeModel({
      deleteMany: jest.fn().mockResolvedValue(undefined),
      insertMany,
    });
    const schoolModel = makeSchoolModel({
      findById: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({ typeEtablissement: 'primaire' }),
      }),
    });
    const service = new ReferentielService(
      model,
      schoolModel,
      makeAcquis(),
      makeUpload(),
    );

    const result = await service.resetAndSeedMenaCI(ECOLE_ID);
    const rows = insertMany.mock.calls[0][0] as Array<{
      niveau: string;
      domaine: string;
      libelle: string;
    }>;

    expect(result.cycles).toEqual(['primaire']);
    expect(
      rows.some(
        (row) => row.niveau === 'CP1' && row.libelle.includes('0 à 20'),
      ),
    ).toBe(true);
    expect(
      rows.some(
        (row) => row.niveau === 'CM2' && row.libelle.includes('décimaux'),
      ),
    ).toBe(true);
    expect(rows.filter((row) => row.niveau === 'CP1')).not.toEqual(
      rows.filter((row) => row.niveau === 'CM2'),
    );
  });

  it('utilise les domaines officiels du MENA pour la maternelle', async () => {
    const insertMany = jest.fn().mockImplementation(async (rows) => rows);
    const model = makeModel({
      deleteMany: jest.fn().mockResolvedValue(undefined),
      insertMany,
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

    await service.resetAndSeedMenaCI(ECOLE_ID);
    const rows = insertMany.mock.calls[0][0] as Array<{
      niveau: string;
      domaine: string;
      libelle: string;
    }>;

    expect(
      rows.some(
        (row) => row.niveau === 'TPS' && row.domaine === 'Communication et langage',
      ),
    ).toBe(true);
    expect(
      rows.some(
        (row) => row.niveau === 'GS' && row.domaine === 'Éveil mathématique et logique',
      ),
    ).toBe(true);
  });

  it('utilise les intitulés officiels des matières pour le primaire', async () => {
    const insertMany = jest.fn().mockImplementation(async (rows) => rows);
    const model = makeModel({
      deleteMany: jest.fn().mockResolvedValue(undefined),
      insertMany,
    });
    const schoolModel = makeSchoolModel({
      findById: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({ typeEtablissement: 'primaire' }),
      }),
    });
    const service = new ReferentielService(
      model,
      schoolModel,
      makeAcquis(),
      makeUpload(),
    );

    await service.resetAndSeedMenaCI(ECOLE_ID);
    const rows = insertMany.mock.calls[0][0] as Array<{
      niveau: string;
      domaine: string;
      libelle: string;
    }>;

    expect(
      rows.some(
        (row) =>
          row.niveau === 'CP1' &&
          row.domaine === "Éducation aux droits de l'homme et à la citoyenneté",
      ),
    ).toBe(true);
    expect(
      rows.some(
        (row) =>
          row.niveau === 'CP1' && row.domaine === 'Éducation physique et sportive',
      ),
    ).toBe(true);
  });
});
