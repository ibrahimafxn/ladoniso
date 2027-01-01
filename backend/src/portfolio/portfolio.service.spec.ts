import {
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PortfolioService } from './portfolio.service';
import { TypeFichier } from './portfolio-item.schema';
import { Types } from 'mongoose';

const ELEVE_ID = new Types.ObjectId().toString();
const ECOLE_ID = new Types.ObjectId().toString();
const USER = { userId: 'user-1', roles: ['DIRECTEUR'] };

function makeUpload(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    uploadFile: jest.fn().mockResolvedValue('portfolio/path.jpg'),
    deletePhoto: jest.fn().mockResolvedValue(undefined),
    getSignedUrl: jest.fn().mockResolvedValue('https://signed.url'),
    ...overrides,
  };
}

function makeModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    find: jest.fn().mockReturnValue({
      lean: () => ({ exec: jest.fn().mockResolvedValue([]) }),
    }),
    create: jest.fn().mockResolvedValue({ _id: 'new-id', titre: 'Test' }),
    findById: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
    findByIdAndDelete: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
    ...overrides,
  };
}

function makeEleveModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    findById: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({
        _id: ELEVE_ID,
        ecoleId: new Types.ObjectId(ECOLE_ID),
        parentIds: [],
      }),
    }),
    ...overrides,
  };
}

function makeSectionAccess() {
  return { getSectionIdsForUser: jest.fn().mockResolvedValue(null) };
}

const fakeFile = (mimetype = 'image/jpeg'): Express.Multer.File => ({
  fieldname: 'fichier',
  originalname: 'test.jpg',
  encoding: '7bit',
  mimetype,
  size: 100,
  buffer: Buffer.from('fake'),
  destination: '',
  filename: '',
  path: '',
  stream: null as never,
});

