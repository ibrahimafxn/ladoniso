import { NotFoundException, ForbiddenException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AnimationsService } from './animations.service';

const ECOLE_ID = new Types.ObjectId().toHexString();
const SECTION_ID = new Types.ObjectId().toHexString();
const ELEVE_ID = new Types.ObjectId().toHexString();

function makeModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    findById: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    create: jest.fn().mockResolvedValue({
      toObject: jest.fn().mockReturnValue({ _id: '1', medias: [] }),
    }),
    deleteOne: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  } as any;
}

function makeUpload(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    uploadFile: jest.fn().mockResolvedValue(undefined),
    deletePhoto: jest.fn().mockResolvedValue(undefined),
    getSignedUrl: jest.fn().mockResolvedValue('https://signed.url'),
    ...overrides,
  } as any;
}

function makeEleveModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    find: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    findOne: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({
        _id: new Types.ObjectId(ELEVE_ID),
        sectionId: new Types.ObjectId(SECTION_ID),
      }),
    }),
    ...overrides,
  } as any;
}

function makeSectionAccess(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    getSectionIdsForUser: jest.fn().mockResolvedValue(null),
    assertSectionAllowed: jest.fn().mockResolvedValue(undefined),
    assertSectionBelongsToEcole: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  } as any;
}

function makeService(
  opts: {
    model?: any;
    eleveModel?: any;
    upload?: any;
    sectionAccess?: any;
  } = {},
) {
  return new AnimationsService(
    opts.model ?? makeModel(),
    opts.eleveModel ?? makeEleveModel(),
    opts.upload ?? makeUpload(),
    opts.sectionAccess ?? makeSectionAccess(),
  );
}

const fakeFile = (mimetype = 'image/jpeg'): Express.Multer.File => ({
  fieldname: 'file',
  originalname: 'test.jpg',
  encoding: '7bit',
  mimetype,
  size: 10,
  buffer: Buffer.from('abc'),
  destination: '',
  filename: '',
  path: '',
  stream: null as any,
});

describe('AnimationsService', () => {
  it('trouve les animations d’une école et signe les médias', async () => {
    const model = makeModel({
      find: jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([
          {
            _id: new Types.ObjectId(ECOLE_ID),
            ecoleId: new Types.ObjectId(ECOLE_ID),
            medias: [{ minioPath: 'path.jpg', type: 'photo', legende: null }],
          },
        ]),
      }),
    });
    const upload = makeUpload();
    const service = makeService({ model, upload });
    const result = await service.findByEcole(ECOLE_ID, SECTION_ID, ELEVE_ID);
    expect(result[0].medias[0].url).toBe('https://signed.url');
    expect(model.find).toHaveBeenCalledWith({
      ecoleId: expect.any(Object),
      sectionId: expect.any(Object),
      eleveId: expect.any(Object),
    });
  });

  it('lève NotFoundException si l’animation est introuvable', async () => {
    const service = makeService({ model: makeModel(), upload: makeUpload() });
    await expect(service.findById('missing', ECOLE_ID)).rejects.toThrow(
      NotFoundException,
    );
  });

  /**
   * `GET /animations/:id` est indexé par l'id de l'animation : le TenantGuard
   * n'y voit aucun `ecoleId` et laissait passer. Une animation portant des
   * médias d'enfants, n'importe quel parent pouvait lire celle d'une autre
   * école.
   */
  it("REFUSE la lecture d'une animation d'une AUTRE école", async () => {
    const autreEcole = new Types.ObjectId().toString();
    const animationId = new Types.ObjectId().toString();
    const model = makeModel({
      findById: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({
          _id: new Types.ObjectId(animationId),
          ecoleId: new Types.ObjectId(autreEcole),
        }),
      }),
    });
    const service = makeService({ model, upload: makeUpload() });

    await expect(service.findById(animationId, ECOLE_ID)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('refuse la lecture si le compte n’a aucune école (fail-closed)', async () => {
    const service = makeService({ model: makeModel(), upload: makeUpload() });
    await expect(
      service.findById(new Types.ObjectId().toString(), ''),
    ).rejects.toThrow(ForbiddenException);
  });

  it('crée une animation avec photo et vidéo', async () => {
    const upload = makeUpload();
    const model = makeModel({
      create: jest.fn().mockResolvedValue({
        toObject: jest.fn().mockReturnValue({
          _id: '1',
          medias: [
            { minioPath: 'a.jpg', type: 'photo', legende: null },
            { minioPath: 'b.mp4', type: 'video', legende: null },
          ],
        }),
      }),
    });
    const service = makeService({ model, upload });
    const result = await service.create(
      ECOLE_ID,
      'Titre',
      'user-1',
      [fakeFile('image/jpeg'), fakeFile('video/mp4')],
      'Desc',
      SECTION_ID,
      ELEVE_ID,
    );
    expect(upload.uploadFile).toHaveBeenCalledTimes(2);
    expect(result.medias).toHaveLength(2);
  });

  it('supprime une animation et laisse passer les erreurs MinIO', async () => {
    const id = new Types.ObjectId().toHexString();
    const model = makeModel({
      findById: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({
          ecoleId: new Types.ObjectId(ECOLE_ID),
          medias: [{ minioPath: 'x.jpg' }],
        }),
      }),
      deleteOne: jest.fn().mockResolvedValue(undefined),
    });
    const upload = makeUpload({
      deletePhoto: jest.fn().mockRejectedValue(new Error('not found')),
    });
    const service = makeService({ model, upload });
    const result = await service.remove(id, ECOLE_ID);
    expect(upload.deletePhoto).toHaveBeenCalledWith('x.jpg');
    expect(model.deleteOne).toHaveBeenCalledWith({ _id: expect.any(Object) });
    expect(result).toEqual({ deleted: true });
  });

  it('rejette la suppression si l’école diffère', async () => {
    const id = new Types.ObjectId().toHexString();
    const model = makeModel({
      findById: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({
          ecoleId: new Types.ObjectId().toHexString(),
          medias: [],
        }),
      }),
    });
    const service = makeService({ model, upload: makeUpload() });
    await expect(service.remove(id, ECOLE_ID)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('purge les animations expirées', async () => {
    const id = new Types.ObjectId();
    const model = makeModel({
      find: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnThis(),
        exec: jest
          .fn()
          .mockResolvedValue([
            { _id: id, medias: [{ minioPath: 'expired.jpg' }] },
          ]),
      }),
      deleteOne: jest.fn().mockResolvedValue(undefined),
    });
    const upload = makeUpload();
    const service = makeService({ model, upload });
    const count = await service.purgeExpired();
    expect(count).toBe(1);
    expect(upload.deletePhoto).toHaveBeenCalledWith('expired.jpg');
  });
});
