import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { SanteService } from './sante.service';
import { CryptoService } from '../crypto/crypto.service';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';

const VALID_KEY = 'a'.repeat(64);
const ECOLE = 'ecole1';
const USER = { userId: 'u1', roles: ['DIRECTEUR'] };

function makeCrypto(): CryptoService {
  const cfg = {
    getOrThrow: jest.fn().mockReturnValue(VALID_KEY),
  } as unknown as ConfigService;
  return new CryptoService(cfg);
}

/** SectionAccess factice — `null` = aucune restriction de section. */
function makeSectionAccess() {
  return { getSectionIdsForUser: jest.fn().mockResolvedValue(null) };
}

function makeModel(doc: unknown) {
  return {
    findById: jest.fn().mockReturnValue({
      lean: () => ({ exec: jest.fn().mockResolvedValue(doc) }),
      exec: jest.fn().mockResolvedValue(doc),
    }),
  };
}

describe('SanteService', () => {
  let crypto: CryptoService;

  beforeEach(() => {
    crypto = makeCrypto();
  });

  describe('getSante', () => {
    it('lève NotFoundException si élève inexistant', async () => {
      const service = new SanteService(
        makeModel(null) as never,
        crypto,
        makeSectionAccess() as never,
      );
      await expect(
        service.getSante('nonexistent', ECOLE, USER),
      ).rejects.toThrow(NotFoundException);
    });

    it('retourne null si sante est absent', async () => {
      const model = makeModel({ _id: '1', ecoleId: ECOLE, sante: null });
      const service = new SanteService(
        model as never,
        crypto,
        makeSectionAccess() as never,
      );
      await expect(service.getSante('1', ECOLE, USER)).resolves.toBeNull();
    });

    it('déchiffre correctement les champs', async () => {
      const allergies = crypto.encrypt('arachides');
      const traitements = crypto.encrypt('ventoline');
      const doc = {
        _id: '1',
        ecoleId: ECOLE,
        sante: {
          allergies,
          pathologies: null,
          traitements,
          medecinContact: null,
          updatedAt: new Date(),
        },
      };
      const service = new SanteService(
        makeModel(doc) as never,
        crypto,
        makeSectionAccess() as never,
      );
      const result = await service.getSante('1', ECOLE, USER);
      expect(result?.allergies).toBe('arachides');
      expect(result?.traitements).toBe('ventoline');
      expect(result?.pathologies).toBeNull();
    });

    it('refuse la lecture parent si l’élève n’est pas rattaché au parent', async () => {
      const doc = {
        _id: '1',
        ecoleId: ECOLE,
        parentIds: ['autre-parent'],
        sante: null,
      };
      const service = new SanteService(
        makeModel(doc) as never,
        crypto,
        makeSectionAccess() as never,
      );

      await expect(
        service.getSante('1', ECOLE, { userId: 'parent-1', roles: ['PARENT'] }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('renvoie aussi la demande parent en attente, déchiffrée', async () => {
      const submittedAt = new Date('2026-07-01T10:00:00Z');
      const doc = {
        _id: '1',
        ecoleId: ECOLE,
        parentIds: ['parent-1'],
        sante: null,
        santeDemandeParent: {
          allergies: crypto.encrypt('lait'),
          pathologies: crypto.encrypt('asthme'),
          traitements: null,
          medecinContact: null,
          submittedAt,
          statut: 'en_attente',
        },
      };
      const service = new SanteService(
        makeModel(doc) as never,
        crypto,
        makeSectionAccess() as never,
      );

      const result = await service.getSante('1', ECOLE, {
        userId: 'parent-1',
        roles: ['PARENT'],
      });

      expect(result?.allergies).toBeNull();
      expect(result?.demandeParent).toMatchObject({
        allergies: 'lait',
        pathologies: 'asthme',
        statut: 'en_attente',
        submittedAt,
      });
    });
  });

  describe('updateSante', () => {
    it('lève NotFoundException si élève inexistant', async () => {
      const model = {
        findById: jest.fn().mockReturnValue({
          lean: () => ({ exec: jest.fn().mockResolvedValue(null) }),
          exec: jest.fn().mockResolvedValue(null),
        }),
      };
      const service = new SanteService(
        model as never,
        crypto,
        makeSectionAccess() as never,
      );
      await expect(
        service.updateSante('x', { allergies: 'test' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('chiffre et sauvegarde les champs', async () => {
      const save = jest.fn().mockResolvedValue(undefined);
      const eleveDoc = {
        _id: '1',
        sante: null as unknown,
        santeDemandeParent: { statut: 'en_attente' },
        save,
      };
      const model = {
        findById: jest.fn().mockReturnValue({
          lean: () => ({ exec: jest.fn().mockResolvedValue(eleveDoc) }),
          exec: jest.fn().mockResolvedValue(eleveDoc),
        }),
      };
      const service = new SanteService(
        model as never,
        crypto,
        makeSectionAccess() as never,
      );
      const result = await service.updateSante('1', {
        allergies: 'arachides',
        traitements: 'ventoline',
      });

      expect(save).toHaveBeenCalled();
      expect(eleveDoc.santeDemandeParent).toBeNull();
      expect(result.allergies).toBe('arachides');
      expect(result.traitements).toBe('ventoline');
      expect(result.pathologies).toBeNull();
      // Vérifie que les données stockées sont chiffrées
      const stored = eleveDoc.sante as { allergies: string };
      expect(stored.allergies).not.toBe('arachides');
      expect(crypto.decrypt(stored.allergies)).toBe('arachides');
    });

    it('stocke null pour les champs absents', async () => {
      const save = jest.fn().mockResolvedValue(undefined);
      const eleveDoc = { _id: '1', sante: null as unknown, save };
      const model = {
        findById: jest.fn().mockReturnValue({
          lean: () => ({ exec: jest.fn().mockResolvedValue(eleveDoc) }),
          exec: jest.fn().mockResolvedValue(eleveDoc),
        }),
      };
      const service = new SanteService(
        model as never,
        crypto,
        makeSectionAccess() as never,
      );
      const result = await service.updateSante('1', {});
      expect(result.allergies).toBeNull();
      expect(result.pathologies).toBeNull();
    });

    it('normalise les espaces et ne chiffre pas les valeurs vides', async () => {
      const save = jest.fn().mockResolvedValue(undefined);
      const eleveDoc = { _id: '1', sante: null as unknown, save };
      const service = new SanteService(
        makeModel(eleveDoc) as never,
        crypto,
        makeSectionAccess() as never,
      );

      const result = await service.updateSante('1', {
        allergies: '  arachides  ',
        traitements: '   ',
      });

      expect(result.allergies).toBe('arachides');
      expect(result.traitements).toBeNull();
      const stored = eleveDoc.sante as {
        allergies: string;
        traitements: null;
      };
      expect(crypto.decrypt(stored.allergies)).toBe('arachides');
      expect(stored.traitements).toBeNull();
    });
  });

  describe('proposerCorrectionParent', () => {
    it('filtre par école, élève et parent avant de stocker la demande chiffrée', async () => {
      const ecoleId = new Types.ObjectId().toHexString();
      const eleveId = new Types.ObjectId().toHexString();
      const parentId = new Types.ObjectId().toHexString();
      const save = jest.fn().mockResolvedValue(undefined);
      const eleveDoc = {
        _id: eleveId,
        santeDemandeParent: null as unknown,
        save,
      };
      const model = {
        findById: jest.fn(),
        findOne: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(eleveDoc) }),
      };
      const service = new SanteService(
        model as never,
        crypto,
        makeSectionAccess() as never,
      );

      const result = await service.proposerCorrectionParent(
        eleveId,
        { pathologies: '  Asthme  ', traitements: 'Ventoline' },
        ecoleId,
        parentId,
      );

      expect(model.findOne).toHaveBeenCalledWith({
        _id: expect.any(Types.ObjectId),
        ecoleId: expect.any(Types.ObjectId),
        parentIds: expect.any(Types.ObjectId),
      });
      expect(save).toHaveBeenCalled();
      expect(result).toMatchObject({
        allergies: null,
        pathologies: 'Asthme',
        traitements: 'Ventoline',
        medecinContact: null,
        statut: 'en_attente',
      });
      const stored = eleveDoc.santeDemandeParent as {
        pathologies: string;
        traitements: string;
      };
      expect(stored.pathologies).not.toBe('Asthme');
      expect(crypto.decrypt(stored.pathologies)).toBe('Asthme');
      expect(crypto.decrypt(stored.traitements)).toBe('Ventoline');
    });

    it('refuse une proposition parent hors périmètre', async () => {
      const model = {
        findById: jest.fn(),
        findOne: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      };
      const service = new SanteService(
        model as never,
        crypto,
        makeSectionAccess() as never,
      );

      await expect(
        service.proposerCorrectionParent(
          new Types.ObjectId().toHexString(),
          { allergies: 'lait' },
          new Types.ObjectId().toHexString(),
          new Types.ObjectId().toHexString(),
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
