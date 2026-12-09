import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { ReferentielTerritorialService } from './referentiel-territorial.service';
import { Drena } from './drena.schema';
import { Iepp } from './iepp.schema';

const oid = () => new Types.ObjectId().toString();

describe('ReferentielTerritorialService', () => {
  let service: ReferentielTerritorialService;
  let drenaModel: Record<string, jest.Mock>;
  let ieppModel: Record<string, jest.Mock>;

  beforeEach(async () => {
    drenaModel = {
      find: jest.fn(),
      findOne: jest.fn(),
      findById: jest.fn(),
      findByIdAndUpdate: jest.fn(),
      findByIdAndDelete: jest.fn(),
      create: jest.fn(),
      countDocuments: jest.fn(),
    };
    ieppModel = {
      find: jest.fn(),
      findOne: jest.fn(),
      findById: jest.fn(),
      findByIdAndUpdate: jest.fn(),
      findByIdAndDelete: jest.fn(),
      create: jest.fn(),
      countDocuments: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReferentielTerritorialService,
        { provide: getModelToken(Drena.name), useValue: drenaModel },
        { provide: getModelToken(Iepp.name), useValue: ieppModel },
      ],
    }).compile();

    service = module.get<ReferentielTerritorialService>(
      ReferentielTerritorialService,
    );
  });

  // ── DRENA ──────────────────────────────────────────────────────────────────

  describe('createDrena', () => {
    it('rejette un code déjà utilisé', async () => {
      drenaModel.findOne.mockResolvedValue({ code: 'DR1' });
      await expect(
        service.createDrena({ code: 'DR1', nom: 'Abidjan' }),
      ).rejects.toThrow(ConflictException);
    });

    it('crée la DRENA en normalisant les champs', async () => {
      drenaModel.findOne.mockResolvedValue(null);
      drenaModel.create.mockResolvedValue({ _id: 'd1' });
      await service.createDrena({
        code: '  DR2 ',
        nom: '  Bouaké ',
        villeSiege: undefined,
      });
      expect(drenaModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'DR2',
          nom: 'Bouaké',
          villeSiege: null,
        }),
      );
    });
  });

  describe('updateDrena', () => {
    it('échoue si la DRENA est introuvable', async () => {
      drenaModel.findById.mockResolvedValue(null);
      await expect(service.updateDrena('x', { nom: 'N' })).rejects.toThrow(
        NotFoundException,
      );
    });

    it('ne met à jour que les champs fournis (et les trim)', async () => {
      drenaModel.findById.mockResolvedValue({ _id: 'd1' });
      drenaModel.findByIdAndUpdate.mockReturnValue({
        lean: () => ({
          exec: () => Promise.resolve({ _id: 'd1', nom: 'Korhogo' }),
        }),
      });
      await service.updateDrena('d1', { nom: '  Korhogo ', actif: false });
      expect(drenaModel.findByIdAndUpdate).toHaveBeenCalledWith(
        'd1',
        { $set: { nom: 'Korhogo', actif: false } },
        { returnDocument: 'after' },
      );
    });
  });

  describe('deleteDrena', () => {
    it('refuse la suppression si des IEPP sont rattachés', async () => {
      ieppModel.countDocuments.mockResolvedValue(3);
      await expect(service.deleteDrena(oid())).rejects.toThrow(
        BadRequestException,
      );
      expect(drenaModel.findByIdAndDelete).not.toHaveBeenCalled();
    });

    it('échoue si la DRENA est introuvable', async () => {
      ieppModel.countDocuments.mockResolvedValue(0);
      drenaModel.findByIdAndUpdate.mockResolvedValue(null);
      await expect(service.deleteDrena(oid())).rejects.toThrow(
        NotFoundException,
      );
    });

    it('supprime une DRENA sans IEPP rattaché', async () => {
      ieppModel.countDocuments.mockResolvedValue(0);
      drenaModel.findByIdAndUpdate.mockResolvedValue({ _id: 'd1' });
      await expect(service.deleteDrena(oid())).resolves.toEqual({
        message: 'DRENA supprimée.',
      });
    });
  });

  // ── IEPP ───────────────────────────────────────────────────────────────────

  describe('createIepp', () => {
    it('rejette une DRENA de rattachement inexistante', async () => {
      drenaModel.findById.mockResolvedValue(null);
      await expect(
        service.createIepp({ code: 'I1', nom: 'IEPP 1', drenaId: oid() }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejette un code IEPP déjà utilisé', async () => {
      drenaModel.findById.mockResolvedValue({ _id: 'd1' });
      ieppModel.findOne.mockResolvedValue({ code: 'I1' });
      await expect(
        service.createIepp({ code: 'I1', nom: 'IEPP 1', drenaId: oid() }),
      ).rejects.toThrow(ConflictException);
    });

    it('crée l’IEPP rattaché à sa DRENA', async () => {
      const drenaId = oid();
      drenaModel.findById.mockResolvedValue({ _id: 'd1' });
      ieppModel.findOne.mockResolvedValue(null);
      ieppModel.create.mockResolvedValue({ _id: 'i1' });
      await service.createIepp({ code: ' I2 ', nom: ' IEPP 2 ', drenaId });
      expect(ieppModel.create).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'I2', nom: 'IEPP 2' }),
      );
    });
  });

  describe('updateIepp', () => {
    it('échoue si l’IEPP est introuvable', async () => {
      ieppModel.findById.mockResolvedValue(null);
      await expect(service.updateIepp('x', { nom: 'N' })).rejects.toThrow(
        NotFoundException,
      );
    });

    it('rejette un rattachement vers une DRENA inexistante', async () => {
      ieppModel.findById.mockResolvedValue({ _id: 'i1' });
      drenaModel.findById.mockResolvedValue(null);
      await expect(
        service.updateIepp('i1', { drenaId: oid() }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('deleteIepp', () => {
    it('échoue si l’IEPP est introuvable', async () => {
      ieppModel.findByIdAndUpdate.mockResolvedValue(null);
      await expect(service.deleteIepp(oid())).rejects.toThrow(
        NotFoundException,
      );
    });

    it('supprime un IEPP existant', async () => {
      ieppModel.findByIdAndUpdate.mockResolvedValue({ _id: 'i1' });
      await expect(service.deleteIepp(oid())).resolves.toEqual({
        message: 'IEPP supprimé.',
      });
    });
  });

  // ── Résolution & arborescence ───────────────────────────────────────────────

  describe('resoudreRattachement', () => {
    it('renvoie le couple (codeIepp, regionDrena)', async () => {
      const drenaId = new Types.ObjectId();
      ieppModel.findById.mockReturnValue({
        lean: () => Promise.resolve({ code: 'I7', drenaId }),
      });
      drenaModel.findById.mockReturnValue({
        lean: () =>
          Promise.resolve({ _id: 'd1', nom: 'San-Pédro', actif: true }),
      });
      await expect(service.resoudreRattachement(oid())).resolves.toEqual({
        drenaId: 'd1',
        codeIepp: 'I7',
        regionDrena: 'San-Pédro',
      });
    });

    it('échoue si l’IEPP est introuvable', async () => {
      ieppModel.findById.mockReturnValue({ lean: () => Promise.resolve(null) });
      await expect(service.resoudreRattachement(oid())).rejects.toThrow(
        BadRequestException,
      );
    });

    it('échoue si la DRENA de rattachement est introuvable', async () => {
      ieppModel.findById.mockReturnValue({
        lean: () =>
          Promise.resolve({ code: 'I7', drenaId: new Types.ObjectId() }),
      });
      drenaModel.findById.mockReturnValue({
        lean: () => Promise.resolve(null),
      });
      await expect(service.resoudreRattachement(oid())).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('getArborescence', () => {
    it('imbrique les IEPP actifs sous leur DRENA', async () => {
      const d1 = new Types.ObjectId();
      const d2 = new Types.ObjectId();
      drenaModel.find.mockReturnValue({
        sort: () => ({
          lean: () =>
            Promise.resolve([
              { _id: d1, nom: 'A' },
              { _id: d2, nom: 'B' },
            ]),
        }),
      });
      ieppModel.find.mockReturnValue({
        sort: () => ({
          lean: () =>
            Promise.resolve([
              { _id: 'i1', nom: 'I1', drenaId: d1 },
              { _id: 'i2', nom: 'I2', drenaId: d2 },
              { _id: 'i3', nom: 'I3', drenaId: d1 },
            ]),
        }),
      });

      const arbre = await service.getArborescence();
      expect(arbre).toHaveLength(2);
      expect(arbre[0].iepps.map((i) => i._id)).toEqual(['i1', 'i3']);
      expect(arbre[1].iepps.map((i) => i._id)).toEqual(['i2']);
    });
  });
});
