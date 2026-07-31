import { NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { CantineRepasService, JwtUserLike } from './cantine-repas.service';
import { EtatRepas } from './cantine-repas.schema';

const ECOLE_ID = new Types.ObjectId().toHexString();
const ELEVE_ID = new Types.ObjectId().toHexString();
const USER: JwtUserLike = { userId: 'user-1', email: 'cantine@example.ci' };

function leanExec<T>(value: T) {
  return { lean: () => ({ exec: () => Promise.resolve(value) }) };
}

describe('CantineRepasService', () => {
  describe('saisir()', () => {
    it('lève NotFoundException si l’élève est introuvable (autre école, inactif...)', async () => {
      const eleveModel = { findOne: jest.fn().mockReturnValue(leanExec(null)) };
      const repasModel = { findOneAndUpdate: jest.fn() };
      const service = new CantineRepasService(
        repasModel as never,
        eleveModel as never,
      );

      await expect(
        service.saisir(ECOLE_ID, ELEVE_ID, '2026-06-10', { etat: EtatRepas.MANGE }, USER),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repasModel.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('ne touche pas au champ notes quand le DTO ne le fournit pas (non-régression)', async () => {
      // Bug corrigé : un simple changement de statut sans note dans le DTO
      // écrasait silencieusement une note déjà enregistrée (mise à `null`).
      const eleve = { sectionId: null };
      const eleveModel = { findOne: jest.fn().mockReturnValue(leanExec(eleve)) };
      const repasModel = {
        findOneAndUpdate: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue({ etat: EtatRepas.MANGE }) }),
      };
      const service = new CantineRepasService(
        repasModel as never,
        eleveModel as never,
      );

      await service.saisir(ECOLE_ID, ELEVE_ID, '2026-06-10', { etat: EtatRepas.MANGE }, USER);

      const [, update] = repasModel.findOneAndUpdate.mock.calls[0];
      expect(update.$set.etat).toBe(EtatRepas.MANGE);
      expect('notes' in update.$set).toBe(false);
    });

    it('efface la note quand le DTO fournit explicitement null', async () => {
      const eleve = { sectionId: null };
      const eleveModel = { findOne: jest.fn().mockReturnValue(leanExec(eleve)) };
      const repasModel = {
        findOneAndUpdate: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue({}) }),
      };
      const service = new CantineRepasService(
        repasModel as never,
        eleveModel as never,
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
      const eleveModel = { findOne: jest.fn().mockReturnValue(leanExec(eleve)) };
      const repasModel = {
        findOneAndUpdate: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue({}) }),
      };
      const service = new CantineRepasService(
        repasModel as never,
        eleveModel as never,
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
    it('retourne [] sans interroger la base si allowedSectionIds est vide', async () => {
      const eleveModel = { find: jest.fn() };
      const repasModel = { find: jest.fn() };
      const service = new CantineRepasService(
        repasModel as never,
        eleveModel as never,
      );

      const result = await service.getBySection(ECOLE_ID, undefined, '2026-06-10', []);
      expect(result).toEqual([]);
      expect(eleveModel.find).not.toHaveBeenCalled();
    });
  });

  describe('getHistorique()', () => {
    it('retourne [] sans interroger la base si sectionIds est vide', async () => {
      const repasModel = { find: jest.fn() };
      const eleveModel = { find: jest.fn() };
      const service = new CantineRepasService(
        repasModel as never,
        eleveModel as never,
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
  });
});
