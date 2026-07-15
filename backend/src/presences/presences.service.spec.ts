import { NotFoundException, ForbiddenException } from '@nestjs/common';
import { PresencesService } from './presences.service';
import { StatutPresence } from './presence.schema';
import { Types } from 'mongoose';
import { Role } from '../common/enums/roles.enum';
import { NotificationBusinessEventType } from '../notifications/notification-rules.service';

const ECOLE_ID = new Types.ObjectId().toString();
const ELEVE_ID = new Types.ObjectId().toString();
const USER_ID = new Types.ObjectId().toString();
const PARENT_ID = new Types.ObjectId();

/** Personnel école sans restriction de section. */
const STAFF = { userId: USER_ID, roles: [Role.DIRECTEUR] };

function makePresenceModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    find: jest.fn().mockReturnValue({
      lean: () => ({ exec: jest.fn().mockResolvedValue([]) }),
    }),
    findById: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    findByIdAndUpdate: jest.fn().mockReturnValue({
      lean: () => ({ exec: jest.fn().mockResolvedValue(null) }),
    }),
    bulkWrite: jest
      .fn()
      .mockResolvedValue({ upsertedCount: 1, modifiedCount: 0 }),
    aggregate: jest.fn().mockResolvedValue([]),
    ...overrides,
  };
}

function makeUserModel() {
  return {
    find: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
  };
}

function makeEleveModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    findById: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    find: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    ...overrides,
  };
}

/** Construit un mock `find()` chaînable renvoyant la liste donnée. */
function findReturning(docs: unknown[]) {
  return jest.fn().mockReturnValue({
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(docs),
  });
}

