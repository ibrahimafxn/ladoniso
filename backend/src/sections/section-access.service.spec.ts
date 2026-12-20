import { ForbiddenException } from '@nestjs/common';
import { Types } from 'mongoose';
import { SectionAccessService } from './section-access.service';

describe('SectionAccessService', () => {
  const userId = new Types.ObjectId().toHexString();
  const ecoleId = new Types.ObjectId().toHexString();
  const sectionId = new Types.ObjectId().toHexString();

  function makeModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
    return {
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([]),
      }),
      findOne: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({ _id: new Types.ObjectId() }),
      }),
      ...overrides,
    } as any;
  }

  it('retourne null pour un utilisateur non enseignant', async () => {
    const service = new SectionAccessService(makeModel());
    await expect(
      service.getSectionIdsForUser(userId, ['DIRECTEUR'], ecoleId),
    ).resolves.toBeNull();
  });

  it('retourne [] si objectId invalide pour un enseignant', async () => {
    const service = new SectionAccessService(makeModel());
    await expect(
      service.getSectionIdsForUser('bad', ['ENSEIGNANT'], 'bad'),
    ).resolves.toEqual([]);
  });

  it('retourne les sections assignées', async () => {
    const model = makeModel({
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest
          .fn()
          .mockResolvedValue([{ _id: new Types.ObjectId().toHexString() }]),
      }),
    });
    const service = new SectionAccessService(model);
    await expect(
      service.getSectionIdsForUser(userId, ['ENSEIGNANT'], ecoleId),
    ).resolves.toEqual([expect.any(String)]);
    expect(model.find).toHaveBeenCalledWith({
      ecoleId: new Types.ObjectId(ecoleId),
      enseignantId: new Types.ObjectId(userId),
      active: true,
    });
  });

  it('résout les sections pour un non enseignant', async () => {
    const service = new SectionAccessService(makeModel());
    await expect(
      service.resolveAllowedSections(userId, ['DIRECTEUR'], ecoleId),
    ).resolves.toBeNull();
    await expect(
      service.resolveAllowedSections(userId, ['DIRECTEUR'], ecoleId, sectionId),
    ).resolves.toEqual([sectionId]);
  });

  it('rejette si la section demandée n’est pas autorisée', async () => {
    const model = makeModel({
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([]),
      }),
    });
    const service = new SectionAccessService(model);
    await expect(
      service.resolveAllowedSections(
        userId,
        ['ENSEIGNANT'],
        ecoleId,
        sectionId,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('assertSectionAllowed ne fait rien pour un enseignant autorisé', async () => {
    const model = makeModel({
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([{ _id: sectionId }]),
      }),
    });
    const service = new SectionAccessService(model);
    await expect(
      service.assertSectionAllowed(userId, ['ENSEIGNANT'], ecoleId, sectionId),
    ).resolves.toBeUndefined();
  });

  it('assertSectionAllowed rejette une section hors périmètre', async () => {
    const model = makeModel({
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([]),
      }),
    });
    const service = new SectionAccessService(model);
    await expect(
      service.assertSectionAllowed(userId, ['ENSEIGNANT'], ecoleId, sectionId),
    ).rejects.toThrow(ForbiddenException);
  });
});
