import {
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { SectionsService } from './sections.service';
import { NiveauSection, SerieLycee } from './section.schema';
import { Types } from 'mongoose';

jest.mock('../facility/classroom', () => ({
  classroomFor: jest.fn(async () => ({ _id: 'room-1', aCompleter: true })),
}));

const ECOLE_ID = new Types.ObjectId();
const SECTION_ID = new Types.ObjectId();

const baseSection = {
  _id: SECTION_ID,
  ecoleId: ECOLE_ID,
  nom: 'PS A',
  niveau: NiveauSection.PS,
  enseignantId: null,
  capacite: 25,
  anneeScol: '2025-2026',
  active: true,
};

/** Personnel de direction — non soumis au cloisonnement par section. */
const STAFF_USER = {
  userId: new Types.ObjectId().toHexString(),
  roles: ['DIRECTEUR'],
};
/** Enseignant — soumis au cloisonnement par section. */
const TEACHER_USER = {
  userId: new Types.ObjectId().toHexString(),
  roles: ['ENSEIGNANT'],
};

function makeSectionModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    distinct: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    findById: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    findOne: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    findByIdAndUpdate: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    findByIdAndDelete: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    db: { transaction: (work: (session: object) => unknown) => work({}) },
    create: jest.fn().mockResolvedValue([{ toObject: () => baseSection }]),
    ...overrides,
  };
}

function makeEleveModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    find: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    aggregate: jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue([]),
    }),
    updateMany: jest.fn().mockResolvedValue({ modifiedCount: 0 }),
    ...overrides,
  };
}

function makeSchoolModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    findById: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({
        _id: ECOLE_ID,
        typeEtablissement: 'maternelle_primaire',
        anneeScolaireActive: '2026-2027',
      }),
    }),
    ...overrides,
  };
}

function makeUserModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    findOne: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({ _id: new Types.ObjectId() }),
    }),
    ...overrides,
  };
}

/**
 * Mock du SectionAccessService. Par défaut « tout autorisé » (comportement
 * d'un rôle non-enseignant). `assertSectionAllowed` peut être surchargé pour
 * simuler un enseignant hors de son périmètre.
 */
