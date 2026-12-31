import {
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { AgendaService } from './agenda.service';
import { TypeEvenement } from './evenement.schema';
import { Types } from 'mongoose';

const ECOLE_ID = new Types.ObjectId();
const USER_A = new Types.ObjectId(); // créateur
const USER_B = new Types.ObjectId(); // autre utilisateur
const EV_ID = new Types.ObjectId();
const SECTION_ID = new Types.ObjectId();
const PARENT_1 = new Types.ObjectId();
const PARENT_2 = new Types.ObjectId();

const STAFF = { userId: USER_A.toHexString(), roles: ['DIRECTEUR'] };
const PARENT_USER = { userId: USER_B.toHexString(), roles: ['PARENT'] };

const baseEv = {
  _id: EV_ID,
  ecoleId: ECOLE_ID,
  titre: 'Réunion parents',
  description: null,
  dateDebut: new Date('2026-04-01T17:00:00Z'),
  dateFin: new Date('2026-04-01T19:00:00Z'),
  type: TypeEvenement.REUNION,
  sectionId: null,
  coverMinioPath: null,
  creePar: USER_A,
  visibleParents: true,
};

/** SectionAccess factice — `null` = aucune restriction de section. */
function makeSectionAccess() {
  return {
    getSectionIdsForUser: jest.fn().mockResolvedValue(null),
    assertSectionAllowed: jest.fn().mockResolvedValue(undefined),
  };
}

function makeUploadService() {
  return {
    getSignedUrl: jest.fn().mockResolvedValue(null),
    uploadFile: jest.fn().mockImplementation(async (path: string) => path),
  };
}

function makeEleveModel(
  eleves: Array<{
    sectionId?: Types.ObjectId | null;
    parentIds?: Types.ObjectId[];
    parentIdsRevoques?: Types.ObjectId[];
  }> = [],
) {
  return {
    find: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(eleves),
    }),
  };
}

function makeNotificationRules() {
  return {
    dispatch: jest.fn().mockResolvedValue({ requested: 0, created: 0 }),
  };
}

function makeModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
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
    findByIdAndUpdate: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    findByIdAndDelete: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
    create: jest.fn().mockResolvedValue(baseEv),
    ...overrides,
  };
}

function makeService(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return new AgendaService(
    makeModel(overrides) as never,
    makeEleveModel() as never,
    makeSectionAccess() as never,
    makeUploadService() as never,
    makeNotificationRules() as never,
  );
}

