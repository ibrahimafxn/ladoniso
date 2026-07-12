import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { FamilleService } from './famille.service';
import { CryptoService } from '../crypto/crypto.service';
import { ConfigService } from '@nestjs/config';
import { TypeResponsable } from '../eleves/eleve.schema';

const VALID_KEY = 'a'.repeat(64);

function makeCrypto(): CryptoService {
  const cfg = {
    getOrThrow: jest.fn().mockReturnValue(VALID_KEY),
  } as unknown as ConfigService;
  return new CryptoService(cfg);
}

const baseResponsable = {
  type: TypeResponsable.MERE,
  prenom: 'Fatoumata',
  nom: 'Diallo',
  telephone: '+223600000000',
  email: 'fatoumata@example.com',
  autoriteParentale: true,
};

const mockEleveAccess = {
  assertCanAccessEleve: jest.fn().mockResolvedValue(undefined),
};

describe('FamilleService', () => {
  let crypto: CryptoService;

  beforeEach(() => {
    crypto = makeCrypto();
    mockEleveAccess.assertCanAccessEleve.mockResolvedValue(undefined);
  });

  describe('getFamille', () => {
    it('lève NotFoundException si élève inexistant', async () => {
      const model = {
        findById: jest.fn().mockReturnValue({
          lean: () => ({ exec: jest.fn().mockResolvedValue(null) }),
        }),
      };
      const service = new FamilleService(
        model as never,
        {} as never,
        crypto,
        {} as never,
        mockEleveAccess as never,
      );
      await expect(service.getFamille('x')).rejects.toThrow(NotFoundException);
    });

    it('retourne un tableau vide si aucun responsable', async () => {
      const doc = { _id: '1', responsablesLegaux: [] };
      const model = {
        findById: jest.fn().mockReturnValue({
          lean: () => ({ exec: jest.fn().mockResolvedValue(doc) }),
        }),
      };
      const service = new FamilleService(
        model as never,
        {} as never,
        crypto,
        {} as never,
        mockEleveAccess as never,
      );
      await expect(service.getFamille('1')).resolves.toEqual([]);
    });

    it('déchiffre la situationFamiliale', async () => {
      const situation = crypto.encrypt('divorcés');
      const doc = {
        _id: '1',
        responsablesLegaux: [
          { ...baseResponsable, situationFamiliale: situation },
        ],
      };
      const model = {
        findById: jest.fn().mockReturnValue({
          lean: () => ({ exec: jest.fn().mockResolvedValue(doc) }),
        }),
      };
      const service = new FamilleService(
        model as never,
        {} as never,
        crypto,
        {} as never,
        mockEleveAccess as never,
      );
      const result = await service.getFamille('1');
      expect(result[0].situationFamiliale).toBe('divorcés');
    });

    it('retourne null pour situationFamiliale absente', async () => {
      const doc = {
        _id: '1',
        responsablesLegaux: [{ ...baseResponsable, situationFamiliale: null }],
      };
      const model = {
        findById: jest.fn().mockReturnValue({
          lean: () => ({ exec: jest.fn().mockResolvedValue(doc) }),
        }),
      };
      const service = new FamilleService(
        model as never,
        {} as never,
        crypto,
        {} as never,
        mockEleveAccess as never,
      );
      const result = await service.getFamille('1');
      expect(result[0].situationFamiliale).toBeNull();
    });
  });

  describe('updateFamille', () => {
    it('lève NotFoundException si élève inexistant', async () => {
      const model = {
        findById: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      };
      const service = new FamilleService(
        model as never,
        {} as never,
        crypto,
        {} as never,
        mockEleveAccess as never,
      );
      await expect(
        service.updateFamille('x', { responsablesLegaux: [] }),
      ).rejects.toThrow(NotFoundException);
    });

    it('chiffre la situationFamiliale avant sauvegarde', async () => {
      const save = jest.fn().mockResolvedValue(undefined);
      const eleveDoc = { _id: '1', responsablesLegaux: [] as unknown[], save };
      const model = {
        findById: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(eleveDoc) }),
      };
      const service = new FamilleService(
        model as never,
        {} as never,
        crypto,
        {} as never,
        mockEleveAccess as never,
      );

      await service.updateFamille('1', {
        responsablesLegaux: [
          { ...baseResponsable, situationFamiliale: 'mariés' },
        ],
      });

      expect(save).toHaveBeenCalled();
      const stored = eleveDoc.responsablesLegaux[0] as {
        situationFamiliale: string;
      };
      expect(stored.situationFamiliale).not.toBe('mariés');
      expect(crypto.decrypt(stored.situationFamiliale)).toBe('mariés');
    });

    it('retourne les données déchiffrées après update', async () => {
      const save = jest.fn().mockResolvedValue(undefined);
      const eleveDoc = { _id: '1', responsablesLegaux: [] as unknown[], save };
      const model = {
        findById: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(eleveDoc) }),
      };
      const service = new FamilleService(
        model as never,
        {} as never,
        crypto,
        {} as never,
        mockEleveAccess as never,
      );

      const result = await service.updateFamille('1', {
        responsablesLegaux: [
          { ...baseResponsable, situationFamiliale: 'mariés' },
        ],
      });

      expect(result[0].situationFamiliale).toBe('mariés');
      expect(result[0].prenom).toBe('Fatoumata');
    });

    it('stocke null pour situationFamiliale absente', async () => {
      const save = jest.fn().mockResolvedValue(undefined);
      const eleveDoc = { _id: '1', responsablesLegaux: [] as unknown[], save };
      const model = {
        findById: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(eleveDoc) }),
      };
      const service = new FamilleService(
        model as never,
        {} as never,
        crypto,
        {} as never,
        mockEleveAccess as never,
      );

      await service.updateFamille('1', {
        responsablesLegaux: [{ ...baseResponsable }],
      });

      const stored = eleveDoc.responsablesLegaux[0] as {
        situationFamiliale: null;
      };
      expect(stored.situationFamiliale).toBeNull();
    });
  });

  describe('getParents', () => {
    it('lève NotFoundException si élève introuvable', async () => {
      const eleveModel = {
        findById: jest.fn().mockReturnValue({
          lean: () => ({ exec: jest.fn().mockResolvedValue(null) }),
        }),
      } as any;
      const service = new FamilleService(
        eleveModel,
        {} as any,
        crypto,
        {} as any,
        mockEleveAccess as any,
      );

      await expect(service.getParents('x')).rejects.toThrow(NotFoundException);
    });

    it('retourne les parents liés à l’élève', async () => {
      const parentId = new Types.ObjectId();
      const eleveModel = {
        findById: jest.fn().mockReturnValue({
          lean: () =>
            ({
              exec: jest.fn().mockResolvedValue({ parentIds: [parentId] }),
            }) as any,
        }),
      } as any;
      const userModel = {
        find: jest.fn().mockReturnValue({
          select: () => ({
            lean: () => ({
              exec: () =>
                Promise.resolve([{ _id: parentId, email: 'p@example.com' }]),
            }),
          }),
        }),
      } as any;
      const service = new FamilleService(
        eleveModel,
        userModel,
        crypto,
        {} as any,
        mockEleveAccess as any,
      );

      await expect(service.getParents('1')).resolves.toEqual([
        { _id: parentId, email: 'p@example.com' },
      ]);
    });
  });

  describe('createParent', () => {
    it('lie un compte parent existant s’il n’est pas encore lié', async () => {
      const uid = new Types.ObjectId();
      const eleveDoc = { _id: '1', parentIds: [] as any[], save: jest.fn() };
      const eleveModel = {
        findById: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(eleveDoc) }),
      } as any;
      const userModel = {
        findOne: jest.fn().mockResolvedValue({
          _id: uid,
          email: 'p@example.com',
          nom: 'P',
          prenom: 'Parent',
          ecoleId: 'ecole',
        }),
      } as any;
      const service = new FamilleService(
        eleveModel,
        userModel,
        crypto,
        {} as any,
        mockEleveAccess as any,
      );

      const result = await service.createParent(
        '1',
        { email: 'p@example.com' } as any,
        'ecole',
      );

      expect(result).toMatchObject({
        linked: true,
        userId: uid.toString(),
        email: 'p@example.com',
      });
      expect(eleveDoc.parentIds).toContain(uid);
      expect(eleveDoc.save).toHaveBeenCalled();
    });

    it('lève ConflictException si création d’un nouveau parent sans mot de passe', async () => {
      const eleveModel = {
        findById: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue({
            _id: '1',
            parentIds: [] as any[],
            save: jest.fn(),
          }),
        }),
      } as any;
      const userModel = {
        findOne: jest.fn().mockResolvedValue(null),
      } as any;
      const service = new FamilleService(
        eleveModel,
        userModel,
        crypto,
        {} as any,
        mockEleveAccess as any,
      );

      await expect(
        service.createParent('1', { email: 'new@example.com' } as any, 'ecole'),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('uploadUserPhoto', () => {
    it('lève NotFoundException si l’utilisateur est introuvable', async () => {
      const userModel = {
        findById: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      } as any;
      const service = new FamilleService(
        {} as any,
        userModel,
        crypto,
        {} as any,
        mockEleveAccess as any,
      );

      await expect(
        service.uploadUserPhoto('u1', 'ecole', Buffer.from('x'), 'image/jpeg'),
      ).rejects.toThrow(NotFoundException);
    });

    it('lève ForbiddenException si l’utilisateur appartient à une autre école', async () => {
      const user = { _id: 'u1', ecoleId: 'other', save: jest.fn() };
      const userModel = {
        findById: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(user) }),
      } as any;
      const service = new FamilleService(
        {} as any,
        userModel,
        crypto,
        {} as any,
        mockEleveAccess as any,
      );

      await expect(
        service.uploadUserPhoto('u1', 'ecole', Buffer.from('x'), 'image/png'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('upload la photo et retourne l’URL signée', async () => {
      const save = jest.fn().mockResolvedValue(undefined);
      const user = { _id: 'u1', ecoleId: 'ecole', photoMinioPath: null, save };
      const userModel = {
        findById: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(user) }),
      } as any;
      const uploadService = {
        uploadFile: jest.fn().mockResolvedValue(undefined),
        getSignedUrl: jest.fn().mockResolvedValue('https://signed.url'),
      } as any;
      const service = new FamilleService(
        {} as any,
        userModel,
        crypto,
        uploadService,
        mockEleveAccess as any,
      );

      const result = await service.uploadUserPhoto(
        'u1',
        'ecole',
        Buffer.from('x'),
        'image/jpeg',
      );

      expect(uploadService.uploadFile).toHaveBeenCalledWith(
        'users/ecole/u1/photo.jpeg',
        expect.any(Buffer),
        'image/jpeg',
      );
      expect(uploadService.getSignedUrl).toHaveBeenCalledWith(
        'users/ecole/u1/photo.jpeg',
      );
      expect(result).toEqual({ photoUrl: 'https://signed.url' });
      expect(save).toHaveBeenCalled();
    });
  });

  describe('unlinkParent', () => {
    it('supprime le parent des parentIds de l’élève', async () => {
      const parentId = new Types.ObjectId();
      const eleveDoc = {
        _id: '1',
        parentIds: [parentId, new Types.ObjectId()],
        save: jest.fn().mockResolvedValue(undefined),
      };
      const eleveModel = {
        findById: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(eleveDoc) }),
      } as any;
      const service = new FamilleService(
        eleveModel,
        {} as any,
        crypto,
        {} as any,
        mockEleveAccess as any,
      );

      const result = await service.unlinkParent('1', parentId.toHexString());

      expect(eleveDoc.parentIds).toHaveLength(1);
      expect(result).toEqual({ message: 'Compte parent délié.' });
      expect(eleveDoc.save).toHaveBeenCalled();
    });
  });
});
