import {
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { GalerieService } from './galerie.service';

const ECOLE_ID = new Types.ObjectId().toHexString();
const SECTION_ID = new Types.ObjectId().toHexString();
const ELEVE_ID = new Types.ObjectId().toHexString();
const USER = { userId: 'user-1', roles: ['ENSEIGNANT'] };

function makeModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    create: jest.fn().mockResolvedValue({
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

function makeUpload(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    getSignedUrl: jest.fn().mockResolvedValue('https://signed.url'),
    uploadFile: jest.fn().mockResolvedValue(undefined),
    deletePhoto: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  } as any;
}

function makeSectionAccess(result: string[] | null = [SECTION_ID]) {
  return {
    getSectionIdsForUser: jest.fn().mockResolvedValue(result),
    assertSectionAllowed: jest.fn().mockResolvedValue(undefined),
  } as any;
}

const fakeFile = (mimetype = 'image/jpeg'): Express.Multer.File => ({
  fieldname: 'file',
  originalname: 'photo.jpg',
  encoding: '7bit',
  mimetype,
  size: 100,
  buffer: Buffer.from('test'),
  destination: '',
  filename: '',
  path: '',
  stream: null as any,
});

describe('GalerieService', () => {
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
      const service = new GalerieService(
        model,
        makeUpload(),
        { sign: jest.fn().mockReturnValue('token') } as any,
        makeSectionAccess([SECTION_ID]),
      );
      const result = await service.findByEcole(
        ECOLE_ID,
        SECTION_ID,
        'album',
        undefined,
        USER.userId,
        USER.roles,
      );
      expect(model.find).toHaveBeenCalledWith(
        expect.objectContaining({ $or: expect.any(Array) }),
      );
      expect(result[0].url).toBe('https://signed.url');
    });

    it('retourne uniquement les photos générales si section non autorisée', async () => {
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest
            .fn()
            .mockResolvedValue([{ minioPath: 'p2', sectionId: null }]),
        }),
      });
      const service = new GalerieService(
        model,
        makeUpload(),
        { sign: jest.fn().mockReturnValue('token') } as any,
        makeSectionAccess([SECTION_ID]),
      );
      await service.findByEcole(
        ECOLE_ID,
        'other-section',
        'album',
        undefined,
        USER.userId,
        USER.roles,
      );
      expect(model.find).toHaveBeenCalledWith(
        expect.objectContaining({ $or: [{ sectionId: null }] }),
      );
    });
  });

  describe('addPhoto', () => {
    it('crée une photo et signe l’URL', async () => {
      const model = makeModel();
      const service = new GalerieService(
        model,
        makeUpload(),
        { sign: jest.fn().mockReturnValue('token') } as any,
        makeSectionAccess(),
      );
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
        expect.objectContaining({ album: 'album', legende: 'Ma légende' }),
      );
      expect(result.url).toBe('https://signed.url');
    });

    it('rejette si l’accès à la section est refusé', async () => {
      const sectionAccess = makeSectionAccess();
      sectionAccess.assertSectionAllowed.mockRejectedValue(
        new ForbiddenException('Accès refusé'),
      );
      const service = new GalerieService(
        makeModel(),
        makeUpload(),
        { sign: jest.fn().mockReturnValue('token') } as any,
        sectionAccess,
      );
      await expect(
        service.addPhoto(ECOLE_ID, 'album', fakeFile(), USER, SECTION_ID),
      ).rejects.toThrow(ForbiddenException);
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
        }),
      } as any;
      const model = makeModel();
      const service = new GalerieService(
        model,
        makeUpload(),
        jwtService,
        makeSectionAccess(null),
      );

      const tokenData = service.generatePartageToken(ECOLE_ID, 'album');
      expect(tokenData.token).toBe('share-token');
      expect(tokenData.expiresAt).toBeDefined();

      const result = await service.getAlbumByToken('share-token');
      expect(jwtService.verify).toHaveBeenCalledWith('share-token');
      expect(model.find).toHaveBeenCalled();
      expect(result).toEqual([]);
    });

    it('rejette un token invalide', async () => {
      const jwtService = {
        verify: jest.fn().mockImplementation(() => {
          throw new Error('invalid');
        }),
      } as any;
      const service = new GalerieService(
        makeModel(),
        makeUpload(),
        jwtService,
        makeSectionAccess(null),
      );
      await expect(service.getAlbumByToken('bad-token')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('remove', () => {
    it('lève NotFoundException si la photo est introuvable', async () => {
      const model = makeModel();
      const service = new GalerieService(
        model,
        makeUpload(),
        { sign: jest.fn() } as any,
        makeSectionAccess(),
      );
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
      const service = new GalerieService(
        model,
        makeUpload(),
        { sign: jest.fn() } as any,
        makeSectionAccess(),
      );
      await expect(service.remove('1', ECOLE_ID, USER)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('supprime la photo même si MinIO échoue', async () => {
      const validId = new Types.ObjectId().toHexString();
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            ecoleId: new Types.ObjectId(ECOLE_ID),
            sectionId: new Types.ObjectId(SECTION_ID),
            uploadedBy: 'other',
            minioPath: 'p1',
          }),
        }),
      });
      const upload = makeUpload({
        deletePhoto: jest.fn().mockRejectedValue(new Error('MinIO down')),
      });
      const service = new GalerieService(
        model,
        upload,
        { sign: jest.fn() } as any,
        makeSectionAccess([SECTION_ID]),
      );
      const result = await service.remove(validId, ECOLE_ID, USER);
      expect(upload.deletePhoto).toHaveBeenCalledWith('p1');
      expect(model.deleteOne).toHaveBeenCalledWith({ _id: expect.any(Object) });
      expect(result).toEqual({ deleted: true });
    });
  });

  describe('removeAlbum', () => {
    it("supprime toutes les photos d'un album pour la direction", async () => {
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            { minioPath: 'p1' },
            { minioPath: 'p2' },
          ]),
        }),
      });
      const upload = makeUpload({
        deletePhoto: jest.fn().mockResolvedValue(undefined),
      });
      const service = new GalerieService(
        model,
        upload,
        { sign: jest.fn() } as any,
        makeSectionAccess(null),
      );

      const result = await service.removeAlbum('Sortie', ECOLE_ID, {
        userId: 'direction-1',
        roles: ['DIRECTEUR'],
      });

      expect(upload.deletePhoto).toHaveBeenCalledWith('p1');
      expect(upload.deletePhoto).toHaveBeenCalledWith('p2');
      expect(model.deleteMany).toHaveBeenCalledWith({
        ecoleId: expect.any(Types.ObjectId),
        album: 'Sortie',
      });
      expect(result).toEqual({ deleted: true, count: 2 });
    });

    it("autorise l'enseignant à supprimer un album dans son périmètre", async () => {
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            {
              minioPath: 'p1',
              sectionId: new Types.ObjectId(SECTION_ID),
              uploadedBy: 'other',
            },
          ]),
        }),
      });
      const upload = makeUpload();
      const service = new GalerieService(
        model,
        upload,
        { sign: jest.fn() } as any,
        makeSectionAccess([SECTION_ID]),
      );

      const result = await service.removeAlbum('Sortie', ECOLE_ID, USER);

      expect(upload.deletePhoto).toHaveBeenCalledWith('p1');
      expect(result).toEqual({ deleted: true, count: 1 });
    });

    it("refuse l'enseignant si l'album contient une photo hors périmètre", async () => {
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            {
              minioPath: 'p1',
              sectionId: new Types.ObjectId(),
              uploadedBy: 'other',
            },
          ]),
        }),
      });
      const upload = makeUpload();
      const service = new GalerieService(
        model,
        upload,
        { sign: jest.fn() } as any,
        makeSectionAccess([SECTION_ID]),
      );

      await expect(service.removeAlbum('Sortie', ECOLE_ID, USER)).rejects.toThrow(
        ForbiddenException,
      );
      expect(upload.deletePhoto).not.toHaveBeenCalled();
    });
  });
});
