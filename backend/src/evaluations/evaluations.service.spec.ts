import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { EvaluationsService } from './evaluations.service';
import { Trimestre, TypeEvaluation } from './evaluation.schema';

const ECOLE_ID = new Types.ObjectId();
const ELEVE_ID = new Types.ObjectId();
const SECTION_ID = new Types.ObjectId();
const SAISI_PAR = new Types.ObjectId();

/** Personnel école sans restriction de section. */
const STAFF = { userId: SAISI_PAR.toHexString(), roles: ['DIRECTEUR'] };

function fakeEleve(overrides: Record<string, unknown> = {}) {
  return {
    _id: ELEVE_ID,
    ecoleId: ECOLE_ID,
    sectionId: SECTION_ID,
    parentIds: [] as Types.ObjectId[],
    actif: true,
    ...overrides,
  };
}

/** SectionAccess factice — `null` = aucune restriction ; assert toujours OK. */
function makeSectionAccess(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    isTeacher: (roles: string[]) => roles.includes('ENSEIGNANT') || roles.includes('ATSEM'),
    getSectionIdsForUser: jest.fn().mockResolvedValue(null),
    assertSectionAllowed: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

/** PeriodeCloture factice — aucun trimestre clôturé par défaut. */
function makePeriodeCloture(
  overrides: Partial<Record<string, jest.Mock>> = {},
) {
  return {
    estCloturee: jest.fn().mockResolvedValue(false),
    assertPeriodeOuverte: jest.fn().mockResolvedValue(undefined),
    cloturer: jest.fn(),
    rouvrir: jest.fn(),
    ...overrides,
  };
}

function makeEleveModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    findById: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(fakeEleve()),
    }),
    find: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([fakeEleve()]),
    }),
    ...overrides,
  };
}

function makeEvalModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    create: jest
      .fn()
      .mockImplementation((doc) =>
        Promise.resolve({ _id: new Types.ObjectId(), ...doc }),
      ),
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    findById: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({
        _id: new Types.ObjectId(),
        ecoleId: ECOLE_ID,
        sectionId: SECTION_ID,
        bareme: 20,
      }),
    }),
    findOneAndUpdate: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({ _id: new Types.ObjectId() }),
    }),
    findOneAndDelete: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
    ...overrides,
  };
}

const baseCreateDto = {
  eleveId: ELEVE_ID.toHexString(),
  sectionId: SECTION_ID.toHexString(),
  matiere: 'Mathématiques',
  type: TypeEvaluation.DEVOIR,
  note: 15,
  bareme: 20,
  coefficient: 2,
  trimestre: Trimestre.T1,
  anneeScol: '2025-2026',
};

