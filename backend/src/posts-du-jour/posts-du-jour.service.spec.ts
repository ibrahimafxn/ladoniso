import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { PostsDuJourService } from './posts-du-jour.service';

const ECOLE_ID = new Types.ObjectId().toString();
const SECTION_ID = new Types.ObjectId().toString();
const AUTRE_SECTION_ID = new Types.ObjectId().toString();

const DIRECTEUR = {
  userId: new Types.ObjectId().toString(),
  roles: ['DIRECTEUR'],
};
const ENSEIGNANT = {
  userId: new Types.ObjectId().toString(),
  roles: ['ENSEIGNANT'],
};

function makeModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    findOne: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    findOneAndUpdate: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({ _id: 'p1', minioPath: 'path' }),
    }),
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    findById: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    deleteOne: jest.fn().mockResolvedValue({ deletedCount: 1 }),
    ...overrides,
  };
}

function makeUploadService(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    uploadFile: jest.fn().mockResolvedValue(undefined),
    getSignedUrl: jest.fn().mockResolvedValue('https://minio/signed-url'),
    deletePhoto: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

/**
 * Par défaut la section est autorisée : ce sont les tests dédiés au
 * cloisonnement ci-dessous qui font échouer `assertSectionAllowed` pour
 * exercer le rejet.
 */
function makeSectionAccess(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    assertSectionAllowed: jest.fn().mockResolvedValue(undefined),
    getSectionIdsForUser: jest.fn().mockResolvedValue(null),
    resolveAllowedSections: jest.fn().mockResolvedValue(null),
    ...overrides,
  };
}

const file = {
  buffer: Buffer.from('photo'),
  mimetype: 'image/jpeg',
} as Express.Multer.File;

