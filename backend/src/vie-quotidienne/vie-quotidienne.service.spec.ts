import { MealDayService } from '../cantine/meal-day.service';
import { CantineRepas } from '../cantine/cantine-repas.schema';
import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { VieQuotidienneService } from './vie-quotidienne.service';
import { VieQuotidienne } from './vie-quotidienne.schema';
import { Eleve } from '../eleves/eleve.schema';
import { SectionAccessService } from '../sections/section-access.service';
import { Role } from '../common/enums/roles.enum';

const ecoleId = new Types.ObjectId().toString();
const eleveId = new Types.ObjectId().toString();
const parentId = new Types.ObjectId().toString();
// Sections converties en ObjectId par le service → identifiants hex valides requis.
const secOid = new Types.ObjectId().toString();

const leanExec = (d: unknown) => ({
  lean: () => ({ exec: () => Promise.resolve(d) }),
});
const selLeanExec = (d: unknown) => ({ select: () => leanExec(d) });

const teacher = { userId: 'teacher-1', roles: [Role.ENSEIGNANT] };
const parent = { userId: parentId, roles: [Role.PARENT] };

/** Élève appartenant à `ecoleId`, section sec1, enfant de `parentId`. */
function eleveFixture(over: Record<string, unknown> = {}) {
  return {
    ecoleId: { toString: () => ecoleId },
    sectionId: { toString: () => 'sec1' },
    parentIds: [{ toString: () => parentId }],
    ...over,
  };
}