describe('EvaluationsService', () => {
  it('borne les notes à la classe courante sans filtrer les archives de direction', async () => {
    const model = makeEvalModel();
    const access = makeSectionAccess();
    const service = new EvaluationsService(
      model as never,
      makeEleveModel() as never,
      access as never,
      makePeriodeCloture() as never,
    );
    const school = ECOLE_ID.toHexString();
    const child = ELEVE_ID.toHexString();
    const teacher = { ...STAFF, roles: ['ENSEIGNANT'] };
    access.getSectionIdsForUser.mockResolvedValueOnce([SECTION_ID.toHexString()]);
    await service.findByEleve(child, school, '2026-2027', undefined, teacher);
    expect(access.getSectionIdsForUser).toHaveBeenCalledWith(
      teacher.userId, teacher.roles, school, '2026-2027',
    );
    expect(model.find).toHaveBeenCalledWith(
      expect.objectContaining({ sectionId: SECTION_ID }),
    );
    await service.findByEleve(child, school, '2025-2026', undefined, STAFF);
    expect(model.find).toHaveBeenLastCalledWith({
      ecoleId: ECOLE_ID, eleveId: ELEVE_ID, anneeScol: '2025-2026',
    });
  });

  it.each(['ENSEIGNANT', 'ATSEM'])('élève désactivé : refuse lecture et écriture à %s', async (role) => {
    const model = makeEvalModel();
    const students = makeEleveModel();
    students.findById().exec.mockResolvedValue(fakeEleve({ actif: false }));
    const access = makeSectionAccess();
    access.getSectionIdsForUser.mockResolvedValue([SECTION_ID.toString()]);
    const service = new EvaluationsService(
      model as never, students as never, access as never, makePeriodeCloture() as never,
    );
    const actor = { ...STAFF, roles: [role] };
    const school = ECOLE_ID.toString();
    await expect(service.findByEleve(ELEVE_ID.toString(), school, baseCreateDto.anneeScol, undefined, actor))
      .rejects.toThrow(ForbiddenException);
    await expect(service.create(school, actor, baseCreateDto)).rejects.toThrow(ForbiddenException);
    await expect(service.update('id', school, actor, { note: 12 })).rejects.toThrow(ForbiddenException);
    expect(model.find).not.toHaveBeenCalled();
    expect(model.create).not.toHaveBeenCalled();
    expect(model.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('borne chaque écriture à l’école et signale une disparition avant mutation', async () => {
    const model = makeEvalModel();
    model.findOneAndUpdate().exec.mockResolvedValue(null);
    model.findOneAndUpdate.mockClear();
    const service = new EvaluationsService(
      model as never, makeEleveModel() as never, makeSectionAccess() as never,
      makePeriodeCloture() as never,
    );
    const school = ECOLE_ID.toString();
    await expect(service.update('id', school, STAFF, { note: 12 })).rejects.toThrow(NotFoundException);
    await expect(service.remove('id', school)).rejects.toThrow(NotFoundException);
    const filter = expect.objectContaining({ _id: 'id', ecoleId: ECOLE_ID });
    expect(model.findOneAndUpdate.mock.calls[0][0]).toEqual(filter);
    expect(model.findOneAndDelete.mock.calls[0][0]).toEqual(filter);
  });

  describe('create', () => {
    it('crée une évaluation valide', async () => {
      const evalModel = makeEvalModel();
      const eleveModel = makeEleveModel();
      const service = new EvaluationsService(
        evalModel as never,
        eleveModel as never,
        makeSectionAccess() as never,
        makePeriodeCloture() as never,
      );
      const result = await service.create(
        ECOLE_ID.toHexString(),
        STAFF,
        baseCreateDto,
      );
      expect(evalModel.create).toHaveBeenCalled();
      expect((result as { note: number }).note).toBe(15);
    });

    it('rejette une note > barème (400)', async () => {
      const service = new EvaluationsService(
        makeEvalModel() as never,
        makeEleveModel() as never,
        makeSectionAccess() as never,
        makePeriodeCloture() as never,
      );
      await expect(
        service.create(ECOLE_ID.toHexString(), STAFF, {
          ...baseCreateDto,
          note: 25,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it("rejette si la section ne correspond pas à celle de l'élève (400)", async () => {
      const service = new EvaluationsService(
        makeEvalModel() as never,
        makeEleveModel() as never,
        makeSectionAccess() as never,
        makePeriodeCloture() as never,
      );
      await expect(
        service.create(ECOLE_ID.toHexString(), STAFF, {
          ...baseCreateDto,
          sectionId: new Types.ObjectId().toHexString(),
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it("rejette si l'élève appartient à une autre école", async () => {
      const otherEcole = new Types.ObjectId();
      const eleveModel = makeEleveModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(fakeEleve({ ecoleId: otherEcole })),
        }),
      });
      const service = new EvaluationsService(
        makeEvalModel() as never,
        eleveModel as never,
        makeSectionAccess() as never,
        makePeriodeCloture() as never,
      );
      await expect(
        service.create(ECOLE_ID.toHexString(), STAFF, baseCreateDto),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejette si élève introuvable', async () => {
      const eleveModel = makeEleveModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(null),
        }),
      });
      const service = new EvaluationsService(
        makeEvalModel() as never,
        eleveModel as never,
        makeSectionAccess() as never,
        makePeriodeCloture() as never,
      );
      await expect(
        service.create(ECOLE_ID.toHexString(), STAFF, baseCreateDto),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejette la création si le trimestre est clôturé', async () => {
      const service = new EvaluationsService(
        makeEvalModel() as never,
        makeEleveModel() as never,
        makeSectionAccess() as never,
        makePeriodeCloture({
          assertPeriodeOuverte: jest
            .fn()
            .mockRejectedValue(new ForbiddenException('Trimestre clôturé')),
        }) as never,
      );
      await expect(
        service.create(ECOLE_ID.toHexString(), STAFF, baseCreateDto),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('update', () => {
    it('réserve la correction après transfert à la direction', async () => {
      const model = makeEvalModel();
      const students = makeEleveModel();
      students.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(fakeEleve({ sectionId: new Types.ObjectId() })),
      });
      const service = new EvaluationsService(
        model as never, students as never, makeSectionAccess() as never,
        makePeriodeCloture() as never,
      );
      const id = new Types.ObjectId().toHexString();
      const school = ECOLE_ID.toHexString();
      await expect(service.update(id, school, { ...STAFF, roles: ['ENSEIGNANT'] }, { note: 12 }))
        .rejects.toThrow(ForbiddenException);
      expect(model.findOneAndUpdate).not.toHaveBeenCalled();
      await service.update(id, school, STAFF, { note: 12 });
      expect(model.findOneAndUpdate).toHaveBeenCalledTimes(1);
    });

    it('rejette la correction si le trimestre est clôturé', async () => {
      const evalModel = makeEvalModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            _id: new Types.ObjectId(),
            ecoleId: ECOLE_ID,
            sectionId: SECTION_ID,
            bareme: 20,
            anneeScol: '2025-2026',
            trimestre: Trimestre.T1,
          }),
        }),
      });
      const service = new EvaluationsService(
        evalModel as never,
        makeEleveModel() as never,
        makeSectionAccess() as never,
        makePeriodeCloture({
          assertPeriodeOuverte: jest
            .fn()
            .mockRejectedValue(new ForbiddenException('Trimestre clôturé')),
        }) as never,
      );
      await expect(
        service.update(
          new Types.ObjectId().toHexString(),
          ECOLE_ID.toHexString(),
          STAFF,
          { note: 10 },
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    // Non-régression : la revalidation note ≤ barème ne se déclenchait que
    // si `note` était présente dans le PATCH. Un PATCH ne touchant que le
    // barème laissait une note existante (ex. 18/20) stockée au-delà du
    // nouveau barème (18/10), faussant la moyenne du bulletin.
    it('rejette un PATCH qui ne modifie que le barème si la note existante le dépasserait', async () => {
      const evalModel = makeEvalModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            _id: new Types.ObjectId(),
            ecoleId: ECOLE_ID,
            sectionId: SECTION_ID,
            bareme: 20,
            note: 18,
            anneeScol: '2025-2026',
            trimestre: Trimestre.T1,
          }),
        }),
      });
      const service = new EvaluationsService(
        evalModel as never,
        makeEleveModel() as never,
        makeSectionAccess() as never,
        makePeriodeCloture() as never,
      );

      await expect(
        service.update(
          new Types.ObjectId().toHexString(),
          ECOLE_ID.toHexString(),
          STAFF,
          { bareme: 10 },
        ),
      ).rejects.toThrow(BadRequestException);
      expect(evalModel.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('accepte un PATCH du barème seul si la note existante reste dans les bornes', async () => {
      const evalModel = makeEvalModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            _id: new Types.ObjectId(),
            ecoleId: ECOLE_ID,
            sectionId: SECTION_ID,
            bareme: 20,
            note: 8,
            anneeScol: '2025-2026',
            trimestre: Trimestre.T1,
          }),
        }),
      });
      const service = new EvaluationsService(
        evalModel as never,
        makeEleveModel() as never,
        makeSectionAccess() as never,
        makePeriodeCloture() as never,
      );

      await service.update(
        new Types.ObjectId().toHexString(),
        ECOLE_ID.toHexString(),
        STAFF,
        { bareme: 10 },
      );
      expect(evalModel.findOneAndUpdate).toHaveBeenCalled();
    });
  });

  describe('getBulletinTrimestre — calcul de moyenne pondérée', () => {
    it('calcule la moyenne par matière puis générale (coefficients différents)', async () => {
      // Élève avec 2 matières :
      //   Maths : coef 4, deux notes 15/20 et 12/20 → moy 13.5
      //   Français : coef 3, une note 14/20 → moy 14
      // Moyenne générale = (13.5 * 4 + 14 * 3) / 7 = (54 + 42) / 7 = 13.71
      const evals = [
        {
          matiere: 'Maths',
          note: 15,
          bareme: 20,
          coefficient: 4,
          eleveId: ELEVE_ID,
          sectionId: SECTION_ID,
        },
        {
          matiere: 'Maths',
          note: 12,
          bareme: 20,
          coefficient: 4,
          eleveId: ELEVE_ID,
          sectionId: SECTION_ID,
        },
        {
          matiere: 'Français',
          note: 14,
          bareme: 20,
          coefficient: 3,
          eleveId: ELEVE_ID,
          sectionId: SECTION_ID,
        },
      ];
      const evalModel = makeEvalModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(evals),
        }),
      });
      const service = new EvaluationsService(
        evalModel as never,
        makeEleveModel() as never,
        makeSectionAccess() as never,
        makePeriodeCloture() as never,
      );
      const bulletin = await service.getBulletinTrimestre(
        ELEVE_ID.toHexString(),
        ECOLE_ID.toHexString(),
        '2025-2026',
        Trimestre.T1,
        false,
        STAFF,
      );
      expect(bulletin.parMatiere).toHaveLength(2);
      const maths = bulletin.parMatiere.find((m) => m.matiere === 'Maths')!;
      expect(maths.moyenne).toBe(13.5);
      expect(maths.coefficient).toBe(4);
      expect(maths.notes).toBe(2);
      const francais = bulletin.parMatiere.find(
        (m) => m.matiere === 'Français',
      )!;
      expect(francais.moyenne).toBe(14);
      expect(bulletin.moyenneGenerale).toBeCloseTo(13.71, 2);
    });

    it('ramène les notes sur 20 si le barème est différent', async () => {
      // Note de 8/10 → équivaut à 16/20
      const evals = [
        {
          matiere: 'EPS',
          note: 8,
          bareme: 10,
          coefficient: 1,
          eleveId: ELEVE_ID,
          sectionId: SECTION_ID,
        },
      ];
      const evalModel = makeEvalModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(evals),
        }),
      });
      const service = new EvaluationsService(
        evalModel as never,
        makeEleveModel() as never,
        makeSectionAccess() as never,
        makePeriodeCloture() as never,
      );
      const bulletin = await service.getBulletinTrimestre(
        ELEVE_ID.toHexString(),
        ECOLE_ID.toHexString(),
        '2025-2026',
        Trimestre.T1,
        false,
        STAFF,
      );
      expect(bulletin.parMatiere[0].moyenne).toBe(16);
      expect(bulletin.moyenneGenerale).toBe(16);
    });

    it('retourne moyenne 0 si aucune évaluation', async () => {
      const service = new EvaluationsService(
        makeEvalModel() as never,
        makeEleveModel() as never,
        makeSectionAccess() as never,
        makePeriodeCloture() as never,
      );
      const bulletin = await service.getBulletinTrimestre(
        ELEVE_ID.toHexString(),
        ECOLE_ID.toHexString(),
        '2025-2026',
        Trimestre.T1,
        false,
        STAFF,
      );
      expect(bulletin.parMatiere).toHaveLength(0);
      expect(bulletin.moyenneGenerale).toBe(0);
    });
  });

  describe('classementSection — rang dans la classe', () => {
    it('attribue un rang correct avec gestion des ex-aequo (dense)', async () => {
      const e1 = new Types.ObjectId();
      const e2 = new Types.ObjectId();
      const e3 = new Types.ObjectId();
      const zero = new Types.ObjectId();
      const absent = new Types.ObjectId();
      const eleveModel = makeEleveModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest
            .fn()
            .mockResolvedValue([e1, e2, e3, absent, zero].map((_id) => ({ _id }))),
        }),
      });
      const evals = [
        {
          matiere: 'M',
          note: 18,
          bareme: 20,
          coefficient: 1,
          eleveId: e1,
          sectionId: SECTION_ID,
        },
        {
          matiere: 'M',
          note: 15,
          bareme: 20,
          coefficient: 1,
          eleveId: e2,
          sectionId: SECTION_ID,
        },
        {
          matiere: 'M',
          note: 15,
          bareme: 20,
          coefficient: 1,
          eleveId: e3,
          sectionId: SECTION_ID,
        },
        { matiere: 'M', note: 0, bareme: 20, coefficient: 1, eleveId: zero, sectionId: SECTION_ID },
      ];
      const evalModel = makeEvalModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(evals),
        }),
      });
      const service = new EvaluationsService(
        evalModel as never,
        eleveModel as never,
        makeSectionAccess() as never,
        makePeriodeCloture() as never,
      );
      const rangs = await service.classementSection(
        SECTION_ID.toHexString(),
        ECOLE_ID.toHexString(),
        '2025-2026',
        Trimestre.T1,
        STAFF,
      );
      expect(rangs).toHaveLength(5);
      expect(rangs[3]).toMatchObject({ eleveId: zero.toString(), rang: 3, moyenne: 0 });
      expect(rangs[4]).toMatchObject({ eleveId: absent.toString(), rang: null, nbNotes: 0 });
      expect(rangs[0].rang).toBe(1);
      expect(rangs[0].moyenne).toBe(18);
      // Les deux suivants ex-aequo, même rang
      expect(rangs[1].rang).toBe(2);
      expect(rangs[2].rang).toBe(2);
      expect(rangs[1].moyenne).toBe(15);
      expect(rangs[2].moyenne).toBe(15);
    });
  });

  describe('update et remove — isolation tenant', () => {
    it("rejette update sur évaluation d'une autre école", async () => {
      const otherEcole = new Types.ObjectId();
      const evalModel = makeEvalModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            _id: new Types.ObjectId(),
            ecoleId: otherEcole,
            sectionId: SECTION_ID,
            bareme: 20,
          }),
        }),
      });
      const service = new EvaluationsService(
        evalModel as never,
        makeEleveModel() as never,
        makeSectionAccess() as never,
        makePeriodeCloture() as never,
      );
      await expect(
        service.update('eval-id', ECOLE_ID.toHexString(), STAFF, { note: 10 }),
      ).rejects.toThrow(ForbiddenException);
    });

    it("rejette remove sur évaluation d'une autre école", async () => {
      const otherEcole = new Types.ObjectId();
      const evalModel = makeEvalModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            _id: new Types.ObjectId(),
            ecoleId: otherEcole,
          }),
        }),
      });
      const service = new EvaluationsService(
        evalModel as never,
        makeEleveModel() as never,
        makeSectionAccess() as never,
        makePeriodeCloture() as never,
      );
      await expect(
        service.remove('eval-id', ECOLE_ID.toHexString()),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejette remove si le trimestre est clôturé', async () => {
      const evalModel = makeEvalModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            _id: new Types.ObjectId(),
            ecoleId: ECOLE_ID,
            anneeScol: '2025-2026',
            trimestre: Trimestre.T1,
          }),
        }),
      });
      const service = new EvaluationsService(
        evalModel as never,
        makeEleveModel() as never,
        makeSectionAccess() as never,
        makePeriodeCloture({
          assertPeriodeOuverte: jest
            .fn()
            .mockRejectedValue(new ForbiddenException('Trimestre clôturé')),
        }) as never,
      );
      await expect(
        service.remove('eval-id', ECOLE_ID.toHexString()),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('findByEleve — RBAC parent', () => {
    it("rejette si parent demande un élève qui n'est pas le sien", async () => {
      const parentId = new Types.ObjectId();
      const otherParent = new Types.ObjectId();
      const eleveModel = makeEleveModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest
            .fn()
            .mockResolvedValue(fakeEleve({ parentIds: [otherParent] })),
        }),
      });
      const service = new EvaluationsService(
        makeEvalModel() as never,
        eleveModel as never,
        makeSectionAccess() as never,
        makePeriodeCloture() as never,
      );
      await expect(
        service.findByEleve(
          ELEVE_ID.toHexString(),
          ECOLE_ID.toHexString(),
          '2025-2026',
          Trimestre.T1,
          { userId: parentId.toHexString(), roles: ['PARENT'] },
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