function makeSectionAccess(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    resolveAllowedSections: jest.fn().mockResolvedValue(null), // null = pas de restriction
    getSectionIdsForUser: jest.fn().mockResolvedValue(null),
    assertSectionAllowed: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function makeNotificationRules() {
  return {
    dispatch: jest.fn().mockResolvedValue({ requested: 1, created: 1 }),
  };
}

function makeSmsService() {
  return {
    triggerAbsence: jest.fn().mockResolvedValue(undefined),
  };
}

function makeService(
  presenceOverrides: Partial<Record<string, jest.Mock>> = {},
  eleveOverrides: Partial<Record<string, jest.Mock>> = {},
  sectionOverrides: Partial<Record<string, jest.Mock>> = {},
) {
  return new PresencesService(
    makePresenceModel(presenceOverrides) as never,
    makeUserModel() as never,
    makeEleveModel(eleveOverrides) as never,
    makeSectionAccess(sectionOverrides) as never,
    makeNotificationRules() as never,
    makeSmsService() as never,
  );
}

describe('PresencesService', () => {
  describe('findByClasseAndDate', () => {
    it('retourne les présences pour une école et une date', async () => {
      const docs = [
        {
          eleveId: ELEVE_ID,
          statut: StatutPresence.PRESENT,
          saisiPar: USER_ID,
        },
      ];
      const service = makeService({
        find: jest.fn().mockReturnValue({
          lean: () => ({ exec: jest.fn().mockResolvedValue(docs) }),
        }),
      });
      const result = await service.findByClasseAndDate(
        ECOLE_ID,
        '2026-03-21',
        USER_ID,
        [Role.DIRECTEUR],
      );
      expect(result).toHaveLength(1);
      expect(result[0].statut).toBe(StatutPresence.PRESENT);
    });

    it('restreint aux élèves de la section pour un enseignant', async () => {
      const sectionId = new Types.ObjectId().toString();
      const presenceModel = makePresenceModel();
      const sectionAccess = makeSectionAccess({
        resolveAllowedSections: jest.fn().mockResolvedValue([sectionId]),
      });
      const eleveModel = makeEleveModel({
        find: findReturning([{ _id: new Types.ObjectId() }]),
      });
      const service = new PresencesService(
        presenceModel as never,
        makeUserModel() as never,
        eleveModel as never,
        sectionAccess as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
      );
      await service.findByClasseAndDate(
        ECOLE_ID,
        '2026-03-21',
        USER_ID,
        [Role.ENSEIGNANT],
        sectionId,
      );
      expect(presenceModel.find).toHaveBeenCalled();
      const filterArg = presenceModel.find.mock.calls[0][0] as Record<
        string,
        unknown
      >;
      expect(filterArg.eleveId).toBeDefined();
    });

    it("n'applique aucun filtre élève pour le personnel non enseignant", async () => {
      const presenceModel = makePresenceModel();
      const service = new PresencesService(
        presenceModel as never,
        makeUserModel() as never,
        makeEleveModel() as never,
        makeSectionAccess() as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
      );
      await service.findByClasseAndDate(ECOLE_ID, '2026-03-21', USER_ID, [
        Role.DIRECTEUR,
      ]);
      const filterArg = presenceModel.find.mock.calls[0][0] as Record<
        string,
        unknown
      >;
      expect(filterArg.eleveId).toBeUndefined();
    });
  });

  describe('bulkUpsert', () => {
    it('retourne upserted, modified, total', async () => {
      const id2 = new Types.ObjectId().toString();
      const id3 = new Types.ObjectId().toString();
      const eleves = [
        { _id: ELEVE_ID, ecoleId: ECOLE_ID, sectionId: null, parentIds: [] },
        { _id: id2, ecoleId: ECOLE_ID, sectionId: null, parentIds: [] },
        { _id: id3, ecoleId: ECOLE_ID, sectionId: null, parentIds: [] },
      ];
      const service = makeService(
        {
          bulkWrite: jest
            .fn()
            .mockResolvedValue({ upsertedCount: 2, modifiedCount: 1 }),
        },
        { find: findReturning(eleves) },
      );
      const result = await service.bulkUpsert(
        {
          ecoleId: ECOLE_ID,
          date: '2026-03-21',
          presences: [
            { eleveId: ELEVE_ID, statut: StatutPresence.PRESENT },
            { eleveId: id2, statut: StatutPresence.ABSENT },
            { eleveId: id3, statut: StatutPresence.CANTINE },
          ],
        },
        USER_ID,
      );
      expect(result.upserted).toBe(2);
      expect(result.modified).toBe(1);
      expect(result.total).toBe(3);
    });

    it('notifie les parents quand un élève est marqué présent', async () => {
      const notificationRules = makeNotificationRules();
      const service = new PresencesService(
        makePresenceModel() as never,
        makeUserModel() as never,
        makeEleveModel({
          find: findReturning([
            {
              _id: ELEVE_ID,
              ecoleId: ECOLE_ID,
              sectionId: null,
              prenom: 'Aya',
              nom: 'Kouamé',
              parentIds: [PARENT_ID],
            },
          ]),
        }) as never,
        makeSectionAccess() as never,
        notificationRules as never,
        makeSmsService() as never,
      );

      await service.bulkUpsert(
        {
          ecoleId: ECOLE_ID,
          date: '2026-03-21',
          presences: [{ eleveId: ELEVE_ID, statut: StatutPresence.PRESENT }],
        },
        USER_ID,
      );

      expect(notificationRules.dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          eventId: `presence:${ELEVE_ID}:2026-03-21:matin`,
          type: NotificationBusinessEventType.PRESENCE_ENREGISTREE,
          recipients: { parents: [PARENT_ID.toHexString()] },
          ressourceId: ELEVE_ID,
        }),
      );
    });

    it('passe saisiPar dans chaque opération', async () => {
      const presenceModel = makePresenceModel();
      const eleveModel = makeEleveModel({
        find: findReturning([
          { _id: ELEVE_ID, ecoleId: ECOLE_ID, sectionId: null, parentIds: [] },
        ]),
      });
      const service = new PresencesService(
        presenceModel as never,
        makeUserModel() as never,
        eleveModel as never,
        makeSectionAccess() as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
      );
      await service.bulkUpsert(
        {
          ecoleId: ECOLE_ID,
          date: '2026-03-21',
          presences: [{ eleveId: ELEVE_ID, statut: StatutPresence.PRESENT }],
        },
        USER_ID,
      );
      const ops = presenceModel.bulkWrite.mock.calls[0][0] as Array<{
        updateOne: { update: { $set: { saisiPar: string } } };
      }>;
      expect(ops[0].updateOne.update.$set.saisiPar).toBe(USER_ID);
    });

    it("rejette un élève d'une autre école", async () => {
      const eleveModel = makeEleveModel({
        find: findReturning([
          {
            _id: ELEVE_ID,
            ecoleId: new Types.ObjectId().toString(),
            sectionId: null,
            parentIds: [],
          },
        ]),
      });
      const service = new PresencesService(
        makePresenceModel() as never,
        makeUserModel() as never,
        eleveModel as never,
        makeSectionAccess() as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
      );
      await expect(
        service.bulkUpsert(
          {
            ecoleId: ECOLE_ID,
            date: '2026-03-21',
            presences: [{ eleveId: ELEVE_ID, statut: StatutPresence.ABSENT }],
          },
          USER_ID,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejette si un élève visé est introuvable', async () => {
      const service = makeService({}, { find: findReturning([]) });
      await expect(
        service.bulkUpsert(
          {
            ecoleId: ECOLE_ID,
            date: '2026-03-21',
            presences: [{ eleveId: ELEVE_ID, statut: StatutPresence.PRESENT }],
          },
          USER_ID,
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('update', () => {
    it('retourne la présence mise à jour', async () => {
      const existingDoc = {
        _id: '1',
        ecoleId: { toString: () => ECOLE_ID },
        eleveId: ELEVE_ID,
        statut: StatutPresence.PRESENT,
      };
      const updated = { _id: '1', statut: StatutPresence.JUSTIFIE };
      const service = makeService({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(existingDoc),
        }),
        findByIdAndUpdate: jest.fn().mockReturnValue({
          lean: () => ({ exec: jest.fn().mockResolvedValue(updated) }),
        }),
      });
      const result = await service.update(
        '1',
        { statut: StatutPresence.JUSTIFIE },
        ECOLE_ID,
        STAFF,
      );
      expect(result.statut).toBe(StatutPresence.JUSTIFIE);
    });

    it('lève NotFoundException si présence inexistante', async () => {
      const service = makeService();
      await expect(
        service.update('nonexistent', {}, ECOLE_ID, STAFF),
      ).rejects.toThrow(NotFoundException);
    });

    it('lève ForbiddenException si ecoleId ne correspond pas', async () => {
      const otherEcole = new Types.ObjectId().toString();
      const existingDoc = {
        _id: '1',
        ecoleId: { toString: () => otherEcole },
        eleveId: ELEVE_ID,
      };
      const service = makeService({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(existingDoc),
        }),
      });
      await expect(service.update('1', {}, ECOLE_ID, STAFF)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('getStats', () => {
    it('retourne des zéros si aucune présence', async () => {
      const service = makeService();
      const result = await service.getStats(
        ECOLE_ID,
        '2026-03-01',
        '2026-03-31',
        undefined,
        STAFF,
      );
      expect(result.present).toBe(0);
      expect(result.absent).toBe(0);
      expect(result.cantine).toBe(0);
      expect(result.total).toBe(0);
    });

    it('agrège correctement les statuts', async () => {
      const service = makeService({
        aggregate: jest.fn().mockResolvedValue([
          { _id: 'present', count: 15 },
          { _id: 'absent', count: 3 },
          { _id: 'cantine', count: 8 },
        ]),
      });
      const result = await service.getStats(
        ECOLE_ID,
        '2026-03-01',
        '2026-03-31',
        undefined,
        STAFF,
      );
      expect(result.present).toBe(15);
      expect(result.absent).toBe(3);
      expect(result.cantine).toBe(8);
      expect(result.total).toBe(26);
    });
  });
});