function makeSectionAccess(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    getSectionIdsForUser: jest.fn().mockResolvedValue(null),
    resolveAllowedSections: jest.fn().mockResolvedValue(null),
    assertSectionAllowed: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function makeService(
  sectionModel = makeSectionModel(),
  eleveModel = makeEleveModel(),
  sectionAccess = makeSectionAccess(),
  schoolModel = makeSchoolModel(),
  userModel = makeUserModel(),
  grilles = makeSchoolModel(),
  campagnes = {
    findOne: jest.fn().mockReturnValue(makeSchoolModel().findById()),
  },
) {
  return new SectionsService(
    sectionModel as never,
    eleveModel as never,
    schoolModel as never,
    userModel as never,
    sectionAccess as never,
    grilles as never,
    campagnes as never,
  );
}

describe('SectionsService', () => {
  it('limite les classes et la préparation aux cycles choisis par une école mixte', async () => {
    const school = makeSchoolModel();
    school.findById().exec.mockResolvedValue({
      typeEtablissement: 'mixte',
      cycles: ['primaire'],
      anneeScolaireActive: '2026-2027',
    });
    const grilles = Object.assign(makeSchoolModel(), {
      findOne: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(null),
      }),
    });
    const service = makeService(
      undefined,
      undefined,
      undefined,
      school,
      undefined,
      grilles,
    );
    const id = ECOLE_ID.toHexString();
    await expect(service.preparation(id)).resolves.toMatchObject({
      anneeSource: null,
      niveauxProposes: expect.arrayContaining(['CP', 'CP1']),
      cycles: ['primaire'],
    });
    await expect(
      service.create(
        {
          nom: 'PS A',
          niveau: NiveauSection.PS,
          capacite: 25,
          anneeScol: '2026-2027',
        },
        id,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  describe('findByEcole', () => {
    it('retourne la liste des sections', async () => {
      const model = makeSectionModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([baseSection]),
        }),
      });
      const service = makeService(model);
      const result = await service.findByEcole(ECOLE_ID.toHexString());
      expect(result).toHaveLength(1);
    });

    it('écarte les anciennes classes du personnel pédagogique', async () => {
      const model = makeSectionModel();
      const service = makeService(model);
      const school = ECOLE_ID.toHexString();
      const teacher = TEACHER_USER.userId;
      for (const scope of [teacher, { enseignantId: teacher }]) {
        expect(await service.findByEcole(school, '2025-2026', scope)).toEqual(
          [],
        );
      }
      expect(model.find).not.toHaveBeenCalled();
      await service.findByEcole(school, undefined, teacher);
      expect(model.find).toHaveBeenCalledWith({
        ecoleId: ECOLE_ID,
        active: true,
        enseignantId: new Types.ObjectId(teacher),
        anneeScol: '2026-2027',
      });
    });

    it('filtre par anneeScol si fournie', async () => {
      const model = makeSectionModel();
      const service = makeService(model);
      await service.findByEcole(ECOLE_ID.toHexString(), '2025-2026');
      const filter = model.find.mock.calls[0][0] as { anneeScol: string };
      expect(filter.anneeScol).toBe('2025-2026');
    });

    it('filtre les sections par enfants actifs du parent', async () => {
      const parentId = new Types.ObjectId().toHexString();
      const model = makeSectionModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([baseSection]),
        }),
      });
      const eleveModel = makeEleveModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest
            .fn()
            .mockResolvedValue([
              { sectionId: SECTION_ID },
              { sectionId: SECTION_ID },
            ]),
        }),
      });
      const service = makeService(model, eleveModel);

      await service.findByEcole(ECOLE_ID.toHexString(), '2025-2026', {
        parentId,
      });

      expect(eleveModel.find).toHaveBeenCalledWith(
        expect.objectContaining({
          ecoleId: expect.any(Types.ObjectId),
          parentIds: expect.any(Types.ObjectId),
          actif: true,
        }),
      );
      const filter = model.find.mock.calls[0][0] as {
        _id: { $in: Types.ObjectId[] };
      };
      expect(filter._id.$in).toHaveLength(1);
      expect(filter._id.$in[0].toString()).toBe(SECTION_ID.toHexString());
    });
  });

  describe('findById', () => {
    it('lève NotFoundException si inexistant', async () => {
      const service = makeService();
      await expect(service.findById('nonexistent')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('retourne la section si existante', async () => {
      const model = makeSectionModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseSection),
        }),
      });
      const service = makeService(model);
      const result = await service.findById(SECTION_ID.toHexString());
      expect(result.nom).toBe('PS A');
    });

    it("refuse à un enseignant le détail d'une section hors de son périmètre", async () => {
      const model = makeSectionModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseSection),
        }),
      });
      const access = makeSectionAccess({
        assertSectionAllowed: jest
          .fn()
          .mockRejectedValue(new ForbiddenException()),
      });
      const service = makeService(model, makeEleveModel(), access);
      await expect(
        service.findById(
          SECTION_ID.toHexString(),
          ECOLE_ID.toHexString(),
          TEACHER_USER,
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('create', () => {
    it('refuse une série hors première et terminale', async () => {
      const model = makeSectionModel();
      await expect(
        makeService(model).create({
          ecoleId: ECOLE_ID.toHexString(),
          nom: 'PS A',
          niveau: NiveauSection.PS,
          anneeScol: '2026-2027',
          serie: SerieLycee.C,
        }),
      ).rejects.toThrow('Série réservée');
      expect(model.create).not.toHaveBeenCalled();
    });
    it('lève ConflictException si section déjà existante', async () => {
      const model = makeSectionModel({
        findOne: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseSection),
        }),
      });
      const service = makeService(model);
      await expect(
        service.create({
          ecoleId: ECOLE_ID.toHexString(),
          nom: 'PS A',
          niveau: NiveauSection.PS,
          anneeScol: '2026-2027',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('accepte CP1 en création manuelle même avec un CP unique', async () => {
      const model = makeSectionModel();
      await makeService(model).create({
        ecoleId: ECOLE_ID.toHexString(),
        nom: 'CP1 B',
        niveau: NiveauSection.CP1,
        anneeScol: '2026-2027',
      });
      expect(model.create.mock.calls[0][0][0]).toMatchObject({ niveau: 'CP1', localId: 'room-1' });
    });

    it('crée la section si aucun doublon', async () => {
      const model = makeSectionModel();
      const service = makeService(model);
      await service.create({
        ecoleId: ECOLE_ID.toHexString(),
        nom: 'GS B',
        niveau: NiveauSection.GS,
        anneeScol: '2026-2027',
      });
      expect(model.create).toHaveBeenCalled();
    });

    it('applique capacité par défaut de 25 si non fournie', async () => {
      const model = makeSectionModel();
      const service = makeService(model);
      await service.create({
        ecoleId: ECOLE_ID.toHexString(),
        nom: 'MS',
        niveau: NiveauSection.MS,
        anneeScol: '2026-2027',
      });
      const arg = model.create.mock.calls[0][0][0] as { capacite: number };
      expect(arg.capacite).toBe(25);
    });
  });

  describe('update', () => {
    it('refuse une nouvelle affectation sur une classe archivée', async () => {
      const model = makeSectionModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseSection),
        }),
      });
      await expect(
        makeService(model).update(
          SECTION_ID.toHexString(),
          { enseignantId: TEACHER_USER.userId },
          ECOLE_ID.toHexString(),
        ),
      ).rejects.toThrow('Affectation réservée');
      expect(model.findByIdAndUpdate).not.toHaveBeenCalled();
    });

    it('lève NotFoundException si section inexistante', async () => {
      const service = makeService();
      await expect(
        service.update('nonexistent', { nom: 'PS B' }, ECOLE_ID.toHexString()),
      ).rejects.toThrow(NotFoundException);
    });

    it('met à jour les champs fournis', async () => {
      const updated = { ...baseSection, capacite: 30 };
      const model = makeSectionModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseSection),
        }),
        findByIdAndUpdate: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(updated),
        }),
      });
      const service = makeService(model);
      const result = await service.update(
        SECTION_ID.toHexString(),
        { capacite: 30 },
        ECOLE_ID.toHexString(),
      );
      expect(result.capacite).toBe(30);
    });
  });

  describe('remove', () => {
    it('lève NotFoundException si section inexistante', async () => {
      const service = makeService();
      await expect(service.remove('nonexistent')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('supprime la section et désaffecte les élèves', async () => {
      const eleveModel = makeEleveModel();
      const model = makeSectionModel({
        findByIdAndDelete: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseSection),
        }),
      });
      const service = makeService(model, eleveModel);
      const result = await service.remove(SECTION_ID.toHexString());
      expect(eleveModel.updateMany).toHaveBeenCalled();
      expect(result.message).toBe('Section supprimée');
    });
  });

  describe('findElevesBySection', () => {
    it('lève NotFoundException si section inexistante', async () => {
      const service = makeService();
      await expect(
        service.findElevesBySection(
          'nonexistent',
          ECOLE_ID.toHexString(),
          STAFF_USER,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('retourne les élèves actifs de la section', async () => {
      const eleve = { prenom: 'Ami', nom: 'Koné', actif: true };
      const model = makeSectionModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseSection),
        }),
      });
      const eleveModel = makeEleveModel({
        find: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([eleve]),
        }),
      });
      const service = makeService(model, eleveModel);
      const result = await service.findElevesBySection(
        SECTION_ID.toHexString(),
        ECOLE_ID.toHexString(),
        STAFF_USER,
      );
      expect(result).toHaveLength(1);
      expect(result[0].prenom).toBe('Ami');
      expect(eleveModel.find).toHaveBeenCalledWith(
        { ecoleId: ECOLE_ID, sectionId: SECTION_ID, actif: true },
        undefined,
      );
    });

    it("refuse à un enseignant les élèves d'une section hors de son périmètre", async () => {
      const model = makeSectionModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseSection),
        }),
      });
      const access = makeSectionAccess({
        assertSectionAllowed: jest
          .fn()
          .mockRejectedValue(
            new ForbiddenException(
              'Accès refusé : section hors de votre périmètre',
            ),
          ),
      });
      const service = makeService(model, makeEleveModel(), access);
      await expect(
        service.findElevesBySection(
          SECTION_ID.toHexString(),
          ECOLE_ID.toHexString(),
          TEACHER_USER,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('refuse une section appartenant à une autre école', async () => {
      const model = makeSectionModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseSection),
        }),
      });
      const service = makeService(model);
      await expect(
        service.findElevesBySection(
          SECTION_ID.toHexString(),
          new Types.ObjectId().toHexString(),
          STAFF_USER,
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });
  /*
   * Reconduction des classes.
   *
   * `clotureAnnee` archive l'année close sans rien recréer : l'école repart
   * avec zéro classe, et l'oubli d'un cycle entier ne se découvre qu'au
   * moment où quelqu'un s'étonne de ne pas voir le CP.
   */
  describe('reconduire', () => {
    const ANCIENNE = '2025-2026';
    const ENSEIGNANT = new Types.ObjectId();

    /** École dont l'année active est explicitement 2026-2027. */
    function ecoleApresCloture() {
      return makeSchoolModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            _id: ECOLE_ID,
            typeEtablissement: 'maternelle_primaire',
            anneeScolaireActive: '2026-2027',
          }),
        }),
      });
    }

    function modeles(
      items: Array<Record<string, unknown>>,
      annees = [ANCIENNE, '2026-2027'],
    ) {
      return makeSectionModel({
        distinct: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(annees),
        }),
        find: jest
          .fn()
          // 1er appel : les classes modèles de l'année source.
          .mockReturnValueOnce({
            sort: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue(items),
          })
          // 2e appel : ce qui existe déjà pour l'année cible.
          .mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue([]),
          }),
      });
    }

    it('utilise le parcours de la rentrée sans reconduire une année future', async () => {
      const model = modeles(
        [
          { nom: 'CP', niveau: NiveauSection.CP },
          { nom: 'CP1', niveau: NiveauSection.CP1 },
          { nom: 'CE1', niveau: NiveauSection.CE1 },
        ],
        ['2027-2028', ANCIENNE, '2025-2030'],
      );
      const campagnes = {
        findOne: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({ niveauxOuverts: ['CP1', 'CP2'] }),
        }),
      };
      const service = makeService(
        model,
        undefined,
        undefined,
        ecoleApresCloture(),
        undefined,
        undefined,
        campagnes,
      );
      const id = ECOLE_ID.toHexString();
      await expect(service.reconduire(id)).resolves.toMatchObject({
        depuis: ANCIENNE,
        creees: ['CP1', 'CE1'],
        ignorees: ['CP'],
        horsCursus: ['CP'],
      });
      expect(campagnes.findOne).toHaveBeenCalledWith({
        ecoleId: ECOLE_ID,
        anneeScol: '2026-2027',
      });
      await expect(service.reconduire(id, '2027-2028')).rejects.toThrow(
        'antérieure',
      );
      await expect(
        service.create(
          {
            nom: 'CP B',
            niveau: NiveauSection.CP,
            anneeScol: '2026-2027',
          },
          id,
        ),
      ).rejects.toThrow('cursus');
    });

    it('recrée les classes de la dernière année vers l’année active', async () => {
      const model = modeles([
        {
          nom: 'CP',
          niveau: NiveauSection.CP,
          capacite: 30,
          enseignantId: null,
        },
        {
          nom: 'CE1',
          niveau: NiveauSection.CE1,
          capacite: 28,
          enseignantId: null,
        },
      ]);
      const service = makeService(
        model,
        makeEleveModel(),
        makeSectionAccess(),
        ecoleApresCloture(),
      );

      const bilan = await service.reconduire(ECOLE_ID.toHexString());

      expect(bilan).toMatchObject({
        depuis: ANCIENNE,
        vers: '2026-2027',
        creees: ['CP', 'CE1'],
      });
      expect(model.create).toHaveBeenCalledTimes(2);
      expect(model.create.mock.calls[0][0][0]).toEqual(
        expect.objectContaining({
          nom: 'CP',
          anneeScol: '2026-2027',
          capacite: 30,
          active: true,
        }),
      );
    });

    it('n’emporte AUCUN élève', async () => {
      // Une classe se remplit par (ré)inscription : recopier des affectations
      // reviendrait à inscrire des enfants que personne n'a réinscrits.
      const model = modeles([
        {
          nom: 'CP',
          niveau: NiveauSection.CP,
          capacite: 30,
          enseignantId: null,
        },
      ]);
      const eleves = makeEleveModel();
      const service = makeService(
        model,
        eleves,
        makeSectionAccess(),
        ecoleApresCloture(),
      );

      await service.reconduire(ECOLE_ID.toHexString());

      expect(eleves.updateMany).not.toHaveBeenCalled();
      const cree = model.create.mock.calls[0][0][0] as Record<string, unknown>;
      expect(cree).not.toHaveProperty('eleveIds');
    });

    it('ignore une classe dont le nom existe déjà pour l’année cible', async () => {
      const model = makeSectionModel({
        distinct: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([ANCIENNE]),
        }),
        find: jest
          .fn()
          .mockReturnValueOnce({
            sort: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue([
              { nom: 'CP', niveau: NiveauSection.CP, capacite: 30 },
              { nom: 'CE1', niveau: NiveauSection.CE1, capacite: 28 },
            ]),
          })
          .mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue([{ nom: 'CP' }]),
          }),
      });
      const service = makeService(
        model,
        makeEleveModel(),
        makeSectionAccess(),
        ecoleApresCloture(),
      );

      const bilan = await service.reconduire(ECOLE_ID.toHexString());

      expect(bilan.creees).toEqual(['CE1']);
      expect(bilan.ignorees).toEqual(['CP']);
      expect(model.create).toHaveBeenCalledTimes(1);
    });

    it('laisse la classe sans enseignant quand celui-ci a quitté l’école', async () => {
      // Mieux vaut une classe sans titulaire qu'une classe confiée à
      // quelqu'un qui n'est plus là.
      const model = modeles([
        {
          nom: 'CP',
          niveau: NiveauSection.CP,
          capacite: 30,
          enseignantId: ENSEIGNANT,
        },
      ]);
      const users = makeUserModel({
        exists: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(null),
        }),
      });
      const service = makeService(
        model,
        makeEleveModel(),
        makeSectionAccess(),
        ecoleApresCloture(),
        users,
      );

      const bilan = await service.reconduire(ECOLE_ID.toHexString());

      expect(bilan.enseignantsNonRepris).toEqual(['CP']);
      expect(model.create.mock.calls[0][0][0]).toEqual(
        expect.objectContaining({ enseignantId: null }),
      );
    });

    it('reprend le titulaire encore en poste', async () => {
      const model = modeles([
        {
          nom: 'CP',
          niveau: NiveauSection.CP,
          capacite: 30,
          enseignantId: ENSEIGNANT,
        },
      ]);
      const users = makeUserModel({
        exists: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue({ _id: ENSEIGNANT }),
        }),
      });
      const service = makeService(
        model,
        makeEleveModel(),
        makeSectionAccess(),
        ecoleApresCloture(),
        users,
      );

      const bilan = await service.reconduire(ECOLE_ID.toHexString());

      expect(bilan.enseignantsNonRepris).toEqual([]);
      expect(model.create.mock.calls[0][0][0]).toEqual(
        expect.objectContaining({ enseignantId: ENSEIGNANT }),
      );
    });

    it('refuse quand aucune année antérieure ne porte de classes', async () => {
      const model = makeSectionModel({
        distinct: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(['2026-2027']),
        }),
      });
      const service = makeService(
        model,
        makeEleveModel(),
        makeSectionAccess(),
        ecoleApresCloture(),
      );

      await expect(service.reconduire(ECOLE_ID.toHexString())).rejects.toThrow(
        /Aucune année antérieure/,
      );
      expect(model.create).not.toHaveBeenCalled();
    });
  });
  /*
   * Affectation en lot.
   *
   * La clôture d'année désaffecte tout le monde et un import crée des élèves
   * sans classe : deux cents enfants actifs peuvent n'apparaître sur aucune
   * liste, sans que rien ne le signale.
   */
  describe('affecterEnLot', () => {
    const ELEVE_A = new Types.ObjectId();
    const ELEVE_B = new Types.ObjectId();
    const CLASSE = new Types.ObjectId();

    function modeleAvecClasse(overrides: Record<string, unknown> = {}) {
      return makeSectionModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            {
              _id: CLASSE,
              nom: 'CP',
              capacite: 2,
              anneeScol: '2026-2027',
              active: true,
              ...overrides,
            },
          ]),
        }),
      });
    }

    function eleves(compteInitial = 0, matched = 1) {
      return makeEleveModel({
        aggregate: jest.fn().mockReturnValue({
          exec: jest
            .fn()
            .mockResolvedValue(
              compteInitial > 0 ? [{ _id: CLASSE, count: compteInitial }] : [],
            ),
        }),
        updateOne: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue({ matchedCount: matched }),
        }),
      });
    }

    function service(sectionModel: unknown, eleveModel: unknown) {
      return makeService(
        sectionModel as never,
        eleveModel as never,
        makeSectionAccess(),
        makeSchoolModel({
          findById: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue({
              _id: ECOLE_ID,
              typeEtablissement: 'maternelle_primaire',
              anneeScolaireActive: '2026-2027',
            }),
          }),
        }),
      );
    }

    it('affecte les élèves demandés', async () => {
      const eleveModel = eleves();
      const svc = service(modeleAvecClasse(), eleveModel);

      const bilan = await svc.affecterEnLot(ECOLE_ID.toHexString(), [
        { eleveId: ELEVE_A.toHexString(), sectionId: CLASSE.toHexString() },
        { eleveId: ELEVE_B.toHexString(), sectionId: CLASSE.toHexString() },
      ]);

      expect(bilan).toEqual({ affectes: 2, refuses: [] });
      expect(eleveModel.updateOne).toHaveBeenCalledTimes(2);
    });

    it('refuse au-delà de la capacité, en comptant ce qu’il vient d’écrire', async () => {
      // Sans ce cumul, une liste de trente élèves entrait tout entière dans
      // une classe de vingt-cinq places.
      const eleveModel = eleves(1);
      const svc = service(modeleAvecClasse(), eleveModel);

      const bilan = await svc.affecterEnLot(ECOLE_ID.toHexString(), [
        { eleveId: ELEVE_A.toHexString(), sectionId: CLASSE.toHexString() },
        { eleveId: ELEVE_B.toHexString(), sectionId: CLASSE.toHexString() },
      ]);

      expect(bilan.affectes).toBe(1);
      expect(bilan.refuses).toHaveLength(1);
      expect(bilan.refuses[0].motif).toMatch(/complète/);
    });

    it('un refus n’annule pas les affectations valides de la même liste', async () => {
      const eleveModel = makeEleveModel({
        aggregate: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([]),
        }),
        updateOne: jest
          .fn()
          .mockReturnValueOnce({
            exec: jest.fn().mockResolvedValue({ matchedCount: 0 }),
          })
          .mockReturnValue({
            exec: jest.fn().mockResolvedValue({ matchedCount: 1 }),
          }),
      });
      const svc = service(modeleAvecClasse(), eleveModel);

      const bilan = await svc.affecterEnLot(ECOLE_ID.toHexString(), [
        { eleveId: ELEVE_A.toHexString(), sectionId: CLASSE.toHexString() },
        { eleveId: ELEVE_B.toHexString(), sectionId: CLASSE.toHexString() },
      ]);

      expect(bilan.affectes).toBe(1);
      expect(bilan.refuses[0].motif).toMatch(/introuvable/);
    });

    it('refuse une classe d’une autre année', async () => {
      const eleveModel = eleves();
      const svc = service(
        modeleAvecClasse({ anneeScol: '2025-2026' }),
        eleveModel,
      );

      const bilan = await svc.affecterEnLot(ECOLE_ID.toHexString(), [
        { eleveId: ELEVE_A.toHexString(), sectionId: CLASSE.toHexString() },
      ]);

      expect(bilan.affectes).toBe(0);
      expect(bilan.refuses[0].motif).toMatch(/année active/);
      expect(eleveModel.updateOne).not.toHaveBeenCalled();
    });

    it('refuse une classe qui n’est pas de l’école', async () => {
      // Le filtre de chargement porte déjà sur l'école : une classe absente
      // du résultat est, par construction, celle d'un autre établissement.
      const eleveModel = eleves();
      const svc = service(
        makeSectionModel({
          find: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue([]),
          }),
        }),
        eleveModel,
      );

      const bilan = await svc.affecterEnLot(ECOLE_ID.toHexString(), [
        { eleveId: ELEVE_A.toHexString(), sectionId: CLASSE.toHexString() },
      ]);

      expect(bilan.affectes).toBe(0);
      expect(bilan.refuses[0].motif).toMatch(/inconnue/);
      expect(eleveModel.updateOne).not.toHaveBeenCalled();
    });
  });
});
