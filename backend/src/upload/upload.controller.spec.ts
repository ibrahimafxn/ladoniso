import { Test, TestingModule } from '@nestjs/testing';
import { UploadController, photoFileFilter } from './upload.controller';
import { UploadService } from './upload.service';
import { ElevesService } from '../eleves/eleves.service';
import { EleveAccessService } from '../eleves/eleve-access.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { getModelToken } from '@nestjs/mongoose';
import { Eleve } from '../eleves/eleve.schema';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Types } from 'mongoose';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

const mockUploadService = {
  uploadPhoto: jest.fn(),
  getSignedUrl: jest.fn(),
};

const mockElevesService = {};

const mockEcoleId = new Types.ObjectId().toString();
const mockEleveDoc = {
  _id: new Types.ObjectId().toString(),
  ecoleId: new Types.ObjectId(mockEcoleId),
  prenom: 'Test',
};

const mockEleveModel = {
  findById: jest.fn(),
  findByIdAndUpdate: jest.fn(),
};

/**
 * Contrôle de périmètre élève. Réel dans l'application ; ici on le pilote pour
 * vérifier que le contrôleur l'invoque BIEN et respecte son refus.
 */
const mockEleveAccess = {
  assertCanAccessEleve: jest.fn(),
};

/** Requête authentifiée d'un enseignant de l'école `mockEcoleId`. */
function reqEnseignant(ecoleId: string = mockEcoleId): AuthRequest {
  return {
    user: {
      userId: new Types.ObjectId().toString(),
      roles: ['ENSEIGNANT'],
      ecoleId,
    },
    headers: {},
  } as AuthRequest;
}

describe('UploadController', () => {
  let controller: UploadController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UploadController],
      providers: [
        { provide: UploadService, useValue: mockUploadService },
        { provide: ElevesService, useValue: mockElevesService },
        { provide: getModelToken(Eleve.name), useValue: mockEleveModel },
        { provide: EleveAccessService, useValue: mockEleveAccess },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<UploadController>(UploadController);
    jest.clearAllMocks();
    mockEleveAccess.assertCanAccessEleve.mockResolvedValue(undefined);
  });

  describe('photoFileFilter', () => {
    it('accepte les images JPEG, PNG, WebP', () => {
      const cb = jest.fn();
      ['image/jpeg', 'image/png', 'image/webp'].forEach((mimetype) => {
        photoFileFilter(null, { mimetype }, cb);
        expect(cb).toHaveBeenLastCalledWith(null, true);
      });
    });

    it('rejette les types non autorisés', () => {
      const cb = jest.fn();
      photoFileFilter(null, { mimetype: 'application/pdf' }, cb);
      expect(cb).toHaveBeenCalledWith(expect.any(BadRequestException), false);
    });
  });

  describe('uploadPhoto', () => {
    const mockFile: Express.Multer.File = {
      fieldname: 'photo',
      originalname: 'photo.jpg',
      encoding: '7bit',
      mimetype: 'image/jpeg',
      buffer: Buffer.from('fake-image'),
      size: 10,
      stream: null as unknown as NodeJS.ReadableStream,
      destination: '',
      filename: '',
      path: '',
    };

    it("upload une photo et retourne l'URL signée", async () => {
      mockEleveModel.findById.mockReturnValue({
        exec: () => Promise.resolve(mockEleveDoc),
      });
      mockUploadService.uploadPhoto.mockResolvedValueOnce(
        'ecole1/eleve1/photo.jpeg',
      );
      mockEleveModel.findByIdAndUpdate.mockReturnValue({
        exec: () => Promise.resolve({}),
      });
      mockUploadService.getSignedUrl.mockResolvedValueOnce(
        'https://minio/signed-url',
      );

      const result = await controller.uploadPhoto(
        mockEleveDoc._id,
        mockFile,
        reqEnseignant(),
      );
      expect(result).toEqual({ photoUrl: 'https://minio/signed-url' });
    });

    it('lève BadRequestException si aucun fichier', async () => {
      await expect(
        controller.uploadPhoto(
          'id1',
          null as unknown as Express.Multer.File,
          reqEnseignant(),
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('lève BadRequestException si élève introuvable', async () => {
      mockEleveModel.findById.mockReturnValue({
        exec: () => Promise.resolve(null),
      });
      await expect(
        controller.uploadPhoto('id1', mockFile, reqEnseignant()),
      ).rejects.toThrow(BadRequestException);
    });

    /**
     * DURCISSEMENT CROSS-TENANT.
     *
     * `POST /api/v1/eleves/:id/photo` est clé par l'identifiant de l'élève : le
     * TenantGuard n'y voit aucune école et laisse passer. Aucun contrôle de
     * périmètre n'existait — un ENSEIGNANT pouvait écraser la photo de n'importe
     * quel élève de n'importe quel établissement.
     */
    describe('cloisonnement multi-tenant (SEC)', () => {
      it("vérifie le périmètre de l'élève AVANT tout téléversement", async () => {
        mockEleveModel.findById.mockReturnValue({
          exec: () => Promise.resolve(mockEleveDoc),
        });
        mockUploadService.uploadPhoto.mockResolvedValueOnce('p.jpeg');
        mockEleveModel.findByIdAndUpdate.mockReturnValue({
          exec: () => Promise.resolve({}),
        });
        mockUploadService.getSignedUrl.mockResolvedValueOnce('https://x');

        const req = reqEnseignant();
        await controller.uploadPhoto(mockEleveDoc._id, mockFile, req);

        expect(mockEleveAccess.assertCanAccessEleve).toHaveBeenCalledWith(
          mockEleveDoc._id,
          { userId: req.user.userId, roles: ['ENSEIGNANT'] },
          mockEcoleId,
        );
      });

      it("REFUSE l'upload sur un élève d'une AUTRE école, sans rien écrire", async () => {
        mockEleveAccess.assertCanAccessEleve.mockRejectedValueOnce(
          new ForbiddenException('Accès refusé : école non autorisée'),
        );

        await expect(
          controller.uploadPhoto(
            mockEleveDoc._id,
            mockFile,
            reqEnseignant(new Types.ObjectId().toString()), // autre école
          ),
        ).rejects.toThrow(ForbiddenException);

        // Le refus doit précéder TOUTE écriture (stockage objet + base).
        expect(mockUploadService.uploadPhoto).not.toHaveBeenCalled();
        expect(mockEleveModel.findByIdAndUpdate).not.toHaveBeenCalled();
      });
    });
  });
});