describe('VieQuotidienneService', () => {
  let service: VieQuotidienneService;
  let model: Record<string, jest.Mock>;
  let eleveModel: Record<string, jest.Mock>;
  let sectionAccess: { getSectionIdsForUser: jest.Mock };

  beforeEach(async () => {
    model = {
      findOneAndUpdate: jest.fn(),
      findOne: jest.fn(),
      find: jest.fn(),
    };
    eleveModel = { findById: jest.fn(), find: jest.fn() };
    sectionAccess = { getSectionIdsForUser: jest.fn().mockResolvedValue(null) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        VieQuotidienneService,
        {
          provide: MealDayService,
          useValue: {
            write: (
              _school: string,
              _date: string,
              _key: string,
              work: () => Promise<unknown>,
            ) => work(),
          },
        },
        {
          provide: getModelToken(CantineRepas.name),
          useValue: {
            find: () => ({
              select: () => ({
                sort: () => ({ limit: jest.fn(), ...leanExec([]) }),
              }),
            }),
          },
        },
        { provide: getModelToken(VieQuotidienne.name), useValue: model },
        { provide: getModelToken(Eleve.name), useValue: eleveModel },
        { provide: SectionAccessService, useValue: sectionAccess },
      ],
    }).compile();

    service = module.get<VieQuotidienneService>(VieQuotidienneService);
  });

  // ── Contrôle d'accès (assertAccesEleve via getByEleveDate) ──────────────────

  it('refuse un élève introuvable', async () => {
    eleveModel.findById.mockReturnValue(selLeanExec(null));
    await expect(
      service.getByEleveDate(eleveId, '2026-01-10', ecoleId, teacher),
    ).rejects.toThrow(NotFoundException);
  });

  it('bloque l’accès cross-tenant (autre école)', async () => {
    eleveModel.findById.mockReturnValue(
      selLeanExec(eleveFixture({ ecoleId: { toString: () => 'autre-ecole' } })),
    );
    await expect(
      service.getByEleveDate(eleveId, '2026-01-10', ecoleId, teacher),
    ).rejects.toThrow(ForbiddenException);
  });

  it('interdit à un parent l’accès à un élève qui n’est pas le sien', async () => {
    eleveModel.findById.mockReturnValue(
      selLeanExec(
        eleveFixture({ parentIds: [{ toString: () => 'autre-parent' }] }),
      ),
    );
    await expect(
      service.getByEleveDate(eleveId, '2026-01-10', ecoleId, parent),
    ).rejects.toThrow(ForbiddenException);
  });

  it('autorise un parent pour son propre enfant', async () => {
    eleveModel.findById.mockReturnValue(selLeanExec(eleveFixture()));
    model.findOne.mockReturnValue(leanExec({ eleveId, date: '2026-01-10' }));
    await expect(
      service.getByEleveDate(eleveId, '2026-01-10', ecoleId, parent),
    ).resolves.toMatchObject({ date: '2026-01-10' });
  });

  it('refuse un enseignant pour un élève hors de ses sections', async () => {
    eleveModel.findById.mockReturnValue(selLeanExec(eleveFixture()));
    sectionAccess.getSectionIdsForUser.mockResolvedValue(['autre-section']);
    await expect(
      service.getByEleveDate(eleveId, '2026-01-10', ecoleId, teacher),
    ).rejects.toThrow(ForbiddenException);
  });

  it('autorise un enseignant dont la section couvre l’élève', async () => {
    eleveModel.findById.mockReturnValue(selLeanExec(eleveFixture()));
    sectionAccess.getSectionIdsForUser.mockResolvedValue(['sec1']);
    model.findOne.mockReturnValue(leanExec(null));
    await expect(
      service.getByEleveDate(eleveId, '2026-01-10', ecoleId, teacher),
    ).resolves.toBeNull();
  });

  // ── upsert ──────────────────────────────────────────────────────────────────

  it('upsert préserve les champs omis et enregistre l’auteur', async () => {
    eleveModel.findById.mockReturnValue(selLeanExec(eleveFixture()));
    model.findOneAndUpdate.mockReturnValue(leanExec({ _id: 'vq1' }));

    await service.upsert(
      { eleveId, date: '2026-01-10', humeur: 'joyeux' } as never,
      ecoleId,
      teacher,
    );

    const [, update, options] = model.findOneAndUpdate.mock.calls[0];
    expect(options).toEqual({ upsert: true, returnDocument: 'after' });
    expect(update.$set).not.toHaveProperty('repas');
    expect(update.$set).toMatchObject({
      humeur: 'joyeux',

      auteurId: 'teacher-1',
    });
  });

  // ── getByEleve (clamp limite + filtres date) ────────────────────────────────

  it('borne la limite à 300', async () => {
    eleveModel.findById.mockReturnValue(selLeanExec(eleveFixture()));
    const limitMock = jest.fn().mockReturnValue(leanExec([]));
    model.find.mockReturnValue({ sort: () => ({ limit: limitMock }) });

    await service.getByEleve(eleveId, ecoleId, teacher, 5000);
    expect(limitMock).toHaveBeenCalledWith(300);
  });

  it('borne la limite à 1 minimum', async () => {
    eleveModel.findById.mockReturnValue(selLeanExec(eleveFixture()));
    const limitMock = jest.fn().mockReturnValue(leanExec([]));
    model.find.mockReturnValue({ sort: () => ({ limit: limitMock }) });

    await service.getByEleve(eleveId, ecoleId, teacher, { limit: 0 });
    expect(limitMock).toHaveBeenCalledWith(1);
  });

  // ── getByEcoleDate (restriction sectionnelle) ───────────────────────────────

  it('getByEcoleDate sans restriction interroge directement les entrées', async () => {
    model.find.mockReturnValue(leanExec([{ _id: 'e1' }]));
    await expect(
      service.getByEcoleDate(ecoleId, '2026-01-10'),
    ).resolves.toEqual([{ _id: 'e1' }]);
    expect(eleveModel.find).not.toHaveBeenCalled();
  });

  it('getByEcoleDate renvoie [] pour un enseignant sans section', async () => {
    await expect(
      service.getByEcoleDate(ecoleId, '2026-01-10', []),
    ).resolves.toEqual([]);
  });

  it('getByEcoleDate renvoie [] si aucune élève dans les sections autorisées', async () => {
    eleveModel.find.mockReturnValue(selLeanExec([]));
    await expect(
      service.getByEcoleDate(ecoleId, '2026-01-10', [secOid]),
    ).resolves.toEqual([]);
  });

  it('getByEcoleDate filtre les entrées sur les élèves des sections autorisées', async () => {
    eleveModel.find.mockReturnValue(selLeanExec([{ _id: 'el1' }]));
    model.find.mockReturnValue(leanExec([{ _id: 'vq1' }]));
    await expect(
      service.getByEcoleDate(ecoleId, '2026-01-10', [secOid]),
    ).resolves.toEqual([{ _id: 'vq1' }]);
  });

  // ── getHistorique (jointure élève) ──────────────────────────────────────────

  it('getHistorique renvoie [] si aucune section autorisée', async () => {
    await expect(
      service.getHistorique(ecoleId, { allowedSectionIds: [] }),
    ).resolves.toEqual([]);
  });

  it('getHistorique enrichit chaque entrée du prénom/nom de l’élève', async () => {
    eleveModel.find.mockReturnValue(
      selLeanExec([
        { _id: { toString: () => 'el1' }, prenom: 'Awa', nom: 'Koné' },
      ]),
    );
    model.find.mockReturnValue({
      sort: () =>
        leanExec([{ eleveId: { toString: () => 'el1' }, date: '2026-01-10' }]),
    });

    const res = await service.getHistorique(ecoleId, { sectionId: secOid });
    expect(res).toEqual([
      expect.objectContaining({
        elevePrenom: 'Awa',
        eleveNom: 'Koné',
        date: '2026-01-10',
      }),
    ]);
  });
});
