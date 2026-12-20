import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AppreciationsService } from './appreciations.service';
import { Appreciation } from './appreciation.schema';
import { Eleve } from '../eleves/eleve.schema';
import { SectionAccessService } from '../sections/section-access.service';
import { Role } from '../common/enums/roles.enum';

const ecoleId = new Types.ObjectId().toString();
const eleveId = new Types.ObjectId().toString();
const parentId = new Types.ObjectId().toString();

const leanExec = (d: unknown) => ({
  lean: () => ({ exec: () => Promise.resolve(d) }),
});
const selLeanExec = (d: unknown) => ({ select: () => leanExec(d) });
const sortLeanExec = (d: unknown) => ({ sort: () => leanExec(d) });

const teacher = { userId: 'teacher-1', roles: [Role.ENSEIGNANT] };
const parent = { userId: parentId, roles: [Role.PARENT] };
const directeur = { userId: 'dir-1', roles: [Role.DIRECTEUR] };

/** Élève de `ecoleId`, section sec1, enfant de `parentId`. */
function eleveFixture(over: Record<string, unknown> = {}) {
  return {
    ecoleId: { toString: () => ecoleId },
    sectionId: { toString: () => 'sec1' },
    parentIds: [{ toString: () => parentId }],
    ...over,
  };
}

