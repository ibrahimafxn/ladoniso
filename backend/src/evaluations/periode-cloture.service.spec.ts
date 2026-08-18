import { ForbiddenException } from '@nestjs/common';
import { Types } from 'mongoose';
import { PeriodeClotureService } from './periode-cloture.service';
import { Trimestre } from './evaluation.schema';

const ECOLE_ID = new Types.ObjectId();

function makeModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    findOne: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    findOneAndUpdate: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({ _id: new Types.ObjectId() }),
    }),
    deleteOne: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue({}) }),
    ...overrides,
  };
}

describe('PeriodeClotureService', () => {
  it("estCloturee renvoie false quand aucun trimestre n'est verrouillé", async () => {
    const service = new PeriodeClotureService(makeModel() as never);
    await expect(
      service.estCloturee(ECOLE_ID.toHexString(), '2025-2026', Trimestre.T1),
    ).resolves.toBe(false);
  });

  it('estCloturee renvoie true quand un document de clôture existe', async () => {
    const model = makeModel({
      findOne: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({ _id: new Types.ObjectId() }),
      }),
    });
    const service = new PeriodeClotureService(model as never);
    await expect(
      service.estCloturee(ECOLE_ID.toHexString(), '2025-2026', Trimestre.T1),
    ).resolves.toBe(true);
  });

  it('assertPeriodeOuverte lève ForbiddenException si le trimestre est clôturé', async () => {
    const model = makeModel({
      findOne: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({ _id: new Types.ObjectId() }),
      }),
    });
    const service = new PeriodeClotureService(model as never);
    await expect(
      service.assertPeriodeOuverte(
        ECOLE_ID.toHexString(),
        '2025-2026',
        Trimestre.T1,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('cloturer puis rouvrir bascule bien le statut (upsert / delete)', async () => {
    const model = makeModel();
    const service = new PeriodeClotureService(model as never);
    await service.cloturer(
      ECOLE_ID.toHexString(),
      '2025-2026',
      Trimestre.T1,
      new Types.ObjectId().toHexString(),
    );
    expect(model.findOneAndUpdate).toHaveBeenCalled();

    await service.rouvrir(ECOLE_ID.toHexString(), '2025-2026', Trimestre.T1);
    expect(model.deleteOne).toHaveBeenCalled();
  });
});
