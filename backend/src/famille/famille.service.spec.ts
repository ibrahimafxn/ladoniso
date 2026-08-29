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
import { Role } from '../common/enums/roles.enum';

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

    it('délie le compte du responsable supprimé de la liste', async () => {
      const uid = new Types.ObjectId();
      const otherUid = new Types.ObjectId();
      const save = jest.fn().mockResolvedValue(undefined);
      const eleveDoc = {
        _id: '1',
        parentIds: [uid, otherUid],
        responsablesLegaux: [
          { ...baseResponsable, userId: uid },
          { ...baseResponsable, type: 'mere', userId: otherUid },
        ] as unknown[],
        save,
      };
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

      // Le responsable "mère" (lié à otherUid) est retiré de la liste.
      await service.updateFamille('1', {
        responsablesLegaux: [{ ...baseResponsable, userId: uid.toHexString() }],
      });

      expect(eleveDoc.parentIds).toEqual([uid]);
      expect(save).toHaveBeenCalled();
    });

    it('ignore un userId forgé qui ne correspond à aucun lien déjà établi', async () => {
      const idEtranger = new Types.ObjectId();
      const save = jest.fn().mockResolvedValue(undefined);
      const eleveDoc = {
        _id: '1',
        parentIds: [] as any[],
        responsablesLegaux: [] as unknown[],
        save,
      };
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
          { ...baseResponsable, userId: idEtranger.toHexString() },
        ],
      });

      expect(result[0].userId).toBeNull();
      expect(eleveDoc.parentIds).toEqual([]);
    });

    it('ignore un id de responsable forgé qui ne correspond à aucun responsable existant', async () => {
      const save = jest.fn().mockResolvedValue(undefined);
      const eleveDoc = {
        _id: '1',
        parentIds: [] as any[],
        responsablesLegaux: [] as unknown[],
        save,
      };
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
          { ...baseResponsable, id: new Types.ObjectId().toHexString() },
        ],
      });

      // L'id forgé (qui ne correspondait à aucun responsable déjà présent)
      // est ignoré : en conditions réelles, Mongoose en attribuera un
      // nouveau au moment de l'assignation (non simulé par ce mock).
      expect(result[0].id).toBeNull();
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
        { _id: parentId, email: 'p@example.com', responsableType: null },
      ]);
    });
  });

  describe('parentsParSection', () => {
    it('refuse une liste WhatsApp sans école valide', async () => {
      const eleveModel = { aggregate: jest.fn() };
      const service = new FamilleService(
        eleveModel as never,
        {} as never,
        crypto,
        {} as never,
        mockEleveAccess as never,
      );

      await expect(service.parentsParSection('')).rejects.toThrow(
        ForbiddenException,
      );
      expect(eleveModel.aggregate).not.toHaveBeenCalled();
    });

    it("filtre les contacts WhatsApp aux comptes parents de l'école", async () => {
      const ecoleId = new Types.ObjectId().toString();
      const eleveModel = {
        aggregate: jest.fn().mockResolvedValue([]),
      };
      const service = new FamilleService(
        eleveModel as never,
        {} as never,
        crypto,
        {} as never,
        mockEleveAccess as never,
      );

      await service.parentsParSection(ecoleId);

      const pipeline = eleveModel.aggregate.mock.calls[0][0] as Array<any>;
      expect(pipeline[0].$match).toEqual(
        expect.objectContaining({
          ecoleId: new Types.ObjectId(ecoleId),
          actif: true,
        }),
      );
      const sectionsLookup = pipeline.find(
        (stage) => stage.$lookup?.from === 'sections',
      ).$lookup;
      expect(sectionsLookup.pipeline[0].$match.$expr.$and).toEqual(
        expect.arrayContaining([
          { $eq: ['$_id', '$$sectionId'] },
          { $eq: ['$ecoleId', new Types.ObjectId(ecoleId)] },
        ]),
      );
      const usersLookup = pipeline.find(
        (stage) => stage.$lookup?.from === 'users',
      ).$lookup;
      expect(usersLookup.pipeline[0].$match.$expr.$and).toEqual(
        expect.arrayContaining([
          { $eq: ['$ecoleId', ecoleId] },
          { $in: [Role.PARENT, '$roles'] },
        ]),
      );
    });
  });

  describe('listUsersByRole — statut MFA', () => {
    function makeUserModelWith(users: Record<string, unknown>[]) {
      return {
        find: jest.fn().mockReturnValue({
          select: () => ({
            lean: () => ({ exec: () => Promise.resolve(users) }),
          }),
        }),
      } as any;
    }

    it('mfaRequired=true et mfaEnabled=false pour une directrice sans MFA configurée', async () => {
      const directriceId = new Types.ObjectId();
      const userModel = makeUserModelWith([
        {
          _id: directriceId,
          email: 'directrice@ecole.ci',
          roles: [Role.DIRECTEUR],
          mfaSecret: null,
          photoMinioPath: null,
        },
      ]);
      const service = new FamilleService(
        {} as any,
        userModel,
        crypto,
        {} as any,
        mockEleveAccess as any,
        {} as any,
      );

      const result = await service.listUsersByRole('ecole-1');

      expect(result).toEqual([
        expect.objectContaining({ mfaRequired: true, mfaEnabled: false }),
      ]);
      expect(result[0]).not.toHaveProperty('mfaSecret');
    });

    it('mfaEnabled=true dès que mfaSecret est renseigné, sans jamais le renvoyer', async () => {
      const directeurId = new Types.ObjectId();
      const userModel = makeUserModelWith([
        {
          _id: directeurId,
          email: 'directeur@ecole.ci',
          roles: [Role.DIRECTEUR],
          mfaSecret: 'SECRET-TOTP',
          photoMinioPath: null,
        },
      ]);
      const service = new FamilleService(
        {} as any,
        userModel,
        crypto,
        {} as any,
        mockEleveAccess as any,
        {} as any,
      );

      const result = await service.listUsersByRole('ecole-1');

      expect(result).toEqual([
        expect.objectContaining({ mfaRequired: true, mfaEnabled: true }),
      ]);
      expect(result[0]).not.toHaveProperty('mfaSecret');
    });

    it('mfaRequired=false pour un rôle non soumis à la MFA (PARENT)', async () => {
      const parentId = new Types.ObjectId();
      const userModel = makeUserModelWith([
        {
          _id: parentId,
          email: 'parent@example.com',
          roles: [Role.PARENT],
          mfaSecret: null,
          photoMinioPath: null,
        },
      ]);
      // Un compte PARENT déclenche la recherche des enfants rattachés.
      const eleveModel = {
        find: jest.fn().mockReturnValue({
          select: () => ({ lean: () => ({ exec: () => Promise.resolve([]) }) }),
        }),
      } as any;
      const service = new FamilleService(
        eleveModel,
        userModel,
        crypto,
        {} as any,
        mockEleveAccess as any,
        {} as any,
      );

      const result = await service.listUsersByRole('ecole-1');

      expect(result).toEqual([
        expect.objectContaining({ mfaRequired: false, mfaEnabled: false }),
      ]);
    });
  });

  describe('createParent', () => {
    it('lie un compte parent existant s’il n’est pas encore lié', async () => {
      const uid = new Types.ObjectId();
      const responsableId = new Types.ObjectId();
      const eleveDoc = {
        _id: '1',
        parentIds: [] as any[],
        responsablesLegaux: [
          {
            _id: responsableId,
            type: 'pere',
            nom: 'Diallo',
            prenom: 'Amadou',
            userId: null,
          },
        ],
        save: jest.fn(),
        markModified: jest.fn(),
      };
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
        {
          email: 'p@example.com',
          responsableId: responsableId.toHexString(),
        } as any,
        'ecole',
      );

      expect(result).toMatchObject({
        linked: true,
        userId: uid.toString(),
        email: 'p@example.com',
      });
      expect(eleveDoc.parentIds).toContain(uid);
      expect(eleveDoc.responsablesLegaux[0].userId).toEqual(uid);
      expect(eleveDoc.save).toHaveBeenCalled();
    });

    it('lève ConflictException si le compte est déjà lié à un autre responsable', async () => {
      const uid = new Types.ObjectId();
      const idPere = new Types.ObjectId();
      const idMere = new Types.ObjectId();
      const eleveDoc = {
        _id: '1',
        parentIds: [uid] as any[],
        responsablesLegaux: [
          {
            _id: idPere,
            type: 'pere',
            nom: 'Diallo',
            prenom: 'Amadou',
            userId: uid,
          },
          {
            _id: idMere,
            type: 'mere',
            nom: 'Diallo',
            prenom: 'Fatoumata',
            userId: null,
          },
        ],
        save: jest.fn(),
        markModified: jest.fn(),
      };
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

      // Tentative de lier ce même compte (déjà "père") à la "mère"
      await expect(
        service.createParent(
          '1',
          {
            email: 'p@example.com',
            responsableId: idMere.toHexString(),
          } as any,
          'ecole',
        ),
      ).rejects.toThrow(ConflictException);
      expect(eleveDoc.save).not.toHaveBeenCalled();
    });

    it('lève NotFoundException si le responsableId est introuvable (supprimé entre-temps)', async () => {
      const eleveDoc = {
        _id: '1',
        parentIds: [] as any[],
        responsablesLegaux: [] as any[],
        save: jest.fn(),
        markModified: jest.fn(),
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

      await expect(
        service.createParent(
          '1',
          {
            email: 'p@example.com',
            responsableId: new Types.ObjectId().toHexString(),
          } as any,
          'ecole',
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('lève ConflictException si création d’un nouveau parent sans mot de passe', async () => {
      const responsableId = new Types.ObjectId();
      const eleveModel = {
        findById: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue({
            _id: '1',
            parentIds: [] as any[],
            responsablesLegaux: [
              {
                _id: responsableId,
                type: 'pere',
                nom: 'Diallo',
                prenom: 'Amadou',
                userId: null,
              },
            ],
            save: jest.fn(),
            markModified: jest.fn(),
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
        service.createParent(
          '1',
          {
            email: 'new@example.com',
            responsableId: responsableId.toHexString(),
          } as any,
          'ecole',
        ),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('uploadUserPhoto', () => {
    it('lève NotFoundException si l’utilisateur est introuvable', async () => {
      const targetId = new Types.ObjectId().toHexString();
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
        service.uploadUserPhoto(
          targetId,
          'ecole',
          Buffer.from('x'),
          'image/jpeg',
          { userId: 'admin1', roles: [Role.DIRECTEUR] },
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('lève ForbiddenException si l’utilisateur appartient à une autre école', async () => {
      const targetId = new Types.ObjectId().toHexString();
      const user = { _id: targetId, ecoleId: 'other', save: jest.fn() };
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
        service.uploadUserPhoto(
          targetId,
          'ecole',
          Buffer.from('x'),
          'image/png',
          { userId: 'admin1', roles: [Role.DIRECTEUR] },
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    // Non-régression : la cible sans ecoleId (SUPER_ADMIN, compte
    // institutionnel) faisait sauter silencieusement le contrôle d'école —
    // un DIRECTEUR pouvait remplacer la photo d'un compte de tutelle.
    it('lève ForbiddenException si un directeur cible un compte de tutelle sans ecoleId', async () => {
      const targetId = new Types.ObjectId().toHexString();
      const user = {
        _id: targetId,
        ecoleId: null,
        roles: [Role.SUPER_ADMIN],
        save: jest.fn(),
      };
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
        service.uploadUserPhoto(
          targetId,
          'ecole',
          Buffer.from('x'),
          'image/png',
          { userId: 'admin1', roles: [Role.DIRECTEUR] },
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('lève ForbiddenException si un enseignant tente de modifier la photo d’un autre compte', async () => {
      const user = { _id: 'u2', ecoleId: 'ecole', save: jest.fn() };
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
        service.uploadUserPhoto('u2', 'ecole', Buffer.from('x'), 'image/png', {
          userId: 'enseignant1',
          roles: [Role.ENSEIGNANT],
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('permet à un enseignant de modifier sa propre photo', async () => {
      const save = jest.fn().mockResolvedValue(undefined);
      const user = {
        _id: 'ens1',
        ecoleId: 'ecole',
        photoMinioPath: null,
        save,
      };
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
        'ens1',
        'ecole',
        Buffer.from('x'),
        'image/jpeg',
        { userId: 'ens1', roles: [Role.ENSEIGNANT] },
      );

      expect(result).toEqual({ photoUrl: 'https://signed.url' });
    });

    it('upload la photo et retourne l’URL signée', async () => {
      const targetId = new Types.ObjectId().toHexString();
      const save = jest.fn().mockResolvedValue(undefined);
      const user = {
        _id: targetId,
        ecoleId: 'ecole',
        roles: [Role.PARENT],
        photoMinioPath: null,
        save,
      };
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
        targetId,
        'ecole',
        Buffer.from('x'),
        'image/jpeg',
        { userId: 'admin1', roles: [Role.DIRECTEUR] },
      );

      expect(uploadService.uploadFile).toHaveBeenCalledWith(
        `users/ecole/${targetId}/photo.jpeg`,
        expect.any(Buffer),
        'image/jpeg',
      );
      expect(uploadService.getSignedUrl).toHaveBeenCalledWith(
        `users/ecole/${targetId}/photo.jpeg`,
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
        responsablesLegaux: [{ type: 'pere', userId: parentId }],
        save: jest.fn().mockResolvedValue(undefined),
        markModified: jest.fn(),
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
      expect(eleveDoc.responsablesLegaux[0].userId).toBeNull();
      expect(result).toEqual({ message: 'Compte parent délié.' });
      expect(eleveDoc.save).toHaveBeenCalled();
    });
  });
});
