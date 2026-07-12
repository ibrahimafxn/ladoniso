import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import {
  BadRequestException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { ElevesService } from './eleves.service';
import { Eleve } from './eleve.schema';
import { UploadService } from '../upload/upload.service';
import { SectionAccessService } from '../sections/section-access.service';
import { EleveAccessService } from './eleve-access.service';
import { Role } from '../common/enums/roles.enum';

const mockEleveId = new Types.ObjectId().toString();
const mockEcoleId = new Types.ObjectId().toString();
const mockUserId = new Types.ObjectId().toString();

const mockEleve = {
  _id: mockEleveId,
  ecoleId: { toString: () => mockEcoleId },
  prenom: 'Aminata',
  nom: 'Diallo',
  dateNaissance: new Date('2021-01-01'),
  actif: true,
  parentIds: [],
  photoMinioPath: null,
};

const mockUploadService = {
  getSignedUrl: jest.fn().mockResolvedValue('https://minio/signed-url'),
  uploadFile: jest.fn().mockResolvedValue(undefined),
  deletePhoto: jest.fn().mockResolvedValue(undefined),
};

const mockSectionAccess = {
  getSectionIdsForUser: jest.fn().mockResolvedValue(null), // null = pas de restriction
};

const mockEleveAccess = {
  assertScopedAccess: jest.fn().mockResolvedValue(undefined),
};

let mockEleveModel: Record<string, jest.Mock>;

describe('ElevesService', () => {
  let service: ElevesService;

  beforeEach(async () => {
    mockEleveModel = {
      find: jest.fn(),
      findById: jest.fn(),
      findByIdAndUpdate: jest.fn(),
      save: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ElevesService,
        { provide: getModelToken(Eleve.name), useValue: mockEleveModel },
        { provide: UploadService, useValue: mockUploadService },
        { provide: SectionAccessService, useValue: mockSectionAccess },
        { provide: EleveAccessService, useValue: mockEleveAccess },
      ],
    }).compile();

    service = module.get<ElevesService>(ElevesService);
    jest.clearAllMocks();
    mockEleveModel.find.mockReturnValue({ lean: () => ({ exec: () => [] }) });
    mockSectionAccess.getSectionIdsForUser.mockResolvedValue(null);
    mockEleveAccess.assertScopedAccess.mockResolvedValue(undefined);
  });

  // ── findAll ───────────────────────────────────────────────────────────────

  describe('findAll', () => {
    it('retourne tous les élèves actifs pour DIRECTEUR', async () => {
      mockEleveModel.find.mockReturnValue({
        lean: () => ({ exec: () => [mockEleve] }),
      });
      const result = await service.findAll(
        { userId: mockUserId, roles: [Role.DIRECTEUR] },
        mockEcoleId,
      );
      expect(result).toHaveLength(1);
      expect(result[0].prenom).toBe('Aminata');
    });

    it("retourne l'URL signée quand un élève a une photo", async () => {
      const eleveWithPhoto = {
        ...mockEleve,
        photoMinioPath: 'ecole/eleve/photo.jpg',
      };
      mockEleveModel.find.mockReturnValue({
        lean: () => ({ exec: () => [eleveWithPhoto] }),
      });
      const result = await service.findAll(
        { userId: mockUserId, roles: [Role.DIRECTEUR] },
        mockEcoleId,
      );
      expect(result[0].photoUrl).toBe('https://minio/signed-url');
    });

    it('filtre par parentIds pour PARENT', async () => {
      mockEleveModel.find.mockReturnValue({ lean: () => ({ exec: () => [] }) });
      await service.findAll(
        { userId: mockUserId, roles: [Role.PARENT] },
        mockEcoleId,
      );
      expect(mockEleveModel.find).toHaveBeenCalledWith(
        expect.objectContaining({ parentIds: expect.any(Types.ObjectId) }),
      );
    });

    it('retourne [] si enseignant sans section', async () => {
      mockSectionAccess.getSectionIdsForUser.mockResolvedValue([]); // aucune section
      const result = await service.findAll(
        { userId: mockUserId, roles: [Role.ENSEIGNANT] },
        mockEcoleId,
      );
      // Le filtre $in: [] retourne 0 résultats — le find est quand même appelé
      expect(mockEleveModel.find).toHaveBeenCalledWith(
        expect.objectContaining({ sectionId: { $in: [] } }),
      );
      // résultat vide (mock par défaut retourne [])
      expect(Array.isArray(result)).toBe(true);
    });
  });

  // ── findOne ───────────────────────────────────────────────────────────────

  describe('findOne', () => {
    it('retourne un élève pour DIRECTEUR', async () => {
      mockEleveModel.findById.mockReturnValue({
        lean: () => ({ exec: () => mockEleve }),
      });
      const result = await service.findOne(mockEleveId, {
        userId: mockUserId,
        roles: [Role.DIRECTEUR],
      });
      expect(result.prenom).toBe('Aminata');
    });

    it('lève NotFoundException si élève inexistant', async () => {
      mockEleveModel.findById.mockReturnValue({
        lean: () => ({ exec: () => null }),
      });
      await expect(
        service.findOne(mockEleveId, {
          userId: mockUserId,
          roles: [Role.DIRECTEUR],
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('lève ForbiddenException si PARENT accède à un enfant non lié', async () => {
      const otherParentId = new Types.ObjectId();
      mockEleveAccess.assertScopedAccess.mockRejectedValue(
        new ForbiddenException('Accès refusé à cet élève'),
      );
      mockEleveModel.findById.mockReturnValue({
        lean: () => ({
          exec: () => ({ ...mockEleve, parentIds: [otherParentId] }),
        }),
      });
      await expect(
        service.findOne(mockEleveId, {
          userId: mockUserId,
          roles: [Role.PARENT],
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  // ── create ────────────────────────────────────────────────────────────────

  describe('create', () => {
    const setupModelConstructor = (svc: ElevesService, saveResult: unknown) => {
      const mockDocInstance = { save: jest.fn().mockResolvedValue(saveResult) };
      const ModelConstructor = jest
        .fn()
        .mockImplementation(() => mockDocInstance);
      Object.assign(ModelConstructor, mockEleveModel);
      (svc as unknown as { eleveModel: unknown }).eleveModel = ModelConstructor;
    };

    it('crée un élève sans sectionId', async () => {
      const saveResult = { _id: 'new-id', prenom: 'Fatoumata' };
      setupModelConstructor(service, saveResult);
      const result = await service.create({
        ecoleId: mockEcoleId,
        prenom: 'Fatoumata',
        nom: 'Keita',
        dateNaissance: '2021-01-01',
      });
      expect(result.prenom).toBe('Fatoumata');
    });

    it('crée un élève avec sectionId', async () => {
      const sectionId = new Types.ObjectId().toString();
      const saveResult = { _id: 'new-id', prenom: 'Ibrahima', sectionId };
      setupModelConstructor(service, saveResult);
      const result = await service.create({
        ecoleId: mockEcoleId,
        prenom: 'Ibrahima',
        nom: 'Coulibaly',
        dateNaissance: '2021-01-01',
        sectionId,
      });
      expect(result.prenom).toBe('Ibrahima');
    });
  });

  // ── update ────────────────────────────────────────────────────────────────

  describe('update', () => {
    it("retourne l'élève mis à jour", async () => {
      const updated = { ...mockEleve, prenom: 'Nouveau' };
      mockEleveModel.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(mockEleve),
      });
      mockEleveModel.findByIdAndUpdate.mockReturnValue({
        lean: () => ({ exec: () => updated }),
      });
      const result = await service.update(
        mockEleveId,
        { prenom: 'Nouveau' },
        mockEcoleId,
        { userId: mockUserId, roles: [Role.DIRECTEUR] },
      );
      expect(result.prenom).toBe('Nouveau');
    });

    it('lève NotFoundException si élève inexistant', async () => {
      mockEleveModel.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(null),
      });
      await expect(
        service.update(mockEleveId, {}, mockEcoleId, {
          userId: mockUserId,
          roles: [Role.DIRECTEUR],
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('lève ForbiddenException si ecoleId ne correspond pas', async () => {
      const autreEcole = new Types.ObjectId().toString();
      mockEleveAccess.assertScopedAccess.mockRejectedValue(
        new ForbiddenException('Élève hors périmètre école'),
      );
      mockEleveModel.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({
          ...mockEleve,
          ecoleId: { toString: () => autreEcole },
        }),
      });
      await expect(
        service.update(mockEleveId, {}, mockEcoleId, {
          userId: mockUserId,
          roles: [Role.DIRECTEUR],
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  // ── archive ───────────────────────────────────────────────────────────────

  describe('archive', () => {
    it("archive l'élève (actif = false)", async () => {
      const archived = { ...mockEleve, actif: false };
      mockEleveModel.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(mockEleve),
      });
      mockEleveModel.findByIdAndUpdate.mockReturnValue({
        lean: () => ({ exec: () => archived }),
      });
      const result = await service.archive(mockEleveId, mockEcoleId);
      expect(result.actif).toBe(false);
    });

    it('lève NotFoundException si élève inexistant', async () => {
      mockEleveModel.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(null),
      });
      await expect(service.archive(mockEleveId, mockEcoleId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ── uploadPhotoEleve ─────────────────────────────────────────────────────

  describe('uploadPhotoEleve', () => {
    const photoFile = {
      buffer: Buffer.from('photo'),
      mimetype: 'image/jpeg',
    } as Express.Multer.File;

    it('remplace la photo si le consentement image est actif', async () => {
      const doc = {
        ...mockEleve,
        consentementImage: { accord: true, dateRetrait: null },
        photoMinioPath: 'old/photo.jpeg',
        save: jest.fn().mockResolvedValue(undefined),
        toObject: jest.fn(function (this: Record<string, unknown>) {
          return { ...this };
        }),
      };
      mockEleveModel.findById.mockReturnValue({ exec: () => doc });

      const result = await service.uploadPhotoEleve(
        mockEleveId,
        photoFile,
        mockEcoleId,
        { userId: mockUserId, roles: [Role.DIRECTEUR] },
      );

      expect(mockUploadService.deletePhoto).toHaveBeenCalledWith(
        'old/photo.jpeg',
      );
      expect(mockUploadService.uploadFile).toHaveBeenCalledWith(
        expect.stringMatching(
          new RegExp(`${mockEcoleId}/eleves/${mockEleveId}/profil-\\d+\\.jpeg`),
        ),
        photoFile.buffer,
        'image/jpeg',
      );
      expect(doc.save).toHaveBeenCalled();
      expect(result.photoUrl).toBe('https://minio/signed-url');
    });

    it('refuse la photo sans consentement image actif', async () => {
      const doc = {
        ...mockEleve,
        consentementImage: null,
        save: jest.fn(),
      };
      mockEleveModel.findById.mockReturnValue({ exec: () => doc });

      await expect(
        service.uploadPhotoEleve(mockEleveId, photoFile, mockEcoleId, {
          userId: mockUserId,
          roles: [Role.DIRECTEUR],
        }),
      ).rejects.toThrow(BadRequestException);

      expect(mockUploadService.uploadFile).not.toHaveBeenCalled();
    });
  });
});
