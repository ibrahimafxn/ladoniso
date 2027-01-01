import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { validate } from 'class-validator';
import { Types } from 'mongoose';
import {
  CreateCreneauDto,
  EmploiDuTempsService,
} from './emploi-du-temps.service';

const ECOLE_ID = new Types.ObjectId().toString();
const SECTION_ID = new Types.ObjectId().toString();
const AUTRE_SECTION_ID = new Types.ObjectId().toString();

const DIRECTEUR = {
  userId: new Types.ObjectId().toString(),
  roles: ['DIRECTEUR'],
};
const ENSEIGNANT = {
  userId: new Types.ObjectId().toString(),
  roles: ['ENSEIGNANT'],
};
const PARENT = {
  userId: new Types.ObjectId().toString(),
  roles: ['PARENT'],
};

function makeModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    create: jest.fn().mockResolvedValue({ _id: 'c1' }),
    findById: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    findByIdAndUpdate: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    deleteOne: jest.fn().mockResolvedValue({ deletedCount: 1 }),
    ...overrides,
  };
}

/**
 * Par défaut la section est autorisée : ce sont les tests dédiés au
 * cloisonnement ci-dessous qui font échouer `assertSectionAllowed` pour
 * exercer le rejet.
 */
function makeSectionAccess(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    assertSectionAllowed: jest.fn().mockResolvedValue(undefined),
    getSectionIdsForUser: jest.fn().mockResolvedValue(null),
    resolveAllowedSections: jest.fn().mockResolvedValue(null),
    ...overrides,
  };
}

function makeUserModel(result: unknown) {
  return {
    findOne: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(result),
    }),
  };
}

function makeEleveModel(result: unknown) {
  return {
    findOne: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(result),
    }),
  };
}

const baseDto = {
  ecoleId: ECOLE_ID,
  sectionId: SECTION_ID,
  jour: 1,
  heureDebut: '08:00',
  heureFin: '09:00',
  matiere: 'Français',
};

describe('CreateCreneauDto', () => {
  it('accepte les jours 0 à 4 utilisés par le frontend', async () => {
    const dto = Object.assign(new CreateCreneauDto(), { ...baseDto, jour: 0 });
    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejette un jour hors semaine scolaire', async () => {
    const dto = Object.assign(new CreateCreneauDto(), { ...baseDto, jour: 5 });
    const errors = await validate(dto);
    expect(errors.some((error) => error.property === 'jour')).toBe(true);
  });
});

