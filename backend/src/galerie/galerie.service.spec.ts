import {
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { GalerieService } from './galerie.service';

const ECOLE_ID = new Types.ObjectId().toHexString();
const SECTION_ID = new Types.ObjectId().toHexString();
const ELEVE_ID = new Types.ObjectId().toHexString();
const USER = {
  userId: new Types.ObjectId().toHexString(),
  roles: ['ENSEIGNANT'],
};
const PARENT = {
  userId: new Types.ObjectId().toHexString(),
  roles: ['PARENT'],
};

function makeModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    create: jest.fn().mockResolvedValue({
      _id: 'photo-1',
      toObject: () => ({ _id: 'photo-1', album: 'vacances' }),
    }),
    deleteMany: jest.fn().mockResolvedValue(undefined),
    findById: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    deleteOne: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  } as any;
}

function makeSimpleModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    find: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    findOne: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    updateOne: jest.fn().mockResolvedValue(undefined),
    deleteOne: jest.fn().mockResolvedValue(undefined),
    deleteMany: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  } as any;
}

function makeUpload(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    getSignedUrl: jest.fn().mockResolvedValue('https://signed.url'),
    uploadFile: jest.fn().mockResolvedValue(undefined),
    deletePhoto: jest.fn().mockResolvedValue(undefined),
    getObjectStream: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  } as any;
}

function makeSectionAccess(result: string[] | null = [SECTION_ID]) {
  return {
    getSectionIdsForUser: jest.fn().mockResolvedValue(result),
    assertSectionAllowed: jest.fn().mockResolvedValue(undefined),
    assertSectionBelongsToEcole: jest.fn().mockResolvedValue(undefined),
  } as any;
}

function makeBlocklist() {
  return {
    isRevoked: jest.fn().mockResolvedValue(false),
    revoke: jest.fn().mockResolvedValue(undefined),
  } as any;
}

function makeNotificationRules() {
  return {
    dispatch: jest.fn().mockResolvedValue({ requested: 0, created: 0 }),
  } as any;
}

/**
 * Registre des consentements — droit à l'image. Par défaut il AUTORISE :
 * ces tests portent sur la galerie, pas sur le consentement. Le refus est
 * éprouvé par un test dédié.
 */
function makeConsentements(autorise = true) {
  return {
    estActif: jest.fn().mockResolvedValue(autorise),
    elevesImageAutorisee: jest.fn().mockResolvedValue(autorise ? [new Types.ObjectId(ELEVE_ID)] : []),
    assertPublicationImageAutorisee: autorise
      ? jest.fn().mockResolvedValue(undefined)
      : jest
          .fn()
          .mockRejectedValue(
            new ForbiddenException("Droit à l'image non accordé"),
          ),
  } as never;
}

function makeService(
  opts: {
    model?: any;
    favoriModel?: any;
    visiteModel?: any;
    eleveModel?: any;
    upload?: any;
    jwtService?: any;
    sectionAccess?: any;
    blocklist?: any;
    notificationRules?: any;
    consentements?: ReturnType<typeof makeConsentements>;
  } = {},
) {
  return new GalerieService(
    opts.model ?? makeModel(),
    opts.favoriModel ?? makeSimpleModel(),
    opts.visiteModel ?? makeSimpleModel(),
    opts.eleveModel ?? makeSimpleModel(),
    opts.upload ?? makeUpload(),
    opts.jwtService ?? ({ sign: jest.fn().mockReturnValue('token') } as any),
    opts.sectionAccess ?? makeSectionAccess(),
    opts.blocklist ?? makeBlocklist(),
    opts.notificationRules ?? makeNotificationRules(),
    opts.consentements ?? makeConsentements(),
  );
}

const fakeFile = (
  mimetype = 'image/jpeg',
  size = 100,
): Express.Multer.File => ({
  fieldname: 'file',
  originalname: 'photo.jpg',
  encoding: '7bit',
  mimetype,
  size,
  buffer: Buffer.from('test'),
  destination: '',
  filename: '',
  path: '',
  stream: null as any,
});

