import {
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { SectionsService } from './sections.service';
import { NiveauSection } from './section.schema';
import { Types } from 'mongoose';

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
    create: jest.fn().mockResolvedValue(baseSection),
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
) {
  return new SectionsService(
    sectionModel as never,
    eleveModel as never,
    schoolModel as never,
    userModel as never,
    sectionAccess as never,
  );
}

describe('SectionsService', () => {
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
          anneeScol: '2025-2026',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('crée la section si aucun doublon', async () => {
      const model = makeSectionModel();
      const service = makeService(model);
      await service.create({
        ecoleId: ECOLE_ID.toHexString(),
        nom: 'GS B',
        niveau: NiveauSection.GS,
        anneeScol: '2025-2026',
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
        anneeScol: '2025-2026',
      });
      const arg = model.create.mock.calls[0][0] as { capacite: number };
      expect(arg.capacite).toBe(25);
    });
  });

  describe('update', () => {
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
});
