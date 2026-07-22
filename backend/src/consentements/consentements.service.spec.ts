import { NotFoundException, BadRequestException } from '@nestjs/common';
import { ConsentsService } from './consentements.service';

const ECOLE = 'ecole1';
const USER = { userId: 'u1', roles: ['DIRECTEUR'] };

/** EleveAccessService factice — l'appelant est toujours dans son périmètre. */
function makeSectionAccess() {
  return { assertScopedAccess: jest.fn().mockResolvedValue(undefined) };
}

function makeUpload(deleteShouldFail = false) {
  return {
    deletePhoto: deleteShouldFail
      ? jest.fn().mockRejectedValue(new Error('MinIO unavailable'))
      : jest.fn().mockResolvedValue(undefined),
  };
}

/** Mock supportant `findById().select().lean().exec()` ET `findById().exec()`. */
function makeModel(doc: unknown) {
  const save = jest.fn().mockResolvedValue(undefined);
  const leanExec = jest.fn().mockResolvedValue(doc);
  const exec = jest
    .fn()
    .mockResolvedValue(doc ? { ...(doc as object), save } : null);
  return {
    findById: jest.fn().mockReturnValue({
      select: () => ({ lean: () => ({ exec: leanExec }) }),
      lean: () => ({ exec: leanExec }),
      exec,
    }),
  };
}

const eleveBase = {
  _id: '1',
  ecoleId: ECOLE,
  sectionId: undefined as unknown,
  parentIds: [] as unknown[],
  photoMinioPath: 'ecole1/eleve1/photo.jpg',
  consentementImage: null as unknown,
};

