import { NotFoundException } from '@nestjs/common';
import { SanteService } from './sante.service';
import { CryptoService } from '../crypto/crypto.service';
import { ConfigService } from '@nestjs/config';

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
      const result = await service.updateSante('1', {
        allergies: 'arachides',
        traitements: 'ventoline',
      });

      expect(save).toHaveBeenCalled();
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

    it('normalise les champs vides et supprime les espaces parasites', async () => {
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

      const result = await service.updateSante('1', {
        allergies: '   ',
        traitements: '  ventoline  ',
      });

      expect(result.allergies).toBeNull();
      expect(result.traitements).toBe('ventoline');
      expect((eleveDoc.sante as { allergies: string | null }).allergies).toBeNull();
      expect(crypto.decrypt((eleveDoc.sante as { traitements: string }).traitements)).toBe(
        'ventoline',
      );
    });
  });
});
