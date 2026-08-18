import { NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { ReferentielCiService } from './referentiel-ci.service';
import { CATALOGUE_PROGRAMMES_CI } from './programmes-ci.const';
import { NiveauSection, CycleScolaire } from '../sections/section.schema';

const ECOLE_ID = new Types.ObjectId().toString();

function makeModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    findOne: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    findOneAndUpdate: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({ customise: true }),
    }),
    findOneAndDelete: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    ...overrides,
  };
}

describe('ReferentielCiService', () => {
  describe('getCatalogueOfficiel', () => {
    it('retourne le catalogue officiel complet', () => {
      const service = new ReferentielCiService(makeModel() as never);
      expect(service.getCatalogueOfficiel()).toBe(CATALOGUE_PROGRAMMES_CI);
    });
  });

  describe('findByEcole', () => {
    it('liste les programmes triés par niveau/série', async () => {
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([{ niveau: NiveauSection.CP }]),
        }),
      });
      const service = new ReferentielCiService(model as never);
      const result = await service.findByEcole(ECOLE_ID);
      expect(result).toHaveLength(1);
      expect(model.find).toHaveBeenCalledWith(
        expect.objectContaining({ ecoleId: expect.any(Types.ObjectId) }),
      );
    });
  });

  describe('findOne', () => {
    it('normalise serie undefined en null', async () => {
      const model = makeModel();
      const service = new ReferentielCiService(model as never);
      await service.findOne(ECOLE_ID, NiveauSection.CP);
      expect(model.findOne).toHaveBeenCalledWith(
        expect.objectContaining({ niveau: NiveauSection.CP, serie: null }),
      );
    });
  });

  describe('upsert', () => {
    it('crée/actualise un programme customisé', async () => {
      const model = makeModel();
      const service = new ReferentielCiService(model as never);
      await service.upsert(ECOLE_ID, {
        niveau: NiveauSection.CP,
        matieres: [
          {
            code: 'FR',
            libelle: 'Français',
            coefficient: 3,
            horaireHebdo: 6,
          },
        ],
      } as never);
      expect(model.findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ niveau: NiveauSection.CP, serie: null }),
        expect.objectContaining({
          $set: expect.objectContaining({
            customise: true,
            matieres: [
              expect.objectContaining({
                code: 'FR',
                obligatoire: true,
              }),
            ],
          }),
        }),
        expect.objectContaining({ upsert: true }),
      );
    });

    it('respecte obligatoire: false si fourni explicitement', async () => {
      const model = makeModel();
      const service = new ReferentielCiService(model as never);
      await service.upsert(ECOLE_ID, {
        niveau: NiveauSection.CP,
        matieres: [
          {
            code: 'FR',
            libelle: 'Français',
            coefficient: 3,
            horaireHebdo: 6,
            obligatoire: false,
          },
        ],
      } as never);
      const updateArg = model.findOneAndUpdate.mock.calls[0][1] as {
        $set: { matieres: Array<{ obligatoire: boolean }> };
      };
      expect(updateArg.$set.matieres[0].obligatoire).toBe(false);
    });
  });

  describe('remove', () => {
    it('supprime un programme existant', async () => {
      const model = makeModel({
        findOneAndDelete: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({ _id: '1' }),
        }),
      });
      const service = new ReferentielCiService(model as never);
      const result = await service.remove(ECOLE_ID, NiveauSection.CP);
      expect(result).toEqual({ message: 'Programme supprimé' });
    });

    it('lève NotFoundException si programme introuvable', async () => {
      const service = new ReferentielCiService(makeModel() as never);
      await expect(service.remove(ECOLE_ID, NiveauSection.CP)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('bootstrap', () => {
    it('crée les programmes des cycles sélectionnés', async () => {
      const model = makeModel({
        findOne: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(null),
        }),
        findOneAndUpdate: jest.fn().mockResolvedValue({}),
      });
      const service = new ReferentielCiService(model as never);
      const result = await service.bootstrap(ECOLE_ID, {
        cycles: [CycleScolaire.MATERNELLE],
      } as never);
      expect(result.crees).toBeGreaterThan(0);
      expect(result.total).toBe(result.crees + result.ignores);
    });

    it('ignore les programmes déjà customisés par l’école', async () => {
      const model = makeModel({
        findOne: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({ customise: true }),
        }),
        findOneAndUpdate: jest.fn().mockResolvedValue({}),
      });
      const service = new ReferentielCiService(model as never);
      const result = await service.bootstrap(ECOLE_ID, {
        cycles: [CycleScolaire.MATERNELLE],
      } as never);
      expect(result.crees).toBe(0);
      expect(result.ignores).toBe(result.total);
      expect(model.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('inclut les niveaux supplémentaires hors cycles sélectionnés', async () => {
      const model = makeModel({
        findOne: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(null),
        }),
        findOneAndUpdate: jest.fn().mockResolvedValue({}),
      });
      const service = new ReferentielCiService(model as never);
      const resultSansSupp = await service.bootstrap(ECOLE_ID, {
        cycles: [],
      } as never);
      expect(resultSansSupp.total).toBe(0);

      const resultAvecSupp = await service.bootstrap(ECOLE_ID, {
        cycles: [],
        niveauxSupplementaires: [NiveauSection.CP1],
      } as never);
      expect(resultAvecSupp.total).toBeGreaterThan(0);
    });
  });

  describe('resolveMatieresForSection', () => {
    it("utilise le programme de l'école quand il existe", async () => {
      const model = makeModel({
        findOne: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            matieres: [{ code: 'FR' }],
            domaines: ['Langage'],
          }),
        }),
      });
      const service = new ReferentielCiService(model as never);
      const result = await service.resolveMatieresForSection(
        ECOLE_ID,
        NiveauSection.CP,
      );
      expect(result.source).toBe('ecole');
      expect(result.matieres).toEqual([{ code: 'FR' }]);
    });

    it('retombe sur le catalogue officiel si aucun programme école', async () => {
      const service = new ReferentielCiService(makeModel() as never);
      const result = await service.resolveMatieresForSection(
        ECOLE_ID,
        NiveauSection.CP1,
      );
      expect(result.source).toBe('catalogue');
      expect(result.matieres.length).toBeGreaterThan(0);
    });

    it('retourne des listes vides si aucun programme officiel ne correspond', async () => {
      const service = new ReferentielCiService(makeModel() as never);
      const result = await service.resolveMatieresForSection(
        ECOLE_ID,
        NiveauSection.TERMINALE,
        'SERIE-INEXISTANTE' as never,
      );
      expect(result.source).toBe('catalogue');
      expect(result.matieres).toEqual([]);
      expect(result.domaines).toEqual([]);
    });
  });
});