describe('AppreciationsService', () => {
  let service: AppreciationsService;
  let model: Record<string, jest.Mock>;
  let eleveModel: Record<string, jest.Mock>;
  let sectionAccess: { getSectionIdsForUser: jest.Mock };

  beforeEach(async () => {
    model = {
      find: jest.fn(),
      findOneAndUpdate: jest.fn(),
      findById: jest.fn(),
      deleteOne: jest.fn().mockResolvedValue({ deletedCount: 1 }),
    };
    eleveModel = { findById: jest.fn() };
    sectionAccess = { getSectionIdsForUser: jest.fn().mockResolvedValue(null) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AppreciationsService,
        { provide: getModelToken(Appreciation.name), useValue: model },
        { provide: getModelToken(Eleve.name), useValue: eleveModel },
        { provide: SectionAccessService, useValue: sectionAccess },
      ],
    }).compile();

    service = module.get(AppreciationsService);
  });

  // ── Contrôle d'accès (loadEleveScope + assertAccesEleve) ────────────────────
  it('refuse un élève introuvable', async () => {
    eleveModel.findById.mockReturnValue(selLeanExec(null));
    await expect(
      service.findByEleve(eleveId, ecoleId, teacher),
    ).rejects.toThrow(NotFoundException);
  });

  it('bloque le cross-tenant (autre école)', async () => {
    eleveModel.findById.mockReturnValue(
      selLeanExec(eleveFixture({ ecoleId: { toString: () => 'autre' } })),
    );
    await expect(
      service.findByEleve(eleveId, ecoleId, teacher),
    ).rejects.toThrow(ForbiddenException);
  });

  it('interdit à un parent un élève qui n’est pas le sien', async () => {
    eleveModel.findById.mockReturnValue(
      selLeanExec(eleveFixture({ parentIds: [{ toString: () => 'autre' }] })),
    );
    await expect(service.findByEleve(eleveId, ecoleId, parent)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('refuse un enseignant hors de ses sections', async () => {
    eleveModel.findById.mockReturnValue(selLeanExec(eleveFixture()));
    sectionAccess.getSectionIdsForUser.mockResolvedValue(['autre-section']);
    await expect(
      service.findByEleve(eleveId, ecoleId, teacher),
    ).rejects.toThrow(ForbiddenException);
  });

  // ── findByEleve ─────────────────────────────────────────────────────────────
  it('findByEleve autorise un parent pour son enfant et trie par date', async () => {
    eleveModel.findById.mockReturnValue(selLeanExec(eleveFixture()));
    model.find.mockReturnValue(sortLeanExec([{ _id: 'a1' }]));
    await expect(
      service.findByEleve(eleveId, ecoleId, parent),
    ).resolves.toEqual([{ _id: 'a1' }]);
    expect(model.find.mock.calls[0][0]).not.toHaveProperty('periode');
  });

  it('findByEleve applique le filtre période quand fourni', async () => {
    eleveModel.findById.mockReturnValue(selLeanExec(eleveFixture()));
    sectionAccess.getSectionIdsForUser.mockResolvedValue(['sec1']);
    model.find.mockReturnValue(sortLeanExec([]));
    await service.findByEleve(eleveId, ecoleId, teacher, 'T1');
    expect(model.find.mock.calls[0][0]).toMatchObject({ periode: 'T1' });
  });

  // ── upsert ──────────────────────────────────────────────────────────────────
  it('upsert enregistre le texte, la période et l’auteur (upsert)', async () => {
    eleveModel.findById.mockReturnValue(selLeanExec(eleveFixture()));
    sectionAccess.getSectionIdsForUser.mockResolvedValue(['sec1']);
    model.findOneAndUpdate.mockReturnValue(leanExec({ _id: 'a1' }));

    await service.upsert(eleveId, ecoleId, 'T2', 'Très bon trimestre', teacher);

    const [filter, update, options] = model.findOneAndUpdate.mock.calls[0];
    expect(filter).toMatchObject({ periode: 'T2' });
    expect(options).toEqual({ upsert: true, returnDocument: 'after' });
    expect(update.$set).toMatchObject({
      periode: 'T2',
      texte: 'Très bon trimestre',
      auteurId: 'teacher-1',
    });
  });

  // ── remove ──────────────────────────────────────────────────────────────────
  it('remove refuse une appréciation introuvable', async () => {
    model.findById.mockReturnValue(leanExec(null));
    await expect(
      service.remove(new Types.ObjectId().toString(), ecoleId, teacher),
    ).rejects.toThrow(NotFoundException);
  });

  it('remove bloque le cross-tenant', async () => {
    model.findById.mockReturnValue(
      leanExec({ ecoleId: { toString: () => 'autre' }, auteurId: 'teacher-1' }),
    );
    await expect(
      service.remove(new Types.ObjectId().toString(), ecoleId, teacher),
    ).rejects.toThrow(ForbiddenException);
  });

  it('remove interdit à un enseignant de supprimer l’appréciation d’un autre', async () => {
    model.findById.mockReturnValue(
      leanExec({
        ecoleId: { toString: () => ecoleId },
        auteurId: 'autre-prof',
      }),
    );
    await expect(
      service.remove(new Types.ObjectId().toString(), ecoleId, teacher),
    ).rejects.toThrow(ForbiddenException);
    expect(model.deleteOne).not.toHaveBeenCalled();
  });

  it('remove autorise l’auteur enseignant à supprimer la sienne', async () => {
    const id = new Types.ObjectId().toString();
    model.findById.mockReturnValue(
      leanExec({ eleveId, ecoleId: { toString: () => ecoleId }, auteurId: 'teacher-1' }),
    );
    eleveModel.findById.mockReturnValue(selLeanExec(eleveFixture()));
    sectionAccess.getSectionIdsForUser.mockResolvedValue(['sec1']);
    await expect(service.remove(id, ecoleId, teacher)).resolves.toEqual({
      deleted: true,
    });
    expect(model.deleteOne).toHaveBeenCalled();
  });

  it('interdit la suppression après retrait de la classe', async () => {
    model.findById.mockReturnValue(leanExec({ eleveId, ecoleId, auteurId: teacher.userId }));
    eleveModel.findById.mockReturnValue(selLeanExec(eleveFixture()));
    sectionAccess.getSectionIdsForUser.mockResolvedValue([]);
    await expect(service.remove(new Types.ObjectId().toString(), ecoleId, teacher))
      .rejects.toThrow(ForbiddenException);
    expect(model.deleteOne).not.toHaveBeenCalled();
  });

  it('remove autorise un DIRECTEUR à supprimer celle d’un tiers de son école', async () => {
    const id = new Types.ObjectId().toString();
    model.findById.mockReturnValue(
      leanExec({ ecoleId: { toString: () => ecoleId }, auteurId: 'un-prof' }),
    );
    await expect(service.remove(id, ecoleId, directeur)).resolves.toEqual({
      deleted: true,
    });
    expect(model.deleteOne).toHaveBeenCalled();
  });
});