describe('EmploiDuTempsService', () => {
  describe('findBySection', () => {
    it('filtre sur semaine=null quand aucune semaine fournie', async () => {
      const model = makeModel();
      const service = new EmploiDuTempsService(
        model as never,
        makeSectionAccess() as never,
      );
      await service.findBySection(ECOLE_ID, SECTION_ID, DIRECTEUR);
      expect(model.find).toHaveBeenCalledWith(
        expect.objectContaining({ semaine: null }),
      );
    });

    it('combine modèle récurrent + semaine spécifique quand fournie', async () => {
      const model = makeModel();
      const service = new EmploiDuTempsService(
        model as never,
        makeSectionAccess() as never,
      );
      await service.findBySection(ECOLE_ID, SECTION_ID, DIRECTEUR, '2026-S12');
      expect(model.find).toHaveBeenCalledWith(
        expect.objectContaining({
          $or: [{ semaine: null }, { semaine: '2026-S12' }],
        }),
      );
    });

    it("lève ForbiddenException si l'enseignant demande une section hors de son périmètre", async () => {
      const sectionAccess = makeSectionAccess({
        assertSectionAllowed: jest
          .fn()
          .mockRejectedValue(
            new ForbiddenException(
              'Accès refusé : section hors de votre périmètre',
            ),
          ),
      });
      const service = new EmploiDuTempsService(
        makeModel() as never,
        sectionAccess as never,
      );
      await expect(
        service.findBySection(ECOLE_ID, AUTRE_SECTION_ID, ENSEIGNANT),
      ).rejects.toThrow(ForbiddenException);
    });

    it('refuse un parent si la section ne contient aucun de ses enfants actifs', async () => {
      const eleveModel = makeEleveModel(null);
      const service = new EmploiDuTempsService(
        makeModel() as never,
        makeSectionAccess() as never,
        undefined as never,
        eleveModel as never,
      );

      await expect(
        service.findBySection(ECOLE_ID, SECTION_ID, PARENT),
      ).rejects.toThrow(ForbiddenException);

      expect(eleveModel.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          ecoleId: expect.any(Types.ObjectId),
          sectionId: expect.any(Types.ObjectId),
          parentIds: expect.any(Types.ObjectId),
          actif: true,
        }),
      );
    });
  });

  describe('create', () => {
    it('normalise enseignantId invalide en null', async () => {
      const model = makeModel();
      const service = new EmploiDuTempsService(
        model as never,
        makeSectionAccess() as never,
      );
      await service.create(
        { ...baseDto, enseignantId: 'not-an-object-id' },
        DIRECTEUR,
      );
      expect(model.create).toHaveBeenCalledWith(
        expect.objectContaining({ enseignantId: null }),
      );
    });

    it('convertit un enseignantId valide en ObjectId', async () => {
      const model = makeModel();
      const enseignantId = new Types.ObjectId().toString();
      const service = new EmploiDuTempsService(
        model as never,
        makeSectionAccess() as never,
      );
      await service.create({ ...baseDto, enseignantId }, DIRECTEUR);
      expect(model.create).toHaveBeenCalledWith(
        expect.objectContaining({ enseignantId: expect.any(Types.ObjectId) }),
      );
    });

    it("rejette un enseignantId valide qui n'appartient pas au tenant", async () => {
      const model = makeModel();
      const userModel = makeUserModel(null);
      const enseignantId = new Types.ObjectId().toString();
      const service = new EmploiDuTempsService(
        model as never,
        makeSectionAccess() as never,
        userModel as never,
      );

      await expect(
        service.create({ ...baseDto, enseignantId }, DIRECTEUR),
      ).rejects.toThrow(BadRequestException);

      expect(model.create).not.toHaveBeenCalled();
      expect(userModel.findOne).toHaveBeenCalledWith(
        expect.objectContaining({ ecoleId: ECOLE_ID }),
      );
    });

    it('applique la couleur par défaut', async () => {
      const model = makeModel();
      const service = new EmploiDuTempsService(
        model as never,
        makeSectionAccess() as never,
      );
      await service.create(baseDto, DIRECTEUR);
      expect(model.create).toHaveBeenCalledWith(
        expect.objectContaining({ couleur: '#1565c0' }),
      );
    });

    it('nettoie salle et semaine vides en null', async () => {
      const model = makeModel();
      const service = new EmploiDuTempsService(
        model as never,
        makeSectionAccess() as never,
      );
      await service.create({ ...baseDto, salle: '  ', semaine: '' }, DIRECTEUR);
      expect(model.create).toHaveBeenCalledWith(
        expect.objectContaining({ salle: null, semaine: null }),
      );
    });

    it("lève ForbiddenException si l'enseignant crée un créneau hors de ses sections", async () => {
      const sectionAccess = makeSectionAccess({
        assertSectionAllowed: jest
          .fn()
          .mockRejectedValue(
            new ForbiddenException(
              'Accès refusé : section hors de votre périmètre',
            ),
          ),
      });
      const service = new EmploiDuTempsService(
        makeModel() as never,
        sectionAccess as never,
      );
      await expect(
        service.create({ ...baseDto, sectionId: AUTRE_SECTION_ID }, ENSEIGNANT),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('getConformiteBySection', () => {
    function creneau(matiere: string, heureDebut: string, heureFin: string) {
      return { matiere, heureDebut, heureFin };
    }

    it('compte seulement le remplacement pendant une semaine annulée', async () => {
      const service = new EmploiDuTempsService(makeModel() as never, makeSectionAccess() as never);
      const semaine = '2027-01-04';
      jest.spyOn(service, 'findBySection').mockResolvedValue([
        { ...creneau('Dictée', '08:00', '09:00'), semaine: null, semainesAnnulees: [semaine] },
        { ...creneau('Maths', '08:00', '08:45'), semaine },
      ] as never);
      const result = await service.getConformiteBySection(ECOLE_ID, SECTION_ID, DIRECTEUR, semaine);
      expect(result).toMatchObject({ totalMinutes: 45, dicteeSessions: 0 });
    });

    it('avertit si aucun créneau enregistré', async () => {
      const service = new EmploiDuTempsService(
        makeModel() as never,
        makeSectionAccess() as never,
      );
      const result = await service.getConformiteBySection(
        ECOLE_ID,
        SECTION_ID,
        DIRECTEUR,
      );
      expect(result.totalMinutes).toBe(0);
      expect(result.warnings).toContain(
        'Aucun créneau enregistré pour cette semaine.',
      );
    });

    it('classe les matières par domaine et calcule les ratios', async () => {
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            creneau('Français', '08:00', '09:00'), // 60 min → langues
            creneau('Mathématiques', '09:00', '10:00'), // 60 min → mathsSciences
            creneau('EPS', '10:00', '10:30'), // 30 min → autres
            creneau('Poterie', '10:30', '11:00'), // 30 min → inconnu
          ]),
        }),
      });
      const service = new EmploiDuTempsService(
        model as never,
        makeSectionAccess() as never,
      );
      const result = await service.getConformiteBySection(
        ECOLE_ID,
        SECTION_ID,
        DIRECTEUR,
      );
      expect(result.totalMinutes).toBe(180);
      expect(result.domaines.langues.minutes).toBe(60);
      expect(result.domaines.mathsSciences.minutes).toBe(60);
      expect(result.domaines.autres.minutes).toBe(30);
      expect(result.domaines.inconnu.minutes).toBe(30);
      expect(result.warnings).toContain('Aucune séance de dictée détectée.');
      expect(result.warnings).toContain('Aucune animation lecture détectée.');
    });

    it('détecte les séances de dictée et de lecture', async () => {
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest
            .fn()
            .mockResolvedValue([
              creneau('Dictée', '08:00', '08:30'),
              creneau('Animation lecture', '08:30', '09:00'),
            ]),
        }),
      });
      const service = new EmploiDuTempsService(
        model as never,
        makeSectionAccess() as never,
      );
      const result = await service.getConformiteBySection(
        ECOLE_ID,
        SECTION_ID,
        DIRECTEUR,
      );
      expect(result.dicteeSessions).toBe(1);
      expect(result.lectureSessions).toBe(1);
      expect(result.warnings).not.toContain(
        'Aucune séance de dictée détectée.',
      );
    });

    it('marque un domaine conforme si le ratio est dans la marge de 10%', async () => {
      // langues=45%, mathsSciences=35%, autres=20% → conforme partout
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            creneau('Français', '08:00', '08:45'), // 45 min
            creneau('Mathématiques', '08:45', '09:20'), // 35 min
            creneau('EPS', '09:20', '09:40'), // 20 min
          ]),
        }),
      });
      const service = new EmploiDuTempsService(
        model as never,
        makeSectionAccess() as never,
      );
      const result = await service.getConformiteBySection(
        ECOLE_ID,
        SECTION_ID,
        DIRECTEUR,
      );
      expect(result.domaines.langues.compliant).toBe(true);
      expect(result.domaines.mathsSciences.compliant).toBe(true);
      expect(result.domaines.autres.compliant).toBe(true);
    });
  });

  describe('update', () => {
    it('lève ForbiddenException si aucune école associée', async () => {
      const service = new EmploiDuTempsService(
        makeModel() as never,
        makeSectionAccess() as never,
      );
      await expect(service.update('c1', {}, '', DIRECTEUR)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('lève NotFoundException si id invalide', async () => {
      const service = new EmploiDuTempsService(
        makeModel() as never,
        makeSectionAccess() as never,
      );
      await expect(
        service.update('id-invalide', {}, ECOLE_ID, DIRECTEUR),
      ).rejects.toThrow(NotFoundException);
    });

    it('lève NotFoundException si créneau inexistant', async () => {
      const service = new EmploiDuTempsService(
        makeModel() as never,
        makeSectionAccess() as never,
      );
      await expect(
        service.update(
          new Types.ObjectId().toString(),
          {},
          ECOLE_ID,
          DIRECTEUR,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('lève ForbiddenException si le créneau appartient à une autre école', async () => {
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            ecoleId: new Types.ObjectId(),
            sectionId: new Types.ObjectId(SECTION_ID),
          }),
        }),
      });
      const service = new EmploiDuTempsService(
        model as never,
        makeSectionAccess() as never,
      );
      await expect(
        service.update(
          new Types.ObjectId().toString(),
          {},
          ECOLE_ID,
          DIRECTEUR,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it("lève ForbiddenException si l'enseignant corrige un créneau hors de ses sections", async () => {
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            ecoleId: new Types.ObjectId(ECOLE_ID),
            sectionId: new Types.ObjectId(AUTRE_SECTION_ID),
          }),
        }),
      });
      const sectionAccess = makeSectionAccess({
        assertSectionAllowed: jest
          .fn()
          .mockRejectedValue(
            new ForbiddenException(
              'Accès refusé : section hors de votre périmètre',
            ),
          ),
      });
      const service = new EmploiDuTempsService(
        model as never,
        sectionAccess as never,
      );
      await expect(
        service.update(
          new Types.ObjectId().toString(),
          { matiere: 'Maths' },
          ECOLE_ID,
          ENSEIGNANT,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('met à jour un créneau dans le périmètre et ignore ecoleId/sectionId du patch', async () => {
      const creneauId = new Types.ObjectId().toString();
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            ecoleId: new Types.ObjectId(ECOLE_ID),
            sectionId: new Types.ObjectId(SECTION_ID),
          }),
        }),
        findByIdAndUpdate: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest
            .fn()
            .mockResolvedValue({ _id: creneauId, matiere: 'Maths' }),
        }),
      });
      const service = new EmploiDuTempsService(
        model as never,
        makeSectionAccess() as never,
      );
      const result = await service.update(
        creneauId,
        {
          matiere: 'Maths',
          ecoleId: 'autre-ecole',
          sectionId: AUTRE_SECTION_ID,
          salle: '',
          enseignantId: 'bad',
        },
        ECOLE_ID,
        DIRECTEUR,
      );
      expect(result.matiere).toBe('Maths');
      const patchArg = model.findByIdAndUpdate.mock.calls[0][1] as {
        $set: Record<string, unknown>;
      };
      expect(patchArg.$set).not.toHaveProperty('ecoleId');
      expect(patchArg.$set).not.toHaveProperty('sectionId');
      expect(patchArg.$set.salle).toBeNull();
      expect(patchArg.$set.enseignantId).toBeNull();
    });
  });

  describe('remove', () => {
    it('supprime un créneau dans le périmètre', async () => {
      const creneauId = new Types.ObjectId().toString();
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            ecoleId: new Types.ObjectId(ECOLE_ID),
            sectionId: new Types.ObjectId(SECTION_ID),
          }),
        }),
      });
      const service = new EmploiDuTempsService(
        model as never,
        makeSectionAccess() as never,
      );
      const result = await service.remove(creneauId, ECOLE_ID, DIRECTEUR);
      expect(result).toEqual({ deleted: true });
      expect(model.deleteOne).toHaveBeenCalled();
    });

    it('lève ForbiddenException si le créneau appartient à une autre école', async () => {
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            ecoleId: new Types.ObjectId(),
            sectionId: new Types.ObjectId(SECTION_ID),
          }),
        }),
      });
      const service = new EmploiDuTempsService(
        model as never,
        makeSectionAccess() as never,
      );
      await expect(
        service.remove(new Types.ObjectId().toString(), ECOLE_ID, DIRECTEUR),
      ).rejects.toThrow(ForbiddenException);
    });

    it("lève ForbiddenException si l'enseignant supprime un créneau hors de ses sections", async () => {
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            ecoleId: new Types.ObjectId(ECOLE_ID),
            sectionId: new Types.ObjectId(AUTRE_SECTION_ID),
          }),
        }),
      });
      const sectionAccess = makeSectionAccess({
        assertSectionAllowed: jest
          .fn()
          .mockRejectedValue(
            new ForbiddenException(
              'Accès refusé : section hors de votre périmètre',
            ),
          ),
      });
      const service = new EmploiDuTempsService(
        model as never,
        sectionAccess as never,
      );
      await expect(
        service.remove(new Types.ObjectId().toString(), ECOLE_ID, ENSEIGNANT),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