describe('PostsDuJourService', () => {
  const publications = { notify: jest.fn() };
  beforeEach(() => {
    publications.notify.mockClear();
  });
  describe('upsert', () => {
    it('crée un nouveau post du jour (aucun existant)', async () => {
      const model = makeModel();
      const upload = makeUploadService();
      const service = new PostsDuJourService(
        model as never,
        upload as never,
        makeSectionAccess() as never,
        publications as never,
      );
      const result = await service.upsert({
        ecoleId: ECOLE_ID,
        sectionId: SECTION_ID,
        date: '2026-03-21',
        file,
        auteurId: 'user-1',
        user: DIRECTEUR,
      });
      expect(publications.notify).toHaveBeenCalledWith(ECOLE_ID, 'p1', {
        type: 'JOURNAL_VIE_PUBLIE',
        sectionId: SECTION_ID,
      });
      expect(upload.deletePhoto).not.toHaveBeenCalled();
      expect(upload.uploadFile).toHaveBeenCalledWith(
        expect.stringContaining(
          `${ECOLE_ID}/posts-du-jour/${SECTION_ID}/2026-03-21-`,
        ),
        file.buffer,
        'image/jpeg',
      );
      expect(result.url).toBe('https://minio/signed-url');
    });

    it('remplace la photo existante pour la même section/date', async () => {
      const model = makeModel({
        findOne: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({ minioPath: 'old/photo.jpg' }),
        }),
      });
      const upload = makeUploadService();
      const service = new PostsDuJourService(
        model as never,
        upload as never,
        makeSectionAccess() as never,
        publications as never,
      );
      await service.upsert({
        ecoleId: ECOLE_ID,
        sectionId: SECTION_ID,
        date: '2026-03-21',
        file,
        auteurId: 'user-1',
        user: DIRECTEUR,
      });
      expect(publications.notify).not.toHaveBeenCalled();
      expect(upload.deletePhoto).toHaveBeenCalledWith('old/photo.jpg');
    });

    it('continue même si la suppression de l’ancienne photo échoue', async () => {
      const model = makeModel({
        findOne: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({ minioPath: 'old/photo.jpg' }),
        }),
      });
      const upload = makeUploadService({
        deletePhoto: jest.fn().mockRejectedValue(new Error('minio down')),
      });
      const service = new PostsDuJourService(
        model as never,
        upload as never,
        makeSectionAccess() as never,
        publications as never,
      );
      const result = await service.upsert({
        ecoleId: ECOLE_ID,
        sectionId: SECTION_ID,
        date: '2026-03-21',
        file,
        auteurId: 'user-1',
        user: DIRECTEUR,
      });
      expect(result.url).toBe('https://minio/signed-url');
    });

    it('passe legende: null si non fournie', async () => {
      const model = makeModel();
      const service = new PostsDuJourService(
        model as never,
        makeUploadService() as never,
        makeSectionAccess() as never,
        publications as never,
      );
      await service.upsert({
        ecoleId: ECOLE_ID,
        sectionId: SECTION_ID,
        date: '2026-03-21',
        file,
        auteurId: 'user-1',
        user: DIRECTEUR,
      });
      const updateArg = model.findOneAndUpdate.mock.calls[0][1] as {
        $set: { legende: unknown };
      };
      expect(updateArg.$set.legende).toBeNull();
    });

    it("lève ForbiddenException si l'enseignant publie sur une section hors de son périmètre", async () => {
      const sectionAccess = makeSectionAccess({
        assertSectionAllowed: jest
          .fn()
          .mockRejectedValue(
            new ForbiddenException(
              'Accès refusé : section hors de votre périmètre',
            ),
          ),
      });
      const service = new PostsDuJourService(
        makeModel() as never,
        makeUploadService() as never,
        sectionAccess as never,
        publications as never,
      );
      await expect(
        service.upsert({
          ecoleId: ECOLE_ID,
          sectionId: AUTRE_SECTION_ID,
          date: '2026-03-21',
          file,
          auteurId: ENSEIGNANT.userId,
          user: ENSEIGNANT,
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('getBySection', () => {
    it('résout les URLs signées pour chaque post', async () => {
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          limit: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest
            .fn()
            .mockResolvedValue([{ _id: 'p1', minioPath: 'a.jpg' }]),
        }),
      });
      const service = new PostsDuJourService(
        model as never,
        makeUploadService() as never,
        makeSectionAccess() as never,
        publications as never,
      );
      const result = await service.getBySection(
        ECOLE_ID,
        SECTION_ID,
        DIRECTEUR,
      );
      expect(result[0].url).toBe('https://minio/signed-url');
    });

    it('applique la limite par défaut de 30', async () => {
      const model = makeModel();
      const findChain = model.find();
      const service = new PostsDuJourService(
        model as never,
        makeUploadService() as never,
        makeSectionAccess() as never,
        publications as never,
      );
      await service.getBySection(ECOLE_ID, SECTION_ID, DIRECTEUR);
      expect(findChain.limit).toHaveBeenCalledWith(30);
    });

    it("lève ForbiddenException si l'enseignant consulte une section hors de son périmètre", async () => {
      const sectionAccess = makeSectionAccess({
        assertSectionAllowed: jest
          .fn()
          .mockRejectedValue(
            new ForbiddenException(
              'Accès refusé : section hors de votre périmètre',
            ),
          ),
      });
      const service = new PostsDuJourService(
        makeModel() as never,
        makeUploadService() as never,
        sectionAccess as never,
        publications as never,
      );
      await expect(
        service.getBySection(ECOLE_ID, AUTRE_SECTION_ID, ENSEIGNANT),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('getByEcoleDate', () => {
    it('retourne les posts du jour pour une date donnée (sans restriction pour un directeur)', async () => {
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest
            .fn()
            .mockResolvedValue([{ _id: 'p1', minioPath: 'a.jpg' }]),
        }),
      });
      const service = new PostsDuJourService(
        model as never,
        makeUploadService() as never,
        makeSectionAccess() as never,
        publications as never,
      );
      const result = await service.getByEcoleDate(
        ECOLE_ID,
        '2026-03-21',
        DIRECTEUR,
      );
      expect(result).toHaveLength(1);
      expect(result[0].url).toBe('https://minio/signed-url');
      const filterArg = model.find.mock.calls[0][0] as Record<string, unknown>;
      expect(filterArg).not.toHaveProperty('sectionId');
    });

    it("restreint aux sections de l'enseignant", async () => {
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([]),
        }),
      });
      const sectionAccess = makeSectionAccess({
        getSectionIdsForUser: jest.fn().mockResolvedValue([SECTION_ID]),
      });
      const service = new PostsDuJourService(
        model as never,
        makeUploadService() as never,
        sectionAccess as never,
        publications as never,
      );
      await service.getByEcoleDate(ECOLE_ID, '2026-03-21', ENSEIGNANT);
      const filterArg = model.find.mock.calls[0][0] as {
        sectionId: { $in: Types.ObjectId[] };
      };
      expect(filterArg.sectionId.$in.map((id) => id.toString())).toEqual([
        SECTION_ID,
      ]);
    });
  });

  describe('remove', () => {
    it('supprime le post et sa photo', async () => {
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            _id: 'p1',
            ecoleId: { toString: () => ECOLE_ID },
            sectionId: { toString: () => SECTION_ID },
            minioPath: 'a.jpg',
          }),
        }),
      });
      const upload = makeUploadService();
      const service = new PostsDuJourService(
        model as never,
        upload as never,
        makeSectionAccess() as never,
        publications as never,
      );
      const result = await service.remove(
        new Types.ObjectId().toString(),
        ECOLE_ID,
        DIRECTEUR,
      );
      expect(upload.deletePhoto).toHaveBeenCalledWith('a.jpg');
      expect(model.deleteOne).toHaveBeenCalled();
      expect(result).toEqual({ deleted: true });
    });

    it('continue même si la suppression de la photo échoue', async () => {
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            _id: 'p1',
            ecoleId: { toString: () => ECOLE_ID },
            sectionId: { toString: () => SECTION_ID },
            minioPath: 'a.jpg',
          }),
        }),
      });
      const upload = makeUploadService({
        deletePhoto: jest.fn().mockRejectedValue(new Error('minio down')),
      });
      const service = new PostsDuJourService(
        model as never,
        upload as never,
        makeSectionAccess() as never,
        publications as never,
      );
      const result = await service.remove(
        new Types.ObjectId().toString(),
        ECOLE_ID,
        DIRECTEUR,
      );
      expect(result).toEqual({ deleted: true });
    });

    it('lève NotFoundException si post inexistant', async () => {
      const service = new PostsDuJourService(
        makeModel() as never,
        makeUploadService() as never,
        makeSectionAccess() as never,
        publications as never,
      );
      await expect(
        service.remove(new Types.ObjectId().toString(), ECOLE_ID, DIRECTEUR),
      ).rejects.toThrow(NotFoundException);
    });

    it('lève ForbiddenException si le post appartient à une autre école', async () => {
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            _id: 'p1',
            ecoleId: { toString: () => new Types.ObjectId().toString() },
            sectionId: { toString: () => SECTION_ID },
            minioPath: 'a.jpg',
          }),
        }),
      });
      const service = new PostsDuJourService(
        model as never,
        makeUploadService() as never,
        makeSectionAccess() as never,
        publications as never,
      );
      await expect(
        service.remove(new Types.ObjectId().toString(), ECOLE_ID, DIRECTEUR),
      ).rejects.toThrow(ForbiddenException);
    });

    it("lève ForbiddenException si l'enseignant supprime un post hors de ses sections", async () => {
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            _id: 'p1',
            ecoleId: { toString: () => ECOLE_ID },
            sectionId: { toString: () => AUTRE_SECTION_ID },
            minioPath: 'a.jpg',
          }),
        }),
      });
      const sectionAccess = makeSectionAccess({
        assertSectionAllowed: jest
          .fn()
          .mockRejectedValue(
            new ForbiddenException(
              'Accès refusé : section hors de votre périmètre',
            ),
          ),
      });
      const service = new PostsDuJourService(
        model as never,
        makeUploadService() as never,
        sectionAccess as never,
        publications as never,
      );
      await expect(
        service.remove(new Types.ObjectId().toString(), ECOLE_ID, ENSEIGNANT),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
