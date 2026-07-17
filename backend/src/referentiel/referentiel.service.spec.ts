import { NotFoundException, ConflictException, ForbiddenException } from '@nestjs/common';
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
      select: jest.fn().mockReturnThis(),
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
    getSignedUrl: jest.fn().mockResolvedValue('https://minio.test/signed'),
    deletePhoto: jest.fn().mockResolvedValue(undefined),
    uploadFile: jest.fn().mockResolvedValue(undefined),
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

  /** Compétence appartenant bien à ECOLE_ID — cas nominal. */
  function makeModelAvecCompetence(id: string, ecoleId = ECOLE_ID) {
    return makeModel({
      findById: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({
          _id: new Types.ObjectId(id),
          ecoleId: new Types.ObjectId(ecoleId),
          libelle: 'L',
        }),
      }),
      findByIdAndUpdate: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({ _id: id }),
      }),
    });
  }

  it('met à jour une compétence existante', async () => {
    const id = new Types.ObjectId().toHexString();
    const service = new ReferentielService(
      makeModelAvecCompetence(id),
      makeSchoolModel(),
      makeAcquis(),
      makeUpload(),
    );
    const result = await service.update(id, { niveau: 'PS' } as any, ECOLE_ID);
    expect(result).toEqual({ _id: id });
  });

  it('rejette la mise à jour d’une compétence absente', async () => {
    const service = new ReferentielService(
      makeModel(),
      makeSchoolModel(),
      makeAcquis(),
      makeUpload(),
    );
    await expect(
      service.update('missing', { niveau: 'PS' } as any, ECOLE_ID),
    ).rejects.toThrow(NotFoundException);
  });

  /**
   * `PUT/DELETE /referentiel/:id` sont indexés par l'id de la compétence : le
   * TenantGuard n'y voit aucun `ecoleId`. Un enseignant pouvait donc réécrire
   * ou supprimer le référentiel de compétences d'un autre établissement.
   */
  it("REFUSE de mettre à jour une compétence d'une AUTRE école", async () => {
    const id = new Types.ObjectId().toHexString();
    const autreEcole = new Types.ObjectId().toHexString();
    const service = new ReferentielService(
      makeModelAvecCompetence(id, autreEcole),
      makeSchoolModel(),
      makeAcquis(),
      makeUpload(),
    );
    await expect(
      service.update(id, { niveau: 'PS' } as any, ECOLE_ID),
    ).rejects.toThrow(ForbiddenException);
  });

  it("REFUSE de supprimer une compétence d'une AUTRE école", async () => {
    const id = new Types.ObjectId().toHexString();
    const autreEcole = new Types.ObjectId().toHexString();
    const service = new ReferentielService(
      makeModelAvecCompetence(id, autreEcole),
      makeSchoolModel(),
      makeAcquis(),
      makeUpload(),
    );
    await expect(service.remove(id, ECOLE_ID)).rejects.toThrow(
      ForbiddenException,
    );
  });

  /**
   * `getPhotoUrl` signait le chemin MinIO reçu en query SANS jamais consulter
   * la compétence `:id` : n'importe quel compte authentifié obtenait une URL
   * signée vers n'importe quel objet du bucket (photo d'élève, portfolio…).
   */
  it("REFUSE de signer un chemin MinIO qui n'appartient pas à la compétence", async () => {
    const id = new Types.ObjectId().toHexString();
    const model = makeModel({
      findById: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({
          _id: new Types.ObjectId(id),
          ecoleId: new Types.ObjectId(ECOLE_ID),
          photos: ['competences/ok.jpg'],
        }),
      }),
    });
    const upload = makeUpload();
    const service = new ReferentielService(
      model,
      makeSchoolModel(),
      makeAcquis(),
      upload,
    );

    await expect(
      service.getPhotoUrl(id, 'eleves/autre-ecole/photo.jpg', ECOLE_ID),
    ).rejects.toThrow(NotFoundException);
    expect(upload.getSignedUrl).not.toHaveBeenCalled();
  });

  it('rejette la suppression si la compétence est utilisée', async () => {
    const id = new Types.ObjectId().toHexString();
    const acquis = makeAcquis({
      countByCompetenceLibelle: jest.fn().mockResolvedValue(2),
    });
    const service = new ReferentielService(
      makeModelAvecCompetence(id),
      makeSchoolModel(),
      acquis,
      makeUpload(),
    );
    await expect(service.remove(id, ECOLE_ID)).rejects.toThrow(
      ConflictException,
    );
  });

  it('supprime une compétence libre', async () => {
    const id = new Types.ObjectId().toHexString();
    const model = makeModel({
      findById: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({
          _id: new Types.ObjectId(id),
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
    const result = await service.remove(id, ECOLE_ID);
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
