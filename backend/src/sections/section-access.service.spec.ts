import { ForbiddenException } from '@nestjs/common';
import { Types } from 'mongoose';
import { SectionAccessService } from './section-access.service';

describe('SectionAccessService', () => {
  const userId = new Types.ObjectId().toHexString();
  const ecoleId = new Types.ObjectId().toHexString();
  const sectionId = new Types.ObjectId().toHexString();

  function schoolModel(years = new Map([[ecoleId, '2026-2027']])) {
    return {
      findById: (id: string) => ({
        select() { return this; },
        lean() { return this; },
        exec: async () => years.has(id) ? { anneeScolaireActive: years.get(id) } : null,
      }),
    } as never;
  }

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
    const service = new SectionAccessService(makeModel(), schoolModel());
    await expect(
      service.getSectionIdsForUser(userId, ['DIRECTEUR'], ecoleId),
    ).resolves.toBeNull();
  });

  it('retourne [] si objectId invalide pour un enseignant', async () => {
    const service = new SectionAccessService(makeModel(), schoolModel());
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
    const service = new SectionAccessService(model, schoolModel());
    await expect(
      service.getSectionIdsForUser(userId, ['ENSEIGNANT'], ecoleId),
    ).resolves.toEqual([expect.any(String)]);
    expect(model.find).toHaveBeenCalledWith({
      ecoleId: new Types.ObjectId(ecoleId),
      enseignantId: new Types.ObjectId(userId),
      active: true,
      anneeScol: '2026-2027',
    });
  });

  it('refuse une classe extérieure à la direction en lecture comme en écriture', async () => {
    const model = makeModel();
    model.findOne().exec.mockResolvedValue(null);
    const service = new SectionAccessService(model, schoolModel());
    await expect(
      service.resolveAllowedSections(userId, ['DIRECTEUR'], ecoleId, sectionId),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.assertSectionAllowed(userId, ['DIRECTEUR'], ecoleId, sectionId),
    ).rejects.toThrow(ForbiddenException);
    expect(model.findOne).toHaveBeenLastCalledWith({
      _id: new Types.ObjectId(sectionId),
      ecoleId: new Types.ObjectId(ecoleId),
    });
  });

  it('résout les sections pour un non enseignant', async () => {
    const service = new SectionAccessService(makeModel(), schoolModel());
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
    const service = new SectionAccessService(model, schoolModel());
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
    const service = new SectionAccessService(model, schoolModel());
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
    const service = new SectionAccessService(model, schoolModel());
    await expect(
      service.assertSectionAllowed(userId, ['ENSEIGNANT'], ecoleId, sectionId),
    ).rejects.toThrow(ForbiddenException);
  });

  it('isole deux écoles et relit les affectations après chaque changement', async () => {
    const other = new Types.ObjectId().toHexString();
    const years = new Map([[ecoleId, '2026-2027'], [other, '2025-2026']]);
    const row = {
      _id: sectionId, ecoleId, enseignantId: userId, active: true,
      anneeScol: '2026-2027',
    };
    const next = new Types.ObjectId().toHexString();
    const otherId = new Types.ObjectId().toHexString();
    const rows = [
      row,
      { ...row, _id: next, anneeScol: '2027-2028' },
      { ...row, _id: otherId, ecoleId: other, anneeScol: '2025-2026' },
      { ...row, _id: new Types.ObjectId().toHexString(), active: false },
    ];
    const model = makeModel({
      find: jest.fn().mockImplementation((filter: Record<string, unknown>) => ({
        select() { return this; },
        lean() { return this; },
        exec: async () => rows.filter((r) =>
          Object.entries(filter).every(([key, value]) =>
            String(r[key as keyof typeof row]) === String(value),
          ),
        ),
      })),
    });
    const service = new SectionAccessService(model, schoolModel(years));
    const read = (school: string) =>
      service.resolveAllowedSections(userId, ['ENSEIGNANT'], school);
    expect(await read(ecoleId)).toEqual([sectionId]);
    expect(await read(other)).toEqual([otherId]);
    await expect(
      service.assertSectionAllowed(userId, ['ATSEM'], ecoleId, otherId),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.assertSectionAllowed(userId, ['ENSEIGNANT'], ecoleId, sectionId, '2025-2026'),
    ).rejects.toThrow(ForbiddenException);
    row.enseignantId = new Types.ObjectId().toHexString();
    expect(await read(ecoleId)).toEqual([]);
    row.enseignantId = userId;
    years.set(ecoleId, '2027-2028');
    expect(await read(ecoleId)).toEqual([next]);
    expect(await read(other)).toEqual([otherId]);
  });
});