describe('GalerieService', () => {
  it('limite les signatures du résumé et compte la semaine sans signer de média', async () => {
    const model = makeModel();
    const query = model.find();
    query.limit = jest.fn().mockReturnThis();
    query.exec.mockResolvedValue([{ minioPath: 'photo' }]);
    model.distinct = jest
      .fn()
      .mockReturnValue({ exec: async () => ['1', '2', '3', '4', '5'] });
    model.countDocuments = jest.fn().mockReturnValue({ exec: async () => 3 });
    const eleveModel = makeSimpleModel();
    eleveModel.find().exec.mockResolvedValue([{ _id: ELEVE_ID }]);
    const upload = makeUpload();
    const service = makeService({
      model,
      eleveModel,
      upload,
      sectionAccess: makeSectionAccess(null),
    });
    const preview = await service.getChildPreview(
      ECOLE_ID,
      ELEVE_ID,
      PARENT.userId,
    );
    expect(query.limit).toHaveBeenCalledWith(4);
    expect(preview.ids).toHaveLength(5);
    const debut = new Date('2026-09-01');
    const fin = new Date('2026-09-06');
    expect(
      await service.countForChild(
        ECOLE_ID,
        ELEVE_ID,
        PARENT.userId,
        debut,
        fin,
      ),
    ).toBe(3);
    expect(model.countDocuments).toHaveBeenCalledWith({
      ecoleId: new Types.ObjectId(ECOLE_ID),
      eleveId: new Types.ObjectId(ELEVE_ID),
      createdAt: { $gte: debut, $lte: fin },
    });
    expect(upload.getSignedUrl).toHaveBeenCalledTimes(1);
  });

  describe('findByEcole', () => {
    it('utilise sectionId autorisé pour filtrer les photos', async () => {
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest
            .fn()
            .mockResolvedValue([
              { minioPath: 'p1', sectionId: new Types.ObjectId(SECTION_ID) },
            ]),
        }),
      });
      const service = makeService({
        model,
        sectionAccess: makeSectionAccess([SECTION_ID]),
      });
      const result = await service.findByEcole(
        ECOLE_ID,
        SECTION_ID,
        'album',
        undefined,
        USER.userId,
        USER.roles,
      );
      expect(model.find).toHaveBeenCalledWith(
        expect.objectContaining({ sectionId: expect.any(Types.ObjectId) }),
      );
      expect(result[0].url).toBe('https://signed.url');
      expect(result[0].thumbnailUrl).toBeNull();
    });

    it('rejette un identifiant section invalide', async () => {
      const model = makeModel();
      const service = makeService({ model });

      await expect(
        service.findByEcole(
          ECOLE_ID,
          'section-invalide',
          'album',
          undefined,
          USER.userId,
          USER.roles,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(model.find).not.toHaveBeenCalled();
    });

    it('refuse une section non autorisée', async () => {
      const model = makeModel();
      const sectionAccess = makeSectionAccess([SECTION_ID]);
      sectionAccess.assertSectionAllowed.mockRejectedValue(
        new ForbiddenException('Accès refusé'),
      );
      const service = makeService({ model, sectionAccess });
      await expect(
        service.findByEcole(
          ECOLE_ID,
          new Types.ObjectId().toHexString(),
          'album',
          undefined,
          USER.userId,
          USER.roles,
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(model.find).not.toHaveBeenCalled();
    });

    it('résout la miniature en URL signée quand elle existe', async () => {
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest
            .fn()
            .mockResolvedValue([
              { minioPath: 'p1', thumbnailPath: 'thumb-1', sectionId: null },
            ]),
        }),
      });
      const service = makeService({
        model,
        sectionAccess: makeSectionAccess(null),
      });
      const result = await service.findByEcole(ECOLE_ID);
      expect(result[0].thumbnailUrl).toBe('https://signed.url');
    });

    it('restreint un parent aux photos explicitement attachées à ses enfants', async () => {
      const eleveModel = makeSimpleModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest
            .fn()
            .mockResolvedValue([{ _id: new Types.ObjectId(ELEVE_ID) }]),
        }),
      });
      const model = makeModel();
      const service = makeService({
        model,
        eleveModel,
        sectionAccess: makeSectionAccess(null),
      });

      await service.findByEcole(
        ECOLE_ID,
        undefined,
        undefined,
        undefined,
        PARENT.userId,
        PARENT.roles,
      );

      expect(model.find).toHaveBeenCalledWith(
        expect.objectContaining({ $or: expect.any(Array) }),
      );
    });

    it('ne bride pas un compte parent qui possède aussi un rôle administrateur', async () => {
      const eleveModel = makeSimpleModel();
      const model = makeModel();
      const service = makeService({
        model,
        eleveModel,
        sectionAccess: makeSectionAccess(null),
      });

      await service.findByEcole(
        ECOLE_ID,
        undefined,
        undefined,
        undefined,
        PARENT.userId,
        ['PARENT', 'ADMIN'],
      );

      expect(eleveModel.find).not.toHaveBeenCalled();
      expect(model.find).toHaveBeenCalledWith(
        expect.not.objectContaining({ $or: expect.any(Array) }),
      );
    });

    it('cumule les restrictions parent et enseignant sur un compte multi-rôle', async () => {
      const teacherSectionId = new Types.ObjectId().toHexString();
      const eleveModel = makeSimpleModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            {
              _id: new Types.ObjectId(ELEVE_ID),
              sectionId: new Types.ObjectId(SECTION_ID),
            },
          ]),
        }),
      });
      const model = makeModel();
      const service = makeService({
        model,
        eleveModel,
        sectionAccess: makeSectionAccess([teacherSectionId]),
      });

      await service.findByEcole(
        ECOLE_ID,
        undefined,
        undefined,
        undefined,
        PARENT.userId,
        ['PARENT', 'ENSEIGNANT'],
      );

      const filter = model.find.mock.calls[0][0] as {
        $and?: Array<{ $or: unknown[] }>;
        $or?: unknown[];
      };
      expect(filter.$or).toBeUndefined();
      expect(filter.$and).toHaveLength(2);
      expect(filter.$and?.every((clause) => Array.isArray(clause.$or))).toBe(
        true,
      );
    });

    it("refuse à un parent la galerie d'un élève non rattaché", async () => {
      const eleveModel = makeSimpleModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([{ _id: new Types.ObjectId() }]),
        }),
      });
      const service = makeService({
        eleveModel,
        sectionAccess: makeSectionAccess(null),
      });

      await expect(
        service.findByEcole(
          ECOLE_ID,
          undefined,
          undefined,
          ELEVE_ID,
          PARENT.userId,
          PARENT.roles,
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('addPhoto', () => {
    it('crée une photo et signe l’URL', async () => {
      const model = makeModel();
      const eleveModel = makeSimpleModel({
        findOne: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            _id: new Types.ObjectId(ELEVE_ID),
            sectionId: new Types.ObjectId(SECTION_ID),
          }),
        }),
      });
      const service = makeService({
        model,
        eleveModel,
        sectionAccess: makeSectionAccess(),
      });
      const result = await service.addPhoto(
        ECOLE_ID,
        'album',
        fakeFile(),
        USER,
        SECTION_ID,
        'Ma légende',
        ELEVE_ID,
      );
      expect(model.create).toHaveBeenCalledWith(
        expect.objectContaining({
          album: 'album',
          legende: 'Ma légende',
          type: 'photo',
          mimeType: 'image/jpeg',
        }),
      );
      expect(result.url).toBe('https://signed.url');
    });

    it('rejette une photo si la section fournie est invalide', async () => {
      const model = makeModel();
      const service = makeService({ model });

      await expect(
        service.addPhoto(ECOLE_ID, 'album', fakeFile(), USER, 'bad-section'),
      ).rejects.toThrow(BadRequestException);
      expect(model.create).not.toHaveBeenCalled();
    });

    it("rejette une photo nominative si l'identifiant élève est invalide", async () => {
      const model = makeModel();
      const service = makeService({ model });

      await expect(
        service.addPhoto(
          ECOLE_ID,
          'album',
          fakeFile(),
          USER,
          undefined,
          undefined,
          'bad-eleve',
        ),
      ).rejects.toThrow(BadRequestException);
      expect(model.create).not.toHaveBeenCalled();
    });

    it("rejette une photo nominative si l'élève est introuvable dans l'école", async () => {
      const eleveModel = makeSimpleModel({
        findOne: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(null),
        }),
      });
      const service = makeService({
        eleveModel,
        sectionAccess: makeSectionAccess(),
      });

      await expect(
        service.addPhoto(
          ECOLE_ID,
          'album',
          fakeFile(),
          USER,
          undefined,
          undefined,
          ELEVE_ID,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it("rejette une photo nominative si la section fournie ne correspond pas à l'élève", async () => {
      const eleveModel = makeSimpleModel({
        findOne: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            _id: new Types.ObjectId(ELEVE_ID),
            sectionId: new Types.ObjectId(),
          }),
        }),
      });
      const service = makeService({
        eleveModel,
        sectionAccess: makeSectionAccess(),
      });

      await expect(
        service.addPhoto(
          ECOLE_ID,
          'album',
          fakeFile(),
          USER,
          SECTION_ID,
          undefined,
          ELEVE_ID,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it("refuse une photo nominative si l'élève est hors section de l'enseignant", async () => {
      const otherSectionId = new Types.ObjectId().toHexString();
      const eleveModel = makeSimpleModel({
        findOne: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            _id: new Types.ObjectId(ELEVE_ID),
            sectionId: new Types.ObjectId(otherSectionId),
          }),
        }),
      });
      const sectionAccess = makeSectionAccess([SECTION_ID]);
      sectionAccess.assertSectionAllowed.mockRejectedValue(
        new ForbiddenException('Accès refusé'),
      );
      const service = makeService({ eleveModel, sectionAccess });

      await expect(
        service.addPhoto(
          ECOLE_ID,
          'album',
          fakeFile(),
          USER,
          undefined,
          undefined,
          ELEVE_ID,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejette si l’accès à la section est refusé', async () => {
      const sectionAccess = makeSectionAccess();
      sectionAccess.assertSectionAllowed.mockRejectedValue(
        new ForbiddenException('Accès refusé'),
      );
      const service = makeService({ sectionAccess });
      await expect(
        service.addPhoto(ECOLE_ID, 'album', fakeFile(), USER, SECTION_ID),
      ).rejects.toThrow(ForbiddenException);
    });

    it('accepte une vidéo et la marque comme type video sans miniature', async () => {
      const model = makeModel();
      const service = makeService({
        model,
        sectionAccess: makeSectionAccess(),
      });
      await service.addPhoto(
        ECOLE_ID,
        'album',
        fakeFile('video/mp4', 5_000_000),
        USER,
      );
      expect(model.create).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'video', thumbnailPath: null }),
      );
    });

    it('utilise l’extension .mov pour une vidéo video/quicktime', async () => {
      const model = makeModel();
      const service = makeService({
        model,
        sectionAccess: makeSectionAccess(),
      });
      await service.addPhoto(
        ECOLE_ID,
        'album',
        fakeFile('video/quicktime', 5_000_000),
        USER,
      );
      expect(model.create).toHaveBeenCalledWith(
        expect.objectContaining({
          minioPath: expect.stringMatching(/\.mov$/),
        }),
      );
    });

    it('rejette une photo trop volumineuse', async () => {
      const service = makeService({ sectionAccess: makeSectionAccess() });
      await expect(
        service.addPhoto(
          ECOLE_ID,
          'album',
          fakeFile('image/jpeg', 11 * 1024 * 1024),
          USER,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejette une vidéo trop volumineuse', async () => {
      const service = makeService({ sectionAccess: makeSectionAccess() });
      await expect(
        service.addPhoto(
          ECOLE_ID,
          'album',
          fakeFile('video/mp4', 81 * 1024 * 1024),
          USER,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it("n'échoue pas si la notification aux parents échoue", async () => {
      const model = makeModel();
      const eleveModel = makeSimpleModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockRejectedValue(new Error('mongo down')),
        }),
      });
      const service = makeService({
        model,
        eleveModel,
        sectionAccess: makeSectionAccess(),
      });
      await expect(
        service.addPhoto(ECOLE_ID, 'album', fakeFile(), USER, SECTION_ID),
      ).resolves.toBeDefined();
    });

    it('déduplique la notification par album et par jour', async () => {
      const model = makeModel();
      const parentId = new Types.ObjectId().toHexString();
      const eleveModel = makeSimpleModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest
            .fn()
            .mockResolvedValue([{ parentIds: [new Types.ObjectId(parentId)] }]),
        }),
      });
      const notificationRules = makeNotificationRules();
      const service = makeService({
        model,
        eleveModel,
        notificationRules,
        sectionAccess: makeSectionAccess(),
      });
      await service.addPhoto(ECOLE_ID, 'album', fakeFile(), USER, SECTION_ID);
      expect(notificationRules.dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          eventId: expect.stringMatching(
            new RegExp(`^galerie:${ECOLE_ID}:album:\\d{4}-\\d{2}-\\d{2}$`),
          ),
          recipients: { parents: [parentId] },
        }),
      );
    });

    it("notifie uniquement les parents de l'élève quand une photo est nominative", async () => {
      const model = makeModel();
      const parentId = new Types.ObjectId().toHexString();
      const eleveModel = makeSimpleModel({
        findOne: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            _id: new Types.ObjectId(ELEVE_ID),
            sectionId: new Types.ObjectId(SECTION_ID),
          }),
        }),
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest
            .fn()
            .mockResolvedValue([{ parentIds: [new Types.ObjectId(parentId)] }]),
        }),
      });
      const notificationRules = makeNotificationRules();
      const service = makeService({
        model,
        eleveModel,
        notificationRules,
        sectionAccess: makeSectionAccess(),
      });

      await service.addPhoto(
        ECOLE_ID,
        'album',
        fakeFile(),
        USER,
        SECTION_ID,
        undefined,
        ELEVE_ID,
      );

      expect(eleveModel.find).toHaveBeenCalledWith(
        expect.objectContaining({
          _id: expect.any(Types.ObjectId),
          parentIds: { $exists: true, $ne: [] },
        }),
      );
      expect(notificationRules.dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          recipients: { parents: [parentId] },
        }),
      );
    });
  });

  describe('generatePartageToken et getAlbumByToken', () => {
    it('génère et vérifie un token de partage', async () => {
      const jwtService = {
        sign: jest.fn().mockReturnValue('share-token'),
        verify: jest.fn().mockReturnValue({
          sub: ECOLE_ID,
          album: 'album',
          type: 'galerie-partage',
          sharedByUserId: USER.userId,
          sharedByRoles: ['DIRECTEUR'],
        }),
      } as any;
      const model = makeModel();
      const service = makeService({
        model,
        jwtService,
        sectionAccess: makeSectionAccess(null),
      });

      const tokenData = service.generatePartageToken(ECOLE_ID, 'album', {
        userId: USER.userId,
        roles: ['DIRECTEUR'],
      });
      expect(tokenData.token).toBe('share-token');
      expect(tokenData.expiresAt).toBeDefined();

      const result = await service.getAlbumByToken('share-token');
      expect(jwtService.verify).toHaveBeenCalledWith('share-token');
      expect(model.find).toHaveBeenCalled();
      expect(result).toEqual([]);
    });

    it('rejette un ancien token sans périmètre de créateur', async () => {
      const jwtService = {
        verify: jest.fn().mockReturnValue({
          sub: ECOLE_ID,
          album: 'album',
          type: 'galerie-partage',
        }),
      } as any;
      const service = makeService({
        jwtService,
        sectionAccess: makeSectionAccess(null),
      });

      await expect(service.getAlbumByToken('legacy-token')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('rejette un token invalide', async () => {
      const jwtService = {
        verify: jest.fn().mockImplementation(() => {
          throw new Error('invalid');
        }),
      } as any;
      const service = makeService({
        jwtService,
        sectionAccess: makeSectionAccess(null),
      });
      await expect(service.getAlbumByToken('bad-token')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('remove', () => {
    it('lève NotFoundException si la photo est introuvable', async () => {
      const model = makeModel();
      const service = makeService({
        model,
        sectionAccess: makeSectionAccess(),
      });
      await expect(service.remove('missing', ECOLE_ID, USER)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('lève ForbiddenException si la photo appartient à une autre école', async () => {
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            ecoleId: new Types.ObjectId().toString(),
            minioPath: 'x',
            uploadedBy: 'other',
          }),
        }),
      });
      const service = makeService({
        model,
        sectionAccess: makeSectionAccess(),
      });
      await expect(service.remove('1', ECOLE_ID, USER)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it.each([
      ['photo', 'collègue'],
      ['video', 'direction'],
      ['photo', undefined],
    ])(
      'refuse la suppression de %s par un autre auteur (%s), même dans sa classe',
      async (type, uploadedBy) => {
        const model = makeModel({
          findById: jest.fn().mockReturnValue({
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue({
              ecoleId: ECOLE_ID,
              sectionId: SECTION_ID,
              type,
              uploadedBy,
              minioPath: 'original',
              thumbnailPath: 'miniature',
            }),
          }),
        });
        const upload = makeUpload();
        const favoriModel = makeSimpleModel();
        const service = makeService({
          model,
          upload,
          favoriModel,
          sectionAccess: makeSectionAccess([SECTION_ID]),
        });
        await expect(
          service.remove(String(new Types.ObjectId()), ECOLE_ID, USER),
        ).rejects.toThrow(ForbiddenException);
        expect(model.deleteOne).not.toHaveBeenCalled();
        expect(favoriModel.deleteMany).not.toHaveBeenCalled();
        expect(upload.deletePhoto).not.toHaveBeenCalled();
      },
    );

    it('supprime la photo même si MinIO échoue', async () => {
      const validId = new Types.ObjectId().toHexString();
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            ecoleId: new Types.ObjectId(ECOLE_ID),
            sectionId: new Types.ObjectId(SECTION_ID),
            uploadedBy: USER.userId,
            minioPath: 'p1',
          }),
        }),
      });
      const upload = makeUpload({
        deletePhoto: jest.fn().mockRejectedValue(new Error('MinIO down')),
      });
      const service = makeService({
        model,
        upload,
        sectionAccess: makeSectionAccess([SECTION_ID]),
      });
      const result = await service.remove(validId, ECOLE_ID, USER);
      expect(upload.deletePhoto).toHaveBeenCalledWith('p1');
      expect(model.deleteOne).toHaveBeenCalledWith({
        _id: new Types.ObjectId(validId),
        ecoleId: new Types.ObjectId(ECOLE_ID),
        uploadedBy: USER.userId,
      });
      expect(result).toEqual({ deleted: true });
    });
  });

  describe('removeAlbum', () => {
    it("supprime toutes les photos d'un album pour la direction", async () => {
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            { _id: '1', minioPath: 'p1' },
            { _id: '2', minioPath: 'p2' },
          ]),
        }),
      });
      const upload = makeUpload({
        deletePhoto: jest.fn().mockResolvedValue(undefined),
      });
      const service = makeService({
        model,
        upload,
        sectionAccess: makeSectionAccess(null),
      });

      const result = await service.removeAlbum('Sortie', ECOLE_ID, {
        userId: 'direction-1',
        roles: ['DIRECTEUR'],
      });

      expect(upload.deletePhoto).toHaveBeenCalledWith('p1');
      expect(upload.deletePhoto).toHaveBeenCalledWith('p2');
      expect(model.deleteMany).toHaveBeenCalledWith({
        ecoleId: expect.any(Types.ObjectId),
        album: 'Sortie',
        _id: { $in: ['1', '2'] },
      });
      expect(result).toEqual({ deleted: true, count: 2 });
    });

    it("autorise l'enseignant à supprimer un album dont il est le seul auteur", async () => {
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            {
              minioPath: 'p1',
              sectionId: new Types.ObjectId(SECTION_ID),
              _id: 'personnel',
              uploadedBy: USER.userId,
            },
          ]),
        }),
      });
      const upload = makeUpload();
      const service = makeService({
        model,
        upload,
        sectionAccess: makeSectionAccess([SECTION_ID]),
      });

      const result = await service.removeAlbum('Sortie', ECOLE_ID, USER);

      expect(upload.deletePhoto).toHaveBeenCalledWith('p1');
      expect(model.deleteMany).toHaveBeenCalledWith({
        ecoleId: new Types.ObjectId(ECOLE_ID),
        album: 'Sortie',
        uploadedBy: USER.userId,
        _id: { $in: ['personnel'] },
      });
      expect(result).toEqual({ deleted: true, count: 1 });
    });

    it("refuse l'enseignant si l'album contient une vidéo d’un autre auteur dans la même classe", async () => {
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            {
              minioPath: 'perso',
              uploadedBy: USER.userId,
              sectionId: SECTION_ID,
            },
            {
              type: 'video',
              minioPath: 'p1',
              sectionId: new Types.ObjectId(SECTION_ID),
              uploadedBy: 'other',
            },
          ]),
        }),
      });
      const upload = makeUpload();
      const service = makeService({
        model,
        upload,
        sectionAccess: makeSectionAccess([SECTION_ID]),
      });

      await expect(
        service.removeAlbum('Sortie', ECOLE_ID, USER),
      ).rejects.toThrow(ForbiddenException);
      expect(upload.deletePhoto).not.toHaveBeenCalled();
      expect(model.deleteMany).not.toHaveBeenCalled();
    });
  });

  describe('téléchargement', () => {
    function makeRes() {
      return {
        setHeader: jest.fn(),
        destroy: jest.fn(),
      } as any;
    }

    it('refuse le téléchargement si la photo est introuvable', async () => {
      const model = makeModel();
      const service = makeService({
        model,
        sectionAccess: makeSectionAccess(),
      });
      await expect(
        service.downloadPhoto('missing', ECOLE_ID, USER, makeRes()),
      ).rejects.toThrow(NotFoundException);
    });

    it("refuse le téléchargement d'une photo hors école", async () => {
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            ecoleId: new Types.ObjectId(),
            minioPath: 'p1',
          }),
        }),
      });
      const service = makeService({
        model,
        sectionAccess: makeSectionAccess(),
      });
      await expect(
        service.downloadPhoto('1', ECOLE_ID, USER, makeRes()),
      ).rejects.toThrow(ForbiddenException);
    });

    it("refuse l'enseignant hors périmètre de section", async () => {
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            ecoleId: new Types.ObjectId(ECOLE_ID),
            sectionId: new Types.ObjectId(),
            minioPath: 'p1',
          }),
        }),
      });
      const service = makeService({
        model,
        sectionAccess: makeSectionAccess([SECTION_ID]),
      });
      await expect(
        service.downloadPhoto('1', ECOLE_ID, USER, makeRes()),
      ).rejects.toThrow(ForbiddenException);
    });

    it('télécharge la photo dans son périmètre', async () => {
      const fakeStream = { pipe: jest.fn() };
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            ecoleId: new Types.ObjectId(ECOLE_ID),
            sectionId: new Types.ObjectId(SECTION_ID),
            minioPath: 'ecole/galerie/album/p1.jpg',
            mimeType: 'image/jpeg',
          }),
        }),
      });
      const upload = makeUpload({
        getObjectStream: jest.fn().mockResolvedValue(fakeStream),
      });
      const service = makeService({
        model,
        upload,
        sectionAccess: makeSectionAccess([SECTION_ID]),
      });
      const res = makeRes();
      await service.downloadPhoto('1', ECOLE_ID, USER, res);
      expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'image/jpeg');
      expect(fakeStream.pipe).toHaveBeenCalledWith(res);
    });
  });

  it('bloque les lectures nominatives après retrait, y compris le téléchargement et les favoris', async () => {
    const photo = {ecoleId: new Types.ObjectId(ECOLE_ID), eleveId: new Types.ObjectId(ELEVE_ID), sectionId: null};
    const model = makeModel({findById: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(), exec: async () => photo,
    })});
    const upload = makeUpload();
    const service = makeService({model,upload,consentements:makeConsentements(false)});
    const direction = {userId:USER.userId,roles:['DIRECTEUR']};
    await expect(service.findByEcole(ECOLE_ID,undefined,undefined,ELEVE_ID)).resolves.toEqual([]);
    await expect(service.downloadPhoto('id',ECOLE_ID,direction,{} as never)).rejects.toThrow(ForbiddenException);
    await expect(service.addFavori('id',ECOLE_ID,direction)).rejects.toThrow(ForbiddenException);
    expect(upload.getObjectStream).not.toHaveBeenCalled();
    expect(upload.getSignedUrl).not.toHaveBeenCalled();
    await service.findByEcole(ECOLE_ID);
    expect(model.find).toHaveBeenCalledWith(expect.objectContaining({eleveId:{$in:[null]}}));
  });

  describe('favoris', () => {
    it('liste les identifiants de photos favorites de l’utilisateur', async () => {
      const favoriModel = makeSimpleModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest
            .fn()
            .mockResolvedValue([{ photoId: new Types.ObjectId(ELEVE_ID) }]),
        }),
      });
      const model = makeModel({distinct: jest.fn().mockReturnValue({exec: async () => [new Types.ObjectId(ELEVE_ID)]})});
      const service = makeService({ favoriModel, model });
      const result = await service.listFavoris(ECOLE_ID, USER.userId, USER.roles);
      expect(result).toEqual([ELEVE_ID]);
    });

    it('refuse d’ajouter un favori sur une photo introuvable', async () => {
      const model = makeModel();
      const service = makeService({ model });
      await expect(
        service.addFavori('missing', ECOLE_ID, USER),
      ).rejects.toThrow(NotFoundException);
    });

    it('refuse d’ajouter un favori hors périmètre', async () => {
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            ecoleId: new Types.ObjectId(),
            minioPath: 'p1',
          }),
        }),
      });
      const service = makeService({
        model,
        sectionAccess: makeSectionAccess(),
      });
      await expect(service.addFavori('1', ECOLE_ID, USER)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('ajoute un favori sur une photo accessible', async () => {
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            ecoleId: new Types.ObjectId(ECOLE_ID),
            sectionId: null,
            minioPath: 'p1',
          }),
        }),
      });
      const favoriModel = makeSimpleModel();
      const service = makeService({
        model,
        favoriModel,
        sectionAccess: makeSectionAccess(null),
      });
      const photoId = new Types.ObjectId().toHexString();
      const result = await service.addFavori(photoId, ECOLE_ID, USER);
      expect(favoriModel.updateOne).toHaveBeenCalled();
      expect(result).toEqual({ ok: true });
    });

    it('retire un favori', async () => {
      const favoriModel = makeSimpleModel();
      const service = makeService({ favoriModel });
      const photoId = new Types.ObjectId().toHexString();
      const result = await service.removeFavori(photoId, USER.userId);
      expect(favoriModel.deleteOne).toHaveBeenCalled();
      expect(result).toEqual({ ok: true });
    });
  });

  describe('dernière visite', () => {
    it('retourne null si jamais visité', async () => {
      const service = makeService();
      const result = await service.getDerniereVisite(ECOLE_ID, USER.userId);
      expect(result).toEqual({ lastVisitAt: null });
    });

    it('retourne la date de dernière visite enregistrée', async () => {
      const date = new Date('2026-07-20T10:00:00.000Z');
      const visiteModel = makeSimpleModel({
        findOne: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({ lastVisitAt: date }),
        }),
      });
      const service = makeService({ visiteModel });
      const result = await service.getDerniereVisite(ECOLE_ID, USER.userId);
      expect(result).toEqual({ lastVisitAt: date.toISOString() });
    });

    it('marque la visite comme maintenant', async () => {
      const visiteModel = makeSimpleModel();
      const service = makeService({ visiteModel });
      const result = await service.marquerVisite(ECOLE_ID, USER.userId);
      expect(visiteModel.updateOne).toHaveBeenCalled();
      expect(result.lastVisitAt).toBeDefined();
    });
  });
  describe("droit à l'image (US-INS-10)", () => {
    it('refuse une photo nominative sans droit à l’image actif', async () => {
      const upload = makeUpload();
      const consentements = makeConsentements(false);
      const eleveModel = makeSimpleModel({
        findOne: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            _id: new Types.ObjectId(ELEVE_ID),
            sectionId: new Types.ObjectId(SECTION_ID),
          }),
        }),
      });
      const service = makeService({ upload, consentements, eleveModel });

      await expect(
        service.addPhoto(
          ECOLE_ID,
          'sortie',
          fakeFile(),
          { userId: 'u1', roles: ['DIRECTEUR'] },
          undefined,
          undefined,
          ELEVE_ID,
        ),
      ).rejects.toThrow(ForbiddenException);

      // Le contrôle précède l'envoi : téléverser d'abord laisserait l'image
      // sur le serveur d'objets malgré le refus.
      expect(upload.uploadFile).not.toHaveBeenCalled();
    });

    it('n’exige aucun consentement pour une photo non nominative', async () => {
      const consentements = makeConsentements(false);
      const service = makeService({ consentements });

      // Une photo d'album sans élève identifié n'engage personne en
      // particulier : la bloquer fermerait la galerie entière.
      await expect(
        service.addPhoto(ECOLE_ID, 'sortie', fakeFile(), {
          userId: 'u1',
          roles: ['DIRECTEUR'],
        }),
      ).resolves.toBeDefined();
    });
  });
});
