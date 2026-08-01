import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { CantineService, JwtUserLike } from './cantine.service';
import { StatutCantineMenu } from './cantine.schema';

const ECOLE_ID = new Types.ObjectId().toHexString();
const MENU_ID = new Types.ObjectId().toHexString();
const USER: JwtUserLike = { userId: 'user-1', email: 'user@example.ci' };

function leanExec<T>(value: T) {
  return { lean: () => ({ exec: () => Promise.resolve(value) }) };
}

describe('CantineService', () => {
  describe('list()', () => {
    it('construit un filtre complet avec date, statut et recherche', async () => {
      const querySpy = jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnValue(leanExec(['menu'])),
      });
      const model = { find: querySpy };
      const service = new CantineService(model as never);

      const result = await service.list(ECOLE_ID, {
        dateDebut: '2026-06-01',
        dateFin: '2026-06-30',
        statut: StatutCantineMenu.BROUILLON,
        q: 'pain',
      });

      expect(result).toEqual(['menu']);
      const [filter] = querySpy.mock.calls[0];
      expect(filter.date).toEqual({ $gte: '2026-06-01', $lte: '2026-06-30' });
      expect(filter.statut).toBe(StatutCantineMenu.BROUILLON);
      expect(filter.$or).toHaveLength(7);
      expect(filter.$or[0].titre).toBeInstanceOf(RegExp);
      expect(filter.$or[0].titre.source).toContain('pain');
    });

    it('ignore q vide et ne filtre pas sur le texte', async () => {
      const model = {
        find: jest
          .fn()
          .mockReturnValue({ sort: jest.fn().mockReturnValue(leanExec([])) }),
      };
      const service = new CantineService(model as never);

      const result = await service.list(ECOLE_ID, { q: '   ' });
      expect(result).toEqual([]);
      const filter = model.find.mock.calls[0][0];
      expect(filter.$or).toBeUndefined();
    });
  });

  describe('getById()', () => {
    it('retourne le menu existant', async () => {
      const menu = { _id: MENU_ID, titre: 'Menu' };
      const model = { findOne: jest.fn().mockReturnValue(leanExec(menu)) };
      const service = new CantineService(model as never);

      expect(await service.getById(ECOLE_ID, MENU_ID)).toEqual(menu);
      const query = model.findOne.mock.calls[0][0] as Record<string, unknown>;
      expect(query.actif).toBe(true);
    });

    it('lève NotFoundException si le menu est absent', async () => {
      const model = { findOne: jest.fn().mockReturnValue(leanExec(null)) };
      const service = new CantineService(model as never);
      await expect(service.getById(ECOLE_ID, MENU_ID)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it("lève NotFoundException (pas une erreur BSON) si l'id n'est pas un ObjectId valide", async () => {
      const model = { findOne: jest.fn() };
      const service = new CantineService(model as never);
      await expect(
        service.getById(ECOLE_ID, 'not-an-object-id'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(model.findOne).not.toHaveBeenCalled();
    });
  });

  describe('historique()', () => {
    it('plat flatte les événements et applique les filtres de date et limite', async () => {
      const docs = [
        {
          _id: MENU_ID,
          date: '2026-06-05',
          titre: 'Menu test',
          statut: StatutCantineMenu.BROUILLON,
          historique: [
            {
              action: 'CREATE',
              at: '2026-06-02T10:00:00Z',
              auteurId: 'user-1',
              auteurEmail: 'user@example.ci',
              resume: 'Création',
              snapshot: {},
            },
          ],
        },
      ];
      const model = {
        find: jest
          .fn()
          .mockReturnValue({ sort: jest.fn().mockReturnValue(leanExec(docs)) }),
      };
      const service = new CantineService(model as never);

      const result = await service.historique(ECOLE_ID, {
        dateDebut: '2026-06-01',
        dateFin: '2026-06-30',
        limit: 1,
      });

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        titre: 'Menu test',
        dateMenu: '2026-06-05',
      });
    });

    it('retourne tous les événements si aucun filtre date', async () => {
      const docs = [
        {
          _id: MENU_ID,
          date: '2026-06-05',
          titre: 'Menu test',
          statut: StatutCantineMenu.BROUILLON,
          historique: [
            {
              action: 'CREATE',
              at: '2026-06-02T10:00:00Z',
              auteurId: null,
              auteurEmail: null,
              resume: null,
              snapshot: null,
            },
          ],
        },
      ];
      const model = {
        find: jest
          .fn()
          .mockReturnValue({ sort: jest.fn().mockReturnValue(leanExec(docs)) }),
      };
      const service = new CantineService(model as never);

      const result = await service.historique(ECOLE_ID, {});
      expect(result).toHaveLength(1);
      expect(result[0].auteurEmail).toBeNull();
    });
  });

  describe('create()', () => {
    it('rejette un doublon de date', async () => {
      const model = {
        findOne: jest.fn().mockReturnValue(leanExec({ _id: MENU_ID })),
      };
      const service = new CantineService(model as never);

      await expect(
        service.create(ECOLE_ID, USER, {
          date: '2026-06-10',
          titre: 'Menu',
          menuCantine: [],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('crée le menu en normalisant les champs', async () => {
      const model = {
        findOne: jest.fn().mockReturnValue(leanExec(null)),
        create: jest.fn().mockResolvedValue({ created: true }),
      };
      const service = new CantineService(model as never);

      const dto = {
        date: '2026-06-10',
        titre: '  Menu test  ',
        menuCantine: ['Riz', 'Riz', ''],
        allergenes: ['gluten', 'gluten'],
      } as any;

      expect(await service.create(ECOLE_ID, USER, dto)).toEqual({
        created: true,
      });
      const created = model.create.mock.calls[0][0];
      expect(created.titre).toBe('Menu test');
      expect(created.menuCantine).toEqual(['Riz']);
      expect(created.allergenes).toEqual(['gluten']);
      expect(created.historique[0].action).toBe('create');
    });
  });

  describe('update()', () => {
    it('rejette un menu introuvable', async () => {
      const model = {
        findOne: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      };
      const service = new CantineService(model as never);

      await expect(
        service.update(ECOLE_ID, MENU_ID, USER, { titre: 'Nouveau' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it("lève NotFoundException (pas une erreur BSON) si l'id n'est pas un ObjectId valide", async () => {
      const model = { findOne: jest.fn() };
      const service = new CantineService(model as never);
      await expect(
        service.update(ECOLE_ID, 'not-an-object-id', USER, {
          titre: 'Nouveau',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(model.findOne).not.toHaveBeenCalled();
    });

    it('rejette la mise à jour en cas de date en doublon', async () => {
      const current = {
        _id: MENU_ID,
        actif: true,
        date: '2026-06-10',
        titre: 'Menu',
        historique: [],
        save: jest.fn(),
      };
      const findOne = jest
        .fn()
        .mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(current) })
        .mockReturnValueOnce({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue({ _id: 'other' }),
          }),
        });
      const model = { findOne };
      const service = new CantineService(model as never);

      await expect(
        service.update(ECOLE_ID, MENU_ID, USER, { date: '2026-06-11' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('met à jour le menu et ajoute un historique', async () => {
      const current = {
        _id: MENU_ID,
        actif: true,
        date: '2026-06-10',
        titre: 'Menu',
        menuCantine: [],
        statut: StatutCantineMenu.BROUILLON,
        historique: [],
        save: jest.fn().mockResolvedValue(true),
      };
      const findOne = jest
        .fn()
        .mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(current) })
        .mockReturnValueOnce({
          lean: jest
            .fn()
            .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
        });
      const model = { findOne };
      const service = new CantineService(model as never);

      const result = await service.update(ECOLE_ID, MENU_ID, USER, {
        titre: 'Nouveau menu',
      });
      expect(result.titre).toBe('Nouveau menu');
      expect(result.historique).toHaveLength(1);
      expect(result.historique[0].action).toBe('update');
    });
  });

  describe('remove()', () => {
    it('retourne l’objet tel quel si déjà archivé', async () => {
      const current = {
        actif: false,
        statut: StatutCantineMenu.ARCHIVE,
        save: jest.fn(),
      };
      const model = {
        findOne: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(current) }),
      };
      const service = new CantineService(model as never);

      expect(await service.remove(ECOLE_ID, MENU_ID, USER)).toEqual(current);
      expect(current.save).not.toHaveBeenCalled();
    });

    it("lève NotFoundException (pas une erreur BSON) si l'id n'est pas un ObjectId valide", async () => {
      const model = { findOne: jest.fn() };
      const service = new CantineService(model as never);
      await expect(
        service.remove(ECOLE_ID, 'not-an-object-id', USER),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(model.findOne).not.toHaveBeenCalled();
    });

    it('archive le menu actif et ajoute un historique', async () => {
      const current = {
        actif: true,
        statut: StatutCantineMenu.BROUILLON,
        titre: 'Menu',
        date: '2026-06-10',
        historique: [],
        save: jest.fn().mockResolvedValue(true),
      };
      const model = {
        findOne: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(current) }),
      };
      const service = new CantineService(model as never);

      const result = await service.remove(ECOLE_ID, MENU_ID, USER);
      expect(result.actif).toBe(false);
      expect(result.statut).toBe(StatutCantineMenu.ARCHIVE);
      expect(result.historique).toHaveLength(1);
      expect(current.save).toHaveBeenCalled();
    });
  });

  describe('_normalizeDate()', () => {
    it('rejette un format de date invalide', async () => {
      const service = new CantineService({} as never);
      await expect(
        service.create(ECOLE_ID, USER, {
          date: '10-06-2026',
          titre: 'Menu',
          menuCantine: [],
        } as any),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
