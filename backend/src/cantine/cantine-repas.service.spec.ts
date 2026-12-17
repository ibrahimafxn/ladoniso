import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { CantineRepasService, JwtUserLike } from './cantine-repas.service';
import { EtatRepas } from './cantine-repas.schema';

const ECOLE_ID = new Types.ObjectId().toHexString();
const ELEVE_ID = new Types.ObjectId().toHexString();
const SECTION_ID = new Types.ObjectId().toHexString();
const USER: JwtUserLike = { userId: 'user-1', email: 'cantine@example.ci' };

function leanExec<T>(value: T) {
  return { lean: () => ({ exec: () => Promise.resolve(value) }) };
}

function selectLeanExec<T>(value: T) {
  return { select: jest.fn().mockReturnValue(leanExec(value)) };
}

function sortLeanExec<T>(value: T) {
  return { sort: jest.fn().mockReturnValue(leanExec(value)) };
}

const openDay = {
  write: (
    _school: string,
    _date: string,
    _key: string,
    work: () => Promise<unknown>,
  ) => work(),
} as never;

describe('CantineRepasService', () => {
  describe('saisir()', () => {
    it('rejette un eleveId invalide sans interroger la base', async () => {
      const eleveModel = { findOne: jest.fn() };
      const repasModel = { findOneAndUpdate: jest.fn() };
      const service = new CantineRepasService(
        repasModel as never,
        eleveModel as never,
        openDay,
      );

      await expect(
        service.saisir(
          ECOLE_ID,
          'eleve-invalide',
          '2026-06-10',
          { etat: EtatRepas.MANGE },
          USER,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(eleveModel.findOne).not.toHaveBeenCalled();
      expect(repasModel.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('rejette une date absente ou invalide sans écrire', async () => {
      const eleveModel = { findOne: jest.fn() };
      const repasModel = { findOneAndUpdate: jest.fn() };
      const service = new CantineRepasService(
        repasModel as never,
        eleveModel as never,
        openDay,
      );

      await expect(
        service.saisir(
          ECOLE_ID,
          ELEVE_ID,
          '2026-02-31',
          { etat: EtatRepas.MANGE },
          USER,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(eleveModel.findOne).not.toHaveBeenCalled();
      expect(repasModel.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('lève NotFoundException si l’élève est introuvable (autre école, inactif...)', async () => {
      const eleveModel = { findOne: jest.fn().mockReturnValue(leanExec(null)) };
      const repasModel = { findOneAndUpdate: jest.fn() };
      const service = new CantineRepasService(
        repasModel as never,
        eleveModel as never,
        openDay,
      );

      await expect(
        service.saisir(
          ECOLE_ID,
          ELEVE_ID,
          '2026-06-10',
          { etat: EtatRepas.MANGE },
          USER,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repasModel.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('ne touche pas au champ notes quand le DTO ne le fournit pas (non-régression)', async () => {
      // Bug corrigé : un simple changement de statut sans note dans le DTO
      // écrasait silencieusement une note déjà enregistrée (mise à `null`).
      const eleve = { sectionId: null };
      const eleveModel = {
        findOne: jest.fn().mockReturnValue(leanExec(eleve)),
      };
      const repasModel = {
        findOne: jest.fn().mockReturnValue(leanExec(null)),
        findOneAndUpdate: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue({ etat: EtatRepas.MANGE }),
        }),
      };
      const service = new CantineRepasService(
        repasModel as never,
        eleveModel as never,
        openDay,
      );

      await service.saisir(
        ECOLE_ID,
        ELEVE_ID,
        '2026-06-10',
        { etat: EtatRepas.MANGE },
        USER,
      );

      const [, update] = repasModel.findOneAndUpdate.mock.calls[0];
      expect(update.$set.etat).toBe(EtatRepas.MANGE);
      expect('notes' in update.$set).toBe(false);
    });

    it('efface la note quand le DTO fournit explicitement null', async () => {
      const eleve = { sectionId: null };
      const eleveModel = {
        findOne: jest.fn().mockReturnValue(leanExec(eleve)),
      };
      const repasModel = {
        findOne: jest.fn().mockReturnValue(leanExec(null)),
        findOneAndUpdate: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue({}) }),
      };
      const service = new CantineRepasService(
        repasModel as never,
        eleveModel as never,
        openDay,
      );

      await service.saisir(
        ECOLE_ID,
        ELEVE_ID,
        '2026-06-10',
        { etat: EtatRepas.MANGE, notes: null },
        USER,
      );

      const [, update] = repasModel.findOneAndUpdate.mock.calls[0];
      expect(update.$set.notes).toBeNull();
    });

    it('normalise (trim) une note fournie', async () => {
      const eleve = { sectionId: null };
      const eleveModel = {
        findOne: jest.fn().mockReturnValue(leanExec(eleve)),
      };
      const repasModel = {
        findOne: jest.fn().mockReturnValue(leanExec(null)),
        findOneAndUpdate: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue({}) }),
      };
      const service = new CantineRepasService(
        repasModel as never,
        eleveModel as never,
        openDay,
      );

      await service.saisir(
        ECOLE_ID,
        ELEVE_ID,
        '2026-06-10',
        { etat: EtatRepas.PARTIEL, notes: '  allergie arachide  ' },
        USER,
      );

      const [, update] = repasModel.findOneAndUpdate.mock.calls[0];
      expect(update.$set.notes).toBe('allergie arachide');
    });
  });

  describe('getBySection()', () => {
    it('rejette une date invalide sans interroger la base', async () => {
      const eleveModel = { find: jest.fn() };
      const repasModel = { find: jest.fn() };
      const service = new CantineRepasService(
        repasModel as never,
        eleveModel as never,
        openDay,
      );

      await expect(
        service.getBySection(ECOLE_ID, SECTION_ID, '10/06/2026', null),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(eleveModel.find).not.toHaveBeenCalled();
      expect(repasModel.find).not.toHaveBeenCalled();
    });

    it('rejette une section invalide sans interroger la base', async () => {
      const eleveModel = { find: jest.fn() };
      const repasModel = { find: jest.fn() };
      const service = new CantineRepasService(
        repasModel as never,
        eleveModel as never,
        openDay,
      );

      await expect(
        service.getBySection(ECOLE_ID, 'section-invalide', '2026-06-10', null),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(eleveModel.find).not.toHaveBeenCalled();
      expect(repasModel.find).not.toHaveBeenCalled();
    });

    it('retourne [] sans interroger la base si allowedSectionIds est vide', async () => {
      const eleveModel = { find: jest.fn() };
      const repasModel = { find: jest.fn() };
      const service = new CantineRepasService(
        repasModel as never,
        eleveModel as never,
        openDay,
      );

      const result = await service.getBySection(
        ECOLE_ID,
        undefined,
        '2026-06-10',
        [],
      );
      expect(result).toEqual([]);
      expect(eleveModel.find).not.toHaveBeenCalled();
    });
  });

  describe('marquerSectionMange()', () => {
    it('rejette une section invalide sans interroger la base', async () => {
      const eleveModel = { find: jest.fn() };
      const repasModel = { find: jest.fn(), bulkWrite: jest.fn() };
      const service = new CantineRepasService(
        repasModel as never,
        eleveModel as never,
        openDay,
      );

      await expect(
        service.marquerSectionMange(
          ECOLE_ID,
          'section-invalide',
          '2026-06-10',
          USER,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(eleveModel.find).not.toHaveBeenCalled();
      expect(repasModel.find).not.toHaveBeenCalled();
      expect(repasModel.bulkWrite).not.toHaveBeenCalled();
    });

    it("retourne { marques: 0 } sans écrire si la section n'a aucun élève actif", async () => {
      const eleveModel = {
        find: jest.fn().mockReturnValue(selectLeanExec([])),
      };
      const repasModel = { find: jest.fn(), bulkWrite: jest.fn() };
      const service = new CantineRepasService(
        repasModel as never,
        eleveModel as never,
        openDay,
      );

      const result = await service.marquerSectionMange(
        ECOLE_ID,
        SECTION_ID,
        '2026-06-10',
        USER,
      );

      expect(result).toEqual({ marques: 0 });
      expect(repasModel.find).not.toHaveBeenCalled();
      expect(repasModel.bulkWrite).not.toHaveBeenCalled();
    });

    it('retourne { marques: 0 } sans écrire si tous les élèves ont déjà une saisie du jour', async () => {
      const eleveA = { _id: new Types.ObjectId() };
      const eleveB = { _id: new Types.ObjectId() };
      const eleveModel = {
        find: jest.fn().mockReturnValue(selectLeanExec([eleveA, eleveB])),
      };
      const repasModel = {
        find: jest
          .fn()
          .mockReturnValue(
            selectLeanExec([{ eleveId: eleveA._id }, { eleveId: eleveB._id }]),
          ),
        bulkWrite: jest.fn(),
      };
      const service = new CantineRepasService(
        repasModel as never,
        eleveModel as never,
        openDay,
      );

      const result = await service.marquerSectionMange(
        ECOLE_ID,
        SECTION_ID,
        '2026-06-10',
        USER,
      );

      expect(result).toEqual({ marques: 0 });
      expect(repasModel.bulkWrite).not.toHaveBeenCalled();
    });

    it("ne marque que les élèves SANS saisie existante (n'écrase jamais une saisie déjà faite)", async () => {
      const dejaSaisi = { _id: new Types.ObjectId() };
      const nonSaisi1 = { _id: new Types.ObjectId() };
      const nonSaisi2 = { _id: new Types.ObjectId() };
      const eleveModel = {
        find: jest
          .fn()
          .mockReturnValue(selectLeanExec([dejaSaisi, nonSaisi1, nonSaisi2])),
      };
      const repasModel = {
        find: jest
          .fn()
          .mockReturnValue(selectLeanExec([{ eleveId: dejaSaisi._id }])),
        bulkWrite: jest.fn().mockResolvedValue({ upsertedCount: 2 }),
      };
      const service = new CantineRepasService(
        repasModel as never,
        eleveModel as never,
        openDay,
      );

      const result = await service.marquerSectionMange(
        ECOLE_ID,
        SECTION_ID,
        '2026-06-10',
        USER,
      );

      expect(result).toEqual({ marques: 2 });
      const [ops] = repasModel.bulkWrite.mock.calls[0];
      expect(ops).toHaveLength(2);
      const eleveIdsEcrits = ops.map(
        (op: { updateOne: { filter: { eleveId: Types.ObjectId } } }) =>
          op.updateOne.filter.eleveId.toString(),
      );
      expect(eleveIdsEcrits).toEqual(
        expect.arrayContaining([
          nonSaisi1._id.toString(),
          nonSaisi2._id.toString(),
        ]),
      );
      expect(eleveIdsEcrits).not.toContain(dejaSaisi._id.toString());
      expect(ops[0].updateOne.update.$setOnInsert).toMatchObject({
        etat: EtatRepas.MANGE,
        sectionId: expect.any(Types.ObjectId),
        saisiParId: USER.userId,
        saisiParEmail: USER.email,
      });
      expect(ops[0].updateOne.upsert).toBe(true);
    });
  });

  describe('getHistorique()', () => {
    it('rejette une plage inversée sans interroger la base', async () => {
      const repasModel = { find: jest.fn() };
      const eleveModel = { find: jest.fn() };
      const service = new CantineRepasService(
        repasModel as never,
        eleveModel as never,
        openDay,
      );

      await expect(
        service.getHistorique(ECOLE_ID, '2026-06-30', '2026-06-01', null),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repasModel.find).not.toHaveBeenCalled();
      expect(eleveModel.find).not.toHaveBeenCalled();
    });

    it('rejette une date impossible sans interroger la base', async () => {
      const repasModel = { find: jest.fn() };
      const eleveModel = { find: jest.fn() };
      const service = new CantineRepasService(
        repasModel as never,
        eleveModel as never,
        openDay,
      );

      await expect(
        service.getHistorique(ECOLE_ID, '2026-02-29', '2026-03-01', null),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repasModel.find).not.toHaveBeenCalled();
      expect(eleveModel.find).not.toHaveBeenCalled();
    });

    it('retourne [] sans interroger la base si sectionIds est vide', async () => {
      const repasModel = { find: jest.fn() };
      const eleveModel = { find: jest.fn() };
      const service = new CantineRepasService(
        repasModel as never,
        eleveModel as never,
        openDay,
      );

      const result = await service.getHistorique(
        ECOLE_ID,
        '2026-06-01',
        '2026-06-30',
        [],
      );
      expect(result).toEqual([]);
      expect(repasModel.find).not.toHaveBeenCalled();
    });

    it('retourne [] sans charger les élèves si aucun repas ne correspond', async () => {
      const repasModel = {
        find: jest.fn().mockReturnValue(sortLeanExec([])),
      };
      const eleveModel = { find: jest.fn() };
      const service = new CantineRepasService(
        repasModel as never,
        eleveModel as never,
        openDay,
      );

      const result = await service.getHistorique(
        ECOLE_ID,
        '2026-06-01',
        '2026-06-30',
        null,
      );

      expect(result).toEqual([]);
      expect(repasModel.find).toHaveBeenCalledWith({
        ecoleId: expect.any(Types.ObjectId),
        date: { $gte: '2026-06-01', $lte: '2026-06-30' },
      });
      expect(eleveModel.find).not.toHaveBeenCalled();
    });
  });
});
