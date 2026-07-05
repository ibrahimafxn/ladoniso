import { NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { FacilityService } from './facility.service';
import { TypeLocal, UsageLocal } from './facility.schema';

const ECOLE_ID = new Types.ObjectId().toHexString();
const FACILITY_ID = new Types.ObjectId().toHexString();

function leanExec<T>(value: T) {
  return { lean: () => ({ exec: () => Promise.resolve(value) }) };
}

describe('FacilityService', () => {
  it('create() normalise l’équipement legacy, infère usage et définit des valeurs par défaut', async () => {
    const facilityModel = {
      create: jest.fn().mockResolvedValue({ created: true }),
    } as any;
    const service = new FacilityService(facilityModel, {} as any);

    await service.create(ECOLE_ID, {
      nom: 'Salle polyvalente',
      type: TypeLocal.SALLE_CLASSE,
      equipements: ['Tableau', ' ', 'Ventilateur'],
      niveauUrgence: 'normal',
    } as any);

    expect(facilityModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        ecoleId: expect.any(Types.ObjectId),
        nom: 'Salle polyvalente',
        type: TypeLocal.SALLE_CLASSE,
        usage: UsageLocal.PEDAGOGIQUE,
        etat: 'bon',
        equipements: ['Tableau', ' ', 'Ventilateur'],
        equipementsDetails: [
          { nom: 'Tableau', quantite: 1, etat: 'bon' },
          { nom: 'Ventilateur', quantite: 1, etat: 'bon' },
        ],
        besoinUrgent: false,
        niveauUrgence: 'normal',
        photosJustificatives: [],
      }),
    );
  });

  it('create() utilise equipementsDetails explicites si fournis', async () => {
    const facilityModel = {
      create: jest.fn().mockResolvedValue({ created: true }),
    } as any;
    const service = new FacilityService(facilityModel, {} as any);

    await service.create(ECOLE_ID, {
      nom: 'Bureau direction',
      type: TypeLocal.BUREAU,
      usage: UsageLocal.ADMINISTRATIF,
      equipementsDetails: [{ nom: 'Ordinateur', quantite: 2, etat: 'bon' }],
      besoinUrgent: true,
      niveauUrgence: 'urgent',
    } as any);

    expect(facilityModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        usage: UsageLocal.ADMINISTRATIF,
        equipements: ['Ordinateur'],
        equipementsDetails: [{ nom: 'Ordinateur', quantite: 2, etat: 'bon' }],
        besoinUrgent: true,
        niveauUrgence: 'urgent',
      }),
    );
  });

  it('findAll() retourne les locaux actifs de l’ecole', async () => {
    const facilityModel = {
      find: jest.fn().mockReturnValue(leanExec([{ nom: 'Local 1' }])),
    } as any;
    const service = new FacilityService(facilityModel, {} as any);

    expect(await service.findAll(ECOLE_ID)).toEqual([{ nom: 'Local 1' }]);
    const filter = facilityModel.find.mock.calls[0][0] as Record<
      string,
      unknown
    >;
    expect(filter).toMatchObject({ actif: true });
  });

  it('update() met à jour les équipements legacy et retourne le document', async () => {
    const updated = { _id: FACILITY_ID, nom: 'Salle mise à jour' };
    const facilityModel = {
      findOneAndUpdate: jest.fn().mockResolvedValue(updated),
    } as any;
    const service = new FacilityService(facilityModel, {} as any);

    expect(
      await service.update(ECOLE_ID, FACILITY_ID, {
        equipements: ['Chaise', 'Table'],
      }),
    ).toBe(updated);

    const [filter, update] = facilityModel.findOneAndUpdate.mock.calls[0];
    expect(filter._id).toBeInstanceOf(Types.ObjectId);
    expect(update.$set).toEqual(
      expect.objectContaining({
        equipements: ['Chaise', 'Table'],
        equipementsDetails: [
          { nom: 'Chaise', quantite: 1, etat: 'bon' },
          { nom: 'Table', quantite: 1, etat: 'bon' },
        ],
      }),
    );
  });

  it('update() lève NotFoundException si le local est introuvable', async () => {
    const facilityModel = {
      findOneAndUpdate: jest.fn().mockResolvedValue(null),
    } as any;
    const service = new FacilityService(facilityModel, {} as any);

    await expect(
      service.update(ECOLE_ID, FACILITY_ID, { nom: 'X' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('remove() met actif=false et ne lève pas si un document a été trouvé', async () => {
    const facilityModel = {
      updateOne: jest.fn().mockResolvedValue({ matchedCount: 1 }),
    } as any;
    const service = new FacilityService(facilityModel, {} as any);

    await expect(
      service.remove(ECOLE_ID, FACILITY_ID),
    ).resolves.toBeUndefined();
    expect(facilityModel.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({}),
      { $set: { actif: false } },
    );
  });

  it('remove() lève NotFoundException quand aucun local n’est trouvé', async () => {
    const facilityModel = {
      updateOne: jest.fn().mockResolvedValue({ matchedCount: 0 }),
    } as any;
    const service = new FacilityService(facilityModel, {} as any);

    await expect(service.remove(ECOLE_ID, FACILITY_ID)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('getNationalSummary() retourne zéro quand aucune école', async () => {
    const schoolModel = {
      find: jest.fn().mockReturnValue({ select: () => leanExec([]) }),
    } as any;
    const service = new FacilityService({} as any, schoolModel);

    expect(await service.getNationalSummary('DRENA Test')).toEqual({
      totalEcoles: 0,
      totalLocaux: 0,
      parEtat: {},
      urgences: [],
      ecoles: [],
    });
  });

  it('getNationalSummary() agrège les locaux, états et urgences par école', async () => {
    const schoolId = new Types.ObjectId();
    const schoolModel = {
      find: jest.fn().mockReturnValue({
        select: () =>
          leanExec([
            {
              _id: schoolId,
              nom: 'École A',
              ville: 'Ville A',
              regionDrena: 'DRENA A',
              codeIepp: 'IEPP A',
            },
          ]),
      }),
    } as any;
    const facilityModel = {
      find: jest.fn().mockReturnValue(
        leanExec([
          {
            _id: new Types.ObjectId(),
            ecoleId: schoolId,
            nom: 'Salle 1',
            type: TypeLocal.SALLE_CLASSE,
            etat: 'degrade',
            niveauUrgence: 'urgent',
            besoinUrgent: false,
            capacite: 30,
          },
        ]),
      ),
    } as any;
    const service = new FacilityService(facilityModel, schoolModel);

    const summary = await service.getNationalSummary('DRENA A');
    expect(summary).toMatchObject({
      totalEcoles: 1,
      totalLocaux: 1,
      parEtat: { degrade: 1 },
      urgences: [expect.objectContaining({ nom: 'Salle 1' })],
      ecoles: [
        expect.objectContaining({
          nom: 'École A',
          totalLocaux: 1,
          classes: 1,
          capacite: 30,
          degrade: 1,
          urgents: 1,
        }),
      ],
    });
  });
});