describe('ConsentsService', () => {
  describe('getConsentement', () => {
    it('lève NotFoundException si élève inexistant', async () => {
      const service = new ConsentsService(
        makeModel(null) as never,
        makeUpload() as never,
        makeSectionAccess() as never,
      );
      await expect(service.getConsentement('x', ECOLE, USER)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('retourne null si aucun consentement', async () => {
      const service = new ConsentsService(
        makeModel({ ...eleveBase, consentementImage: null }) as never,
        makeUpload() as never,
        makeSectionAccess() as never,
      );
      await expect(
        service.getConsentement('1', ECOLE, USER),
      ).resolves.toBeNull();
    });

    it('retourne le consentement existant', async () => {
      const consentement = {
        accord: true,
        dateSignature: new Date(),
        dateRetrait: null,
      };
      const service = new ConsentsService(
        makeModel({ ...eleveBase, consentementImage: consentement }) as never,
        makeUpload() as never,
        makeSectionAccess() as never,
      );
      const result = await service.getConsentement('1', ECOLE, USER);
      expect(result?.accord).toBe(true);
    });
  });

  describe('createConsentement', () => {
    it('lève NotFoundException si élève inexistant', async () => {
      const model = {
        findById: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      };
      const service = new ConsentsService(
        model as never,
        makeUpload() as never,
        makeSectionAccess() as never,
      );
      await expect(
        service.createConsentement({ eleveId: 'x', accord: true }, ECOLE, USER),
      ).rejects.toThrow(NotFoundException);
    });

    it('lève BadRequestException si consentement actif existe déjà', async () => {
      const save = jest.fn();
      const doc = {
        ...eleveBase,
        consentementImage: { accord: true, dateRetrait: null },
        save,
      };
      const model = {
        findById: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(doc) }),
      };
      const service = new ConsentsService(
        model as never,
        makeUpload() as never,
        makeSectionAccess() as never,
      );
      await expect(
        service.createConsentement({ eleveId: '1', accord: true }, ECOLE, USER),
      ).rejects.toThrow(BadRequestException);
    });

    it('crée le consentement avec dateSignature', async () => {
      const save = jest.fn().mockResolvedValue(undefined);
      const doc = { ...eleveBase, consentementImage: null as unknown, save };
      const model = {
        findById: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(doc) }),
      };
      const service = new ConsentsService(
        model as never,
        makeUpload() as never,
        makeSectionAccess() as never,
      );
      await service.createConsentement(
        {
          eleveId: '1',
          accord: true,
          fichierSigneUrl: 'https://example.com/doc.pdf',
        },
        ECOLE,
        USER,
      );
      expect(save).toHaveBeenCalled();
      const c = doc.consentementImage as {
        accord: boolean;
        fichierSigneUrl: string;
      };
      expect(c.accord).toBe(true);
      expect(c.fichierSigneUrl).toBe('https://example.com/doc.pdf');
    });
  });

  describe('revoquerConsentement', () => {
    it('lève NotFoundException si élève inexistant', async () => {
      const model = {
        findById: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      };
      const service = new ConsentsService(
        model as never,
        makeUpload() as never,
        makeSectionAccess() as never,
      );
      await expect(
        service.revoquerConsentement('x', ECOLE, USER),
      ).rejects.toThrow(NotFoundException);
    });

    it('lève BadRequestException si aucun consentement actif', async () => {
      const save = jest.fn();
      const doc = { ...eleveBase, consentementImage: null, save };
      const model = {
        findById: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(doc) }),
      };
      const service = new ConsentsService(
        model as never,
        makeUpload() as never,
        makeSectionAccess() as never,
      );
      await expect(
        service.revoquerConsentement('1', ECOLE, USER),
      ).rejects.toThrow(BadRequestException);
    });

    it('lève BadRequestException si consentement déjà révoqué', async () => {
      const save = jest.fn();
      const doc = {
        ...eleveBase,
        consentementImage: { accord: true, dateRetrait: new Date() },
        save,
      };
      const model = {
        findById: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(doc) }),
      };
      const service = new ConsentsService(
        model as never,
        makeUpload() as never,
        makeSectionAccess() as never,
      );
      await expect(
        service.revoquerConsentement('1', ECOLE, USER),
      ).rejects.toThrow(BadRequestException);
    });

    it('supprime la photo MinIO et révoque le consentement', async () => {
      const save = jest.fn().mockResolvedValue(undefined);
      const upload = makeUpload();
      const doc = {
        ...eleveBase,
        photoMinioPath: 'ecole1/eleve1/photo.jpg' as string | null,
        consentementImage: { accord: true, dateRetrait: null as Date | null },
        save,
      };
      const model = {
        findById: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(doc) }),
      };
      const service = new ConsentsService(
        model as never,
        upload as never,
        makeSectionAccess() as never,
      );

      const result = await service.revoquerConsentement('1', ECOLE, USER);

      expect(upload.deletePhoto).toHaveBeenCalledWith(
        'ecole1/eleve1/photo.jpg',
      );
      expect(doc.photoMinioPath).toBeNull();
      expect(doc.consentementImage.dateRetrait).toBeInstanceOf(Date);
      expect(save).toHaveBeenCalled();
      expect(result.dateRetrait).toBeInstanceOf(Date);
    });

    it('révoque le consentement même si MinIO est indisponible', async () => {
      const save = jest.fn().mockResolvedValue(undefined);
      const upload = makeUpload(true);
      const doc = {
        ...eleveBase,
        photoMinioPath: 'ecole1/eleve1/photo.jpg' as string | null,
        consentementImage: { accord: true, dateRetrait: null as Date | null },
        save,
      };
      const model = {
        findById: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(doc) }),
      };
      const service = new ConsentsService(
        model as never,
        upload as never,
        makeSectionAccess() as never,
      );

      await expect(
        service.revoquerConsentement('1', ECOLE, USER),
      ).resolves.toBeDefined();
      expect(save).toHaveBeenCalled();
    });

    it('révoque sans tenter de supprimer si pas de photo', async () => {
      const save = jest.fn().mockResolvedValue(undefined);
      const upload = makeUpload();
      const doc = {
        ...eleveBase,
        photoMinioPath: null,
        consentementImage: { accord: true, dateRetrait: null as Date | null },
        save,
      };
      const model = {
        findById: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(doc) }),
      };
      const service = new ConsentsService(
        model as never,
        upload as never,
        makeSectionAccess() as never,
      );

      await service.revoquerConsentement('1', ECOLE, USER);
      expect(upload.deletePhoto).not.toHaveBeenCalled();
    });
  });
});