/**
 * Registre des consentements — droit à l'image. Par défaut il AUTORISE :
 * ces tests portent sur le journal de vie, pas sur le consentement. Le
 * refus est éprouvé par un test dédié.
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
  };
}

describe('PortfolioService', () => {
  describe('findByEleve', () => {
    it('masque images et vidéos retirées avant signature mais conserve les documents', async () => {
      const docs = ['image','video','document','audio'].map(typeFichier => ({ typeFichier, minioPath: typeFichier }));
      const model=makeModel({find:jest.fn().mockReturnValue({lean:()=>({exec:async()=>docs})})});
      const upload=makeUpload();
      const service=new PortfolioService(model as never,makeEleveModel() as never,upload as never,
        makeSectionAccess() as never,makeConsentements(false) as never);
      const result=await service.findByEleve(ELEVE_ID,ECOLE_ID,USER);
      expect(result.map(item=>item.typeFichier)).toEqual(['document','audio']);
      expect(upload.getSignedUrl).toHaveBeenCalledTimes(2);
    });

    it("retourne les items d'un élève", async () => {
      const docs = [{ titre: 'Dessin', typeFichier: TypeFichier.IMAGE }];
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          lean: () => ({ exec: jest.fn().mockResolvedValue(docs) }),
        }),
      });
      const service = new PortfolioService(
        model as never,
        makeEleveModel() as never,
        makeUpload() as never,
        makeSectionAccess() as never,
        makeConsentements() as never,
      );
      const result = await service.findByEleve(ELEVE_ID, ECOLE_ID, USER);
      expect(result).toHaveLength(1);
    });
  });

  describe('addItem', () => {
    it('rejette les types MIME non autorisés', async () => {
      const service = new PortfolioService(
        makeModel() as never,
        makeEleveModel() as never,
        makeUpload() as never,
        makeSectionAccess() as never,
        makeConsentements() as never,
      );
      await expect(
        service.addItem(
          {
            eleveId: ELEVE_ID,
            ecoleId: ECOLE_ID,
            titre: 'Test',
            typeFichier: TypeFichier.DOCUMENT,
          },
          fakeFile('application/exe'),
          USER,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it("upload et crée l'item pour un MIME autorisé", async () => {
      const upload = makeUpload();
      const model = makeModel({
        create: jest.fn().mockResolvedValue({ _id: 'new', titre: 'Dessin' }),
      });
      const service = new PortfolioService(
        model as never,
        makeEleveModel() as never,
        upload as never,
        makeSectionAccess() as never,
        makeConsentements() as never,
      );
      const result = await service.addItem(
        {
          eleveId: ELEVE_ID,
          ecoleId: ECOLE_ID,
          titre: 'Dessin',
          typeFichier: TypeFichier.IMAGE,
        },
        fakeFile('image/jpeg'),
        USER,
      );
      expect(upload.uploadFile).toHaveBeenCalled();
      expect(result.titre).toBe('Dessin');
    });

    it('refuse une image sans droit à l’image actif', async () => {
      const upload = makeUpload();
      const service = new PortfolioService(
        makeModel() as never,
        makeEleveModel() as never,
        upload as never,
        makeSectionAccess() as never,
        makeConsentements(false) as never,
      );

      await expect(
        service.addItem(
          {
            eleveId: ELEVE_ID,
            ecoleId: ECOLE_ID,
            titre: 'Photo de la sortie',
            typeFichier: TypeFichier.IMAGE,
          },
          fakeFile('image/jpeg'),
          USER,
        ),
      ).rejects.toThrow(ForbiddenException);

      // Le refus précède le téléversement : sinon l'image resterait sur le
      // serveur d'objets alors que la famille n'a pas consenti.
      expect(upload.uploadFile).not.toHaveBeenCalled();
    });

    it('n’exige pas le droit à l’image pour un document non visuel', async () => {
      const consentements = makeConsentements(false);
      const service = new PortfolioService(
        makeModel({
          create: jest.fn().mockResolvedValue({ _id: 'new', titre: 'Bilan' }),
        }) as never,
        makeEleveModel() as never,
        makeUpload() as never,
        makeSectionAccess() as never,
        consentements as never,
      );

      // Un PDF de bilan ne publie pas l'image de l'enfant : le bloquer
      // priverait la famille d'un document qui la concerne.
      await expect(
        service.addItem(
          {
            eleveId: ELEVE_ID,
            ecoleId: ECOLE_ID,
            titre: 'Bilan',
            typeFichier: TypeFichier.DOCUMENT,
          },
          fakeFile('application/pdf'),
          USER,
        ),
      ).resolves.toBeDefined();
      expect(
        consentements.assertPublicationImageAutorisee,
      ).not.toHaveBeenCalled();
    });

    it('accepte les PDF', async () => {
      const service = new PortfolioService(
        makeModel() as never,
        makeEleveModel() as never,
        makeUpload() as never,
        makeSectionAccess() as never,
        makeConsentements() as never,
      );
      await expect(
        service.addItem(
          {
            eleveId: ELEVE_ID,
            ecoleId: ECOLE_ID,
            titre: 'Rapport',
            typeFichier: TypeFichier.DOCUMENT,
          },
          fakeFile('application/pdf'),
          USER,
        ),
      ).resolves.toBeDefined();
    });
  });

  describe('deleteItem', () => {
    it('lève NotFoundException si item inexistant', async () => {
      const service = new PortfolioService(
        makeModel() as never,
        makeEleveModel() as never,
        makeUpload() as never,
        makeSectionAccess() as never,
        makeConsentements() as never,
      );
      await expect(
        service.deleteItem('nonexistent', ECOLE_ID, USER),
      ).rejects.toThrow(NotFoundException);
    });

    it("supprime le fichier MinIO et l'item", async () => {
      const upload = makeUpload();
      const doc = {
        _id: '1',
        ecoleId: new Types.ObjectId(ECOLE_ID),
        eleveId: new Types.ObjectId(ELEVE_ID),
        minioPath: 'portfolio/test.jpg',
      };
      const model = makeModel({
        findById: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(doc) }),
        findByIdAndDelete: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(doc) }),
      });
      const service = new PortfolioService(
        model as never,
        makeEleveModel() as never,
        upload as never,
        makeSectionAccess() as never,
        makeConsentements() as never,
      );
      const result = await service.deleteItem('1', ECOLE_ID, USER);
      expect(upload.deletePhoto).toHaveBeenCalledWith('portfolio/test.jpg');
      expect(result.message).toBe('Fichier supprimé');
    });

    it("supprime l'item même si MinIO échoue", async () => {
      const upload = makeUpload({
        deletePhoto: jest.fn().mockRejectedValue(new Error('MinIO down')),
      });
      const doc = {
        _id: '1',
        ecoleId: new Types.ObjectId(ECOLE_ID),
        eleveId: new Types.ObjectId(ELEVE_ID),
        minioPath: 'portfolio/test.jpg',
      };
      const model = makeModel({
        findById: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(doc) }),
        findByIdAndDelete: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(doc) }),
      });
      const service = new PortfolioService(
        model as never,
        makeEleveModel() as never,
        upload as never,
        makeSectionAccess() as never,
        makeConsentements() as never,
      );
      await expect(service.deleteItem('1', ECOLE_ID, USER)).resolves.toEqual({
        message: 'Fichier supprimé',
      });
    });
  });

  describe('contrôles d’accès', () => {
    it('rejette si l’élève n’existe pas', async () => {
      const service = new PortfolioService(
        makeModel() as never,
        makeEleveModel({
          findById: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue(null),
          }),
        }) as never,
        makeUpload() as never,
        makeSectionAccess() as never,
        makeConsentements() as never,
      );

      await expect(
        service.addItem(
          {
            eleveId: ELEVE_ID,
            ecoleId: ECOLE_ID,
            titre: 'Test',
            typeFichier: TypeFichier.IMAGE,
          },
          fakeFile('image/jpeg'),
          USER,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejette si l’élève n’appartient pas à l’école', async () => {
      const service = new PortfolioService(
        makeModel() as never,
        makeEleveModel({
          findById: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue({
              _id: ELEVE_ID,
              ecoleId: new Types.ObjectId().toHexString(),
              parentIds: [],
            }),
          }),
        }) as never,
        makeUpload() as never,
        makeSectionAccess() as never,
        makeConsentements() as never,
      );

      await expect(
        service.addItem(
          {
            eleveId: ELEVE_ID,
            ecoleId: ECOLE_ID,
            titre: 'Test',
            typeFichier: TypeFichier.IMAGE,
          },
          fakeFile('image/jpeg'),
          USER,
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