describe('AgendaService', () => {
  describe('findByEcole', () => {
    it('retourne une liste vide', async () => {
      const service = makeService();
      const result = await service.findByEcole(
        ECOLE_ID.toHexString(),
        undefined,
        undefined,
        STAFF,
      );
      expect(Array.isArray(result)).toBe(true);
    });

    it('filtre visibleParents si pas staff', async () => {
      const model = makeModel();
      const eleveModel = makeEleveModel([{ sectionId: SECTION_ID }]);
      const service = new AgendaService(
        model as never,
        eleveModel as never,
        makeSectionAccess() as never,
        makeUploadService() as never,
        makeNotificationRules() as never,
      );
      await service.findByEcole(
        ECOLE_ID.toHexString(),
        undefined,
        undefined,
        PARENT_USER,
      );
      const filter = model.find.mock.calls[0][0] as {
        visibleParents: boolean;
        $or: unknown[];
      };
      expect(filter.visibleParents).toBe(true);
      expect(filter.$or).toEqual([
        { sectionId: null },
        { sectionId: { $in: [SECTION_ID] } },
      ]);
    });

    it('inclut les événements staff pour le personnel école', async () => {
      const model = makeModel();
      const service = new AgendaService(
        model as never,
        makeEleveModel() as never,
        makeSectionAccess() as never,
        makeUploadService() as never,
        makeNotificationRules() as never,
      );
      await service.findByEcole(
        ECOLE_ID.toHexString(),
        undefined,
        undefined,
        STAFF,
      );
      const filter = model.find.mock.calls[0][0] as Record<string, unknown>;
      expect(filter.visibleParents).toBeUndefined();
    });

    it('applique le filtre de dates si fourni', async () => {
      const model = makeModel();
      const service = new AgendaService(
        model as never,
        makeEleveModel() as never,
        makeSectionAccess() as never,
        makeUploadService() as never,
        makeNotificationRules() as never,
      );
      await service.findByEcole(
        ECOLE_ID.toHexString(),
        '2026-04-01',
        '2026-04-30',
        STAFF,
      );
      const filter = model.find.mock.calls[0][0] as {
        dateDebut: Record<string, Date>;
      };
      expect(filter.dateDebut.$gte).toBeInstanceOf(Date);
      expect(filter.dateDebut.$lte).toBeInstanceOf(Date);
    });
  });

  describe('findById', () => {
    it('lève NotFoundException si inexistant', async () => {
      const service = makeService();
      await expect(
        service.findById('nonexistent', ECOLE_ID.toHexString(), STAFF),
      ).rejects.toThrow(NotFoundException);
    });

    it("retourne l'événement si existant", async () => {
      const service = makeService({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseEv),
        }),
      });
      const result = await service.findById(
        EV_ID.toHexString(),
        ECOLE_ID.toHexString(),
        STAFF,
      );
      expect(result.titre).toBe('Réunion parents');
    });

    it('refuse à un parent un événement de section hors de ses enfants', async () => {
      const autreSectionId = new Types.ObjectId();
      const service = new AgendaService(
        makeModel({
          findById: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest
              .fn()
              .mockResolvedValue({ ...baseEv, sectionId: autreSectionId }),
          }),
        }) as never,
        makeEleveModel([{ sectionId: SECTION_ID }]) as never,
        makeSectionAccess() as never,
        makeUploadService() as never,
        makeNotificationRules() as never,
      );

      await expect(
        service.findById(
          EV_ID.toHexString(),
          ECOLE_ID.toHexString(),
          PARENT_USER,
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('create', () => {
    it("crée l'événement avec les bons champs", async () => {
      const model = makeModel();
      const service = new AgendaService(
        model as never,
        makeEleveModel() as never,
        makeSectionAccess() as never,
        makeUploadService() as never,
        makeNotificationRules() as never,
      );
      await service.create(
        {
          ecoleId: ECOLE_ID.toHexString(),
          titre: 'Sortie zoo',
          dateDebut: '2026-05-10T08:00:00Z',
          dateFin: '2026-05-10T16:00:00Z',
          type: TypeEvenement.SORTIE,
        },
        STAFF,
      );
      const arg = model.create.mock.calls[0][0] as {
        titre: string;
        visibleParents: boolean;
      };
      expect(arg.titre).toBe('Sortie zoo');
      expect(arg.visibleParents).toBe(true);
    });

    it('notifie les parents concernés quand l’événement est visible', async () => {
      const model = makeModel();
      const revoked = new Types.ObjectId();
      const eleveModel = makeEleveModel([
        { parentIds: [PARENT_1, PARENT_1] },
        { parentIds: [revoked], parentIdsRevoques: [revoked] },
        { parentIds: [PARENT_2] },
      ]);
      const notificationRules = makeNotificationRules();
      const service = new AgendaService(
        model as never,
        eleveModel as never,
        makeSectionAccess() as never,
        makeUploadService() as never,
        notificationRules as never,
      );

      await service.create(
        {
          ecoleId: ECOLE_ID.toHexString(),
          titre: 'Réunion familles',
          dateDebut: '2026-05-10T08:00:00Z',
          dateFin: '2026-05-10T10:00:00Z',
          type: TypeEvenement.REUNION,
        },
        STAFF,
      );

      expect(notificationRules.dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          eventId: `agenda:${EV_ID.toHexString()}`,
          recipients: {
            parents: [PARENT_1.toHexString(), PARENT_2.toHexString()],
          },
          ressourceId: EV_ID.toHexString(),
        }),
      );
    });

    it('ne notifie pas les parents quand l’événement est masqué aux parents', async () => {
      const hiddenEv = { ...baseEv, visibleParents: false };
      const model = makeModel({
        create: jest.fn().mockResolvedValue(hiddenEv),
      });
      const notificationRules = makeNotificationRules();
      const service = new AgendaService(
        model as never,
        makeEleveModel([{ parentIds: [PARENT_1] }]) as never,
        makeSectionAccess() as never,
        makeUploadService() as never,
        notificationRules as never,
      );

      await service.create(
        {
          ecoleId: ECOLE_ID.toHexString(),
          titre: 'Interne',
          dateDebut: '2026-05-10T08:00:00Z',
          dateFin: '2026-05-10T10:00:00Z',
          type: TypeEvenement.REUNION,
          visibleParents: false,
        },
        STAFF,
      );

      expect(notificationRules.dispatch).not.toHaveBeenCalled();
    });

    it('limite la notification aux parents de la section ciblée', async () => {
      const sectionEv = { ...baseEv, sectionId: SECTION_ID };
      const model = makeModel({
        create: jest.fn().mockResolvedValue(sectionEv),
      });
      const eleveModel = makeEleveModel([{ parentIds: [PARENT_1] }]);
      const notificationRules = makeNotificationRules();
      const service = new AgendaService(
        model as never,
        eleveModel as never,
        makeSectionAccess() as never,
        makeUploadService() as never,
        notificationRules as never,
      );

      await service.create(
        {
          ecoleId: ECOLE_ID.toHexString(),
          titre: 'Sortie section',
          dateDebut: '2026-05-10T08:00:00Z',
          dateFin: '2026-05-10T10:00:00Z',
          type: TypeEvenement.SORTIE,
          sectionId: SECTION_ID.toHexString(),
        },
        STAFF,
      );

      expect(eleveModel.find).toHaveBeenCalledWith(
        expect.objectContaining({ sectionId: SECTION_ID }),
      );
      expect(notificationRules.dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          recipients: { parents: [PARENT_1.toHexString()] },
        }),
      );
    });

    it('ne fait pas échouer la création si la notification échoue', async () => {
      const notificationRules = {
        dispatch: jest.fn().mockRejectedValue(new Error('push indisponible')),
      };
      const service = new AgendaService(
        makeModel() as never,
        makeEleveModel([{ parentIds: [PARENT_1] }]) as never,
        makeSectionAccess() as never,
        makeUploadService() as never,
        notificationRules as never,
      );

      const result = await service.create(
        {
          ecoleId: ECOLE_ID.toHexString(),
          titre: 'Réunion familles',
          dateDebut: '2026-05-10T08:00:00Z',
          dateFin: '2026-05-10T10:00:00Z',
          type: TypeEvenement.REUNION,
        },
        STAFF,
      );

      expect(result.titre).toBe('Réunion parents');
      expect(notificationRules.dispatch).toHaveBeenCalled();
    });

    // Non-régression : aucune validation n'empêchait dateFin < dateDebut —
    // un événement affiché « à l'envers » dans l'agenda parent/enseignant.
    it('rejette une dateFin antérieure à dateDebut', async () => {
      const model = makeModel();
      const service = new AgendaService(
        model as never,
        makeEleveModel() as never,
        makeSectionAccess() as never,
        makeUploadService() as never,
        makeNotificationRules() as never,
      );

      await expect(
        service.create(
          {
            ecoleId: ECOLE_ID.toHexString(),
            titre: 'Sortie zoo',
            dateDebut: '2026-05-10T16:00:00Z',
            dateFin: '2026-05-10T08:00:00Z',
            type: TypeEvenement.SORTIE,
          },
          STAFF,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(model.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('lève NotFoundException si événement inexistant', async () => {
      const service = makeService();
      await expect(
        service.update(
          'nonexistent',
          {},
          USER_A.toHexString(),
          false,
          ECOLE_ID.toHexString(),
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('lève ForbiddenException si ni créateur ni directeur', async () => {
      const service = makeService({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseEv),
        }),
      });
      await expect(
        service.update(
          EV_ID.toHexString(),
          {},
          USER_B.toHexString(),
          false,
          ECOLE_ID.toHexString(),
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('autorise le directeur même non-créateur', async () => {
      const updated = { ...baseEv, titre: 'Réunion modifiée' };
      const service = makeService({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseEv),
        }),
        findByIdAndUpdate: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(updated),
        }),
      });
      const result = await service.update(
        EV_ID.toHexString(),
        { titre: 'Réunion modifiée' },
        USER_B.toHexString(),
        true,
        ECOLE_ID.toHexString(),
      );
      expect(result?.titre).toBe('Réunion modifiée');
    });

    it('rejette une mise à jour qui ferait passer dateFin avant dateDebut', async () => {
      // baseEv : dateDebut 2026-04-01T17:00Z — on ne patch que dateFin, avant
      // ce dateDebut existant (le fallback doit bien comparer aux deux bornes
      // effectives, pas seulement à celles fournies dans le PATCH).
      const service = makeService({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseEv),
        }),
      });
      await expect(
        service.update(
          EV_ID.toHexString(),
          { dateFin: '2026-04-01T10:00:00Z' },
          USER_A.toHexString(),
          false,
          ECOLE_ID.toHexString(),
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('uploadCover', () => {
    it('téléverse une couverture agenda et retourne le chemin signé', async () => {
      const uploadService = {
        getSignedUrl: jest
          .fn()
          .mockResolvedValue('https://cdn.test/agenda-cover.webp'),
        uploadFile: jest.fn().mockResolvedValue('agenda/e1/u1/123-cover.webp'),
      };
      const service = new AgendaService(
        makeModel() as never,
        makeEleveModel() as never,
        makeSectionAccess() as never,
        uploadService as never,
        makeNotificationRules() as never,
      );

      const result = await service.uploadCover(ECOLE_ID.toHexString(), STAFF, {
        buffer: Buffer.from('x'),
        mimetype: 'image/webp',
      } as Express.Multer.File);

      expect(uploadService.uploadFile).toHaveBeenCalled();
      expect(result.coverMinioPath).toContain('agenda/');
      expect(result.coverUrl).toBe('https://cdn.test/agenda-cover.webp');
    });
  });

  describe('remove', () => {
    it('lève NotFoundException si événement inexistant', async () => {
      const service = makeService();
      await expect(
        service.remove(
          'nonexistent',
          USER_A.toHexString(),
          false,
          ECOLE_ID.toHexString(),
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('lève ForbiddenException si ni créateur ni directeur', async () => {
      const service = makeService({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseEv),
        }),
      });
      await expect(
        service.remove(
          EV_ID.toHexString(),
          USER_B.toHexString(),
          false,
          ECOLE_ID.toHexString(),
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('supprime si créateur', async () => {
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseEv),
        }),
        findByIdAndDelete: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(baseEv) }),
      });
      const service = new AgendaService(
        model as never,
        makeEleveModel() as never,
        makeSectionAccess() as never,
        makeUploadService() as never,
        makeNotificationRules() as never,
      );
      const result = await service.remove(
        EV_ID.toHexString(),
        USER_A.toHexString(),
        false,
        ECOLE_ID.toHexString(),
      );
      expect(model.findByIdAndDelete).toHaveBeenCalled();
      expect(result.message).toBe('Événement supprimé');
    });
  });

  /**
   * DURCISSEMENT CROSS-TENANT.
   *
   * La route est clé par `:id` : le TenantGuard n'y voit aucune école et laisse
   * tout passer. Le seul contrôle était « créateur OU directeur » — un DIRECTEUR
   * arrivait donc avec `isDirecteur=true` sur l'agenda de N'IMPORTE QUEL
   * établissement et pouvait le modifier ou le supprimer.
   */
  describe('cloisonnement multi-tenant (SEC)', () => {
    const AUTRE_ECOLE = new Types.ObjectId();

    function serviceAvecEvenementEcoleA() {
      return makeService({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseEv), // événement de ECOLE_ID
        }),
        findByIdAndUpdate: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseEv),
        }),
        findByIdAndDelete: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(baseEv) }),
      });
    }

    it("REFUSE qu'un directeur modifie l'événement d'une AUTRE école", async () => {
      const service = serviceAvecEvenementEcoleA();
      await expect(
        service.update(
          EV_ID.toHexString(),
          { titre: 'Piraté' },
          USER_B.toHexString(),
          true, // directeur… mais de l'autre école
          AUTRE_ECOLE.toHexString(),
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it("REFUSE qu'un directeur supprime l'événement d'une AUTRE école", async () => {
      const service = serviceAvecEvenementEcoleA();
      await expect(
        service.remove(
          EV_ID.toHexString(),
          USER_B.toHexString(),
          true,
          AUTRE_ECOLE.toHexString(),
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('REFUSE (fail-closed) si le compte appelant n’a aucune école', async () => {
      const service = serviceAvecEvenementEcoleA();
      await expect(
        service.remove(EV_ID.toHexString(), USER_A.toHexString(), true, ''),
      ).rejects.toThrow(ForbiddenException);
    });

    it('ne supprime RIEN quand le cloisonnement refuse', async () => {
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(baseEv),
        }),
        findByIdAndDelete: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(baseEv) }),
      });
      const service = new AgendaService(
        model as never,
        makeEleveModel() as never,
        makeSectionAccess() as never,
        makeUploadService() as never,
        makeNotificationRules() as never,
      );

      await expect(
        service.remove(
          EV_ID.toHexString(),
          USER_A.toHexString(),
          true,
          AUTRE_ECOLE.toHexString(),
        ),
      ).rejects.toThrow(ForbiddenException);

      // Le refus doit intervenir AVANT toute écriture.
      expect(model.findByIdAndDelete).not.toHaveBeenCalled();
    });
  });
});
