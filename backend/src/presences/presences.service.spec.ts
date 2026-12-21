import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PresencesService } from './presences.service';
import { SessionPresence, StatutPresence } from './presence.schema';
import { StatutAbsenceJustification } from './absence-justification.schema';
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
    findOneAndUpdate: jest.fn().mockReturnValue({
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
    findOne: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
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

function makeJustificationModel(
  overrides: Partial<Record<string, jest.Mock>> = {},
) {
  return {
    findOne: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    findOneAndUpdate: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    findByIdAndUpdate: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    ...overrides,
  };
}

function makeUploadService(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    uploadFile: jest.fn().mockResolvedValue('justificatifs/test.pdf'),
    getSignedUrl: jest
      .fn()
      .mockResolvedValue('https://files.test/justificatif'),
    ...overrides,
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
    undefined,
    undefined,
    makeJustificationModel() as never,
    makeUploadService() as never,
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

    it.each([false, true])(
      'envoie une seule alerte de présence ou de retard (enRetard=%s)',
      async (enRetard) => {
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
            presences: [
              { eleveId: ELEVE_ID, statut: StatutPresence.PRESENT, enRetard },
            ],
          },
          USER_ID,
        );

        expect(notificationRules.dispatch).toHaveBeenCalledTimes(1);
        expect(notificationRules.dispatch).toHaveBeenCalledWith(
          expect.objectContaining({
            eventId: `${enRetard ? 'retard' : 'presence'}:${ELEVE_ID}:2026-03-21:matin`,
            type: enRetard
              ? NotificationBusinessEventType.RETARD_ENREGISTRE
              : NotificationBusinessEventType.PRESENCE_ENREGISTREE,
            recipients: { parents: [PARENT_ID.toHexString()] },
            ressourceId: ELEVE_ID,
          }),
        );
      },
    );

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

    it("rejette si l'élève ne relève pas des sections de l'enseignant", async () => {
      const sectionAccess = makeSectionAccess({
        getSectionIdsForUser: jest
          .fn()
          .mockResolvedValue([new Types.ObjectId().toString()]),
      });
      const eleveModel = makeEleveModel({
        find: findReturning([
          {
            _id: ELEVE_ID,
            ecoleId: ECOLE_ID,
            sectionId: new Types.ObjectId(), // section différente
            parentIds: [],
          },
        ]),
      });
      const service = new PresencesService(
        makePresenceModel() as never,
        makeUserModel() as never,
        eleveModel as never,
        sectionAccess as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
      );
      await expect(
        service.bulkUpsert(
          {
            ecoleId: ECOLE_ID,
            date: '2026-03-21',
            presences: [{ eleveId: ELEVE_ID, statut: StatutPresence.PRESENT }],
          },
          USER_ID,
          [Role.ENSEIGNANT],
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('notifie et envoie un SMS aux parents en cas d’absence', async () => {
      const notificationRules = makeNotificationRules();
      const smsService = makeSmsService();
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
        smsService as never,
      );
      await service.bulkUpsert(
        {
          ecoleId: ECOLE_ID,
          date: '2026-03-21',
          presences: [{ eleveId: ELEVE_ID, statut: StatutPresence.ABSENT }],
        },
        USER_ID,
      );
      expect(notificationRules.dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: NotificationBusinessEventType.ABSENCE_ENREGISTREE,
        }),
      );
      expect(smsService.triggerAbsence).toHaveBeenCalledWith(
        ECOLE_ID,
        PARENT_ID.toHexString(),
        'Aya',
        'Kouamé',
        expect.any(String),
      );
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

  describe('justificatifs d’absence parent', () => {
    it("refuse une date d'absence avec une heure pour éviter une présence invisible", async () => {
      const service = makeService();

      await expect(
        service.declarerAbsenceJustifieeParent(
          ECOLE_ID,
          PARENT_ID.toHexString(),
          {
            eleveId: ELEVE_ID,
            date: '2026-03-21T10:00:00.000Z',
            note: 'Certificat médical',
          },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it("refuse une date d'absence calendaire invalide", async () => {
      const service = makeService();

      await expect(
        service.declarerAbsenceJustifieeParent(
          ECOLE_ID,
          PARENT_ID.toHexString(),
          {
            eleveId: ELEVE_ID,
            date: '2026-02-31',
            note: 'Certificat médical',
          },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('refuse une demande parent si l’élève n’est pas rattaché au parent', async () => {
      const service = makeService();

      await expect(
        service.declarerAbsenceJustifieeParent(
          ECOLE_ID,
          PARENT_ID.toHexString(),
          {
            eleveId: ELEVE_ID,
            date: '2026-03-21',
            note: 'Certificat médical',
          },
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('stocke la demande parent avec pièce et notifie la direction', async () => {
      const demandeId = new Types.ObjectId();
      const eleveObjId = new Types.ObjectId(ELEVE_ID);
      const ecoleObjId = new Types.ObjectId(ECOLE_ID);
      const notificationRules = makeNotificationRules();
      const justificationModel = makeJustificationModel({
        findOneAndUpdate: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            _id: demandeId,
            ecoleId: ecoleObjId,
            eleveId: eleveObjId,
            parentId: PARENT_ID,
            date: new Date('2026-03-21'),
            session: SessionPresence.MATIN,
            statut: StatutAbsenceJustification.EN_ATTENTE,
            note: 'Certificat médical',
            piece: {
              objectPath: 'justificatifs/test.pdf',
              originalName: 'certificat.pdf',
              mimeType: 'application/pdf',
              size: 1200,
            },
            createdAt: new Date('2026-03-20'),
          }),
        }),
      });
      const uploadService = makeUploadService({
        uploadFile: jest.fn().mockResolvedValue('justificatifs/test.pdf'),
      });
      const userModel = {
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest
            .fn()
            .mockResolvedValue([
              { _id: new Types.ObjectId(), email: 'dir@test.ml' },
            ]),
        }),
      };
      const eleveModel = makeEleveModel({
        findOne: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            _id: eleveObjId,
            prenom: 'Aya',
            nom: 'Kouamé',
            parentIds: [PARENT_ID],
          }),
        }),
      });
      const service = new PresencesService(
        makePresenceModel() as never,
        userModel as never,
        eleveModel as never,
        makeSectionAccess() as never,
        notificationRules as never,
        makeSmsService() as never,
        undefined,
        undefined,
        justificationModel as never,
        uploadService as never,
      );

      const result = await service.declarerAbsenceJustifieeParent(
        ECOLE_ID,
        PARENT_ID.toHexString(),
        {
          eleveId: ELEVE_ID,
          date: '2026-03-21',
          note: 'Certificat médical',
        },
        {
          originalname: 'certificat.pdf',
          mimetype: 'application/pdf',
          size: 1200,
          buffer: Buffer.from('pdf'),
        },
      );

      expect(uploadService.uploadFile).toHaveBeenCalled();
      expect(justificationModel.findOneAndUpdate).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({
          $set: expect.objectContaining({
            statut: StatutAbsenceJustification.EN_ATTENTE,
            note: 'Certificat médical',
          }),
        }),
        expect.objectContaining({ upsert: true }),
      );
      expect(notificationRules.dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          eventId: expect.stringMatching(
            /^absence-justification:[a-f0-9]{24}:soumise:\d+$/,
          ),
          type: NotificationBusinessEventType.VALIDATION_REQUISE,
          ressourceId: demandeId.toString(),
        }),
      );
      expect(result.statut).toBe(StatutAbsenceJustification.EN_ATTENTE);
    });

    it('liste les demandes en attente quand le statut query est vide', async () => {
      const justificationModel = makeJustificationModel();
      const service = new PresencesService(
        makePresenceModel() as never,
        makeUserModel() as never,
        makeEleveModel() as never,
        makeSectionAccess() as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
        undefined,
        undefined,
        justificationModel as never,
        makeUploadService() as never,
      );

      await service.listerDemandesAbsenceJustifiee(ECOLE_ID, '   ');

      expect(justificationModel.find).toHaveBeenCalledWith(
        expect.objectContaining({
          statut: StatutAbsenceJustification.EN_ATTENTE,
        }),
      );
    });

    it('retourne une erreur claire si le parent filtre avec un eleveId invalide', async () => {
      const eleveModel = makeEleveModel();
      const service = new PresencesService(
        makePresenceModel() as never,
        makeUserModel() as never,
        eleveModel as never,
        makeSectionAccess() as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
        undefined,
        undefined,
        makeJustificationModel() as never,
        makeUploadService() as never,
      );

      await expect(
        service.listerDemandesAbsenceJustifieeParent(
          ECOLE_ID,
          PARENT_ID.toHexString(),
          'eleve-invalide',
        ),
      ).rejects.toThrow(BadRequestException);
      expect(eleveModel.findOne).not.toHaveBeenCalled();
    });

    it('valide une demande et marque automatiquement la présence comme justifiée', async () => {
      const demandeId = new Types.ObjectId();
      const eleveObjId = new Types.ObjectId(ELEVE_ID);
      const ecoleObjId = new Types.ObjectId(ECOLE_ID);
      const demande = {
        _id: demandeId,
        ecoleId: ecoleObjId,
        eleveId: eleveObjId,
        parentId: PARENT_ID,
        date: new Date('2026-03-21'),
        session: SessionPresence.MATIN,
        statut: StatutAbsenceJustification.EN_ATTENTE,
        note: 'Certificat transmis',
        piece: null,
        createdAt: new Date('2026-03-20'),
      };
      const updated = {
        ...demande,
        statut: StatutAbsenceJustification.ACCEPTEE,
        decidedBy: new Types.ObjectId(USER_ID),
        decidedAt: new Date('2026-03-22'),
      };
      const presenceModel = makePresenceModel();
      const justificationModel = makeJustificationModel({
        findOne: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(demande),
        }),
        findOneAndUpdate: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(updated),
        }),
      });
      const eleveModel = makeEleveModel({
        findOne: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            _id: eleveObjId,
            prenom: 'Aya',
            nom: 'Kouamé',
            parentIds: [PARENT_ID],
          }),
        }),
        find: findReturning([
          { _id: eleveObjId, prenom: 'Aya', nom: 'Kouamé' },
        ]),
      });
      const notificationRules = makeNotificationRules();
      const service = new PresencesService(
        presenceModel as never,
        makeUserModel() as never,
        eleveModel as never,
        makeSectionAccess() as never,
        notificationRules as never,
        makeSmsService() as never,
        undefined,
        undefined,
        justificationModel as never,
        makeUploadService() as never,
      );

      await service.accepterDemandeAbsenceJustifiee(
        demandeId.toString(),
        ECOLE_ID,
        STAFF,
      );

      expect(presenceModel.findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          ecoleId: ecoleObjId,
          eleveId: eleveObjId,
          date: demande.date,
          session: SessionPresence.MATIN,
        }),
        expect.objectContaining({
          $set: expect.objectContaining({
            statut: StatutPresence.JUSTIFIE,
            saisiPar: USER_ID,
          }),
        }),
        expect.objectContaining({ upsert: true }),
      );
      expect(justificationModel.findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          _id: demandeId,
          ecoleId: ecoleObjId,
          statut: StatutAbsenceJustification.EN_ATTENTE,
        }),
        expect.objectContaining({
          $set: expect.objectContaining({
            statut: StatutAbsenceJustification.ACCEPTEE,
          }),
        }),
        expect.any(Object),
      );
    });

    it("n'écrit pas la présence si la demande vient d'être traitée ailleurs", async () => {
      const demandeId = new Types.ObjectId();
      const eleveObjId = new Types.ObjectId(ELEVE_ID);
      const ecoleObjId = new Types.ObjectId(ECOLE_ID);
      const demande = {
        _id: demandeId,
        ecoleId: ecoleObjId,
        eleveId: eleveObjId,
        parentId: PARENT_ID,
        date: new Date('2026-03-21'),
        session: SessionPresence.MATIN,
        statut: StatutAbsenceJustification.EN_ATTENTE,
        note: 'Certificat transmis',
        piece: null,
        createdAt: new Date('2026-03-20'),
      };
      const presenceModel = makePresenceModel();
      const justificationModel = makeJustificationModel({
        findOne: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(demande),
        }),
        findOneAndUpdate: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(null),
        }),
      });
      const eleveModel = makeEleveModel({
        findOne: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            _id: eleveObjId,
            prenom: 'Aya',
            nom: 'Kouamé',
            parentIds: [PARENT_ID],
          }),
        }),
      });
      const service = new PresencesService(
        presenceModel as never,
        makeUserModel() as never,
        eleveModel as never,
        makeSectionAccess() as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
        undefined,
        undefined,
        justificationModel as never,
        makeUploadService() as never,
      );

      await expect(
        service.accepterDemandeAbsenceJustifiee(
          demandeId.toString(),
          ECOLE_ID,
          STAFF,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(presenceModel.findOneAndUpdate).not.toHaveBeenCalled();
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

    it('scope aux enfants du parent', async () => {
      const eleveModel = makeEleveModel({
        find: findReturning([{ _id: new Types.ObjectId(ELEVE_ID) }]),
      });
      const presenceModel = makePresenceModel();
      const service = new PresencesService(
        presenceModel as never,
        makeUserModel() as never,
        eleveModel as never,
        makeSectionAccess() as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
      );
      await service.getStats(ECOLE_ID, '2026-03-01', '2026-03-31', undefined, {
        userId: PARENT_ID.toHexString(),
        roles: [Role.PARENT],
      });
      expect(eleveModel.find).toHaveBeenCalledWith(
        expect.objectContaining({ parentIds: expect.any(Types.ObjectId) }),
      );
    });

    it('retourne vide si le parent n’a aucun enfant', async () => {
      const eleveModel = makeEleveModel({ find: findReturning([]) });
      const service = new PresencesService(
        makePresenceModel() as never,
        makeUserModel() as never,
        eleveModel as never,
        makeSectionAccess() as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
      );
      const result = await service.getStats(
        ECOLE_ID,
        '2026-03-01',
        '2026-03-31',
        undefined,
        { userId: PARENT_ID.toHexString(), roles: [Role.PARENT] },
      );
      expect(result.total).toBe(0);
    });

    it('retourne vide si eleveIds demandé est un tableau vide (sans restriction de rôle)', async () => {
      const service = makeService();
      const result = await service.getStats(
        ECOLE_ID,
        '2026-03-01',
        '2026-03-31',
        [],
        STAFF,
      );
      expect(result.total).toBe(0);
    });

    it("restreint à l'intersection élève demandé / sections autorisées pour un enseignant", async () => {
      const sectionId = new Types.ObjectId().toString();
      const eleveObjId = new Types.ObjectId();
      const sectionAccess = makeSectionAccess({
        getSectionIdsForUser: jest.fn().mockResolvedValue([sectionId]),
      });
      const eleveModel = makeEleveModel({
        find: findReturning([{ _id: eleveObjId }]),
      });
      const presenceModel = makePresenceModel();
      const service = new PresencesService(
        presenceModel as never,
        makeUserModel() as never,
        eleveModel as never,
        sectionAccess as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
      );
      await service.getStats(
        ECOLE_ID,
        '2026-03-01',
        '2026-03-31',
        [eleveObjId.toString()],
        { userId: USER_ID, roles: [Role.ENSEIGNANT] },
      );
      expect(presenceModel.aggregate).toHaveBeenCalled();
    });
  });

  describe('getStatsEleves', () => {
    it('agrège les stats par élève avec pourcentages', async () => {
      const eleveObjId = new Types.ObjectId();
      const service = makeService({
        aggregate: jest.fn().mockResolvedValue([
          { _id: { eleveId: eleveObjId, statut: 'present' }, count: 8 },
          { _id: { eleveId: eleveObjId, statut: 'absent' }, count: 2 },
        ]),
      });
      const result = await service.getStatsEleves(
        ECOLE_ID,
        '2026-03-01',
        '2026-03-31',
        USER_ID,
        [Role.DIRECTEUR],
      );
      expect(result).toHaveLength(1);
      expect(result[0].total).toBe(10);
      expect(result[0].pctPresent).toBe(80);
      expect(result[0].pctAbsent).toBe(20);
    });

    it('retourne [] si aucune section assignée', async () => {
      const sectionAccess = makeSectionAccess({
        resolveAllowedSections: jest.fn().mockResolvedValue([]),
      });
      const service = new PresencesService(
        makePresenceModel() as never,
        makeUserModel() as never,
        makeEleveModel() as never,
        sectionAccess as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
      );
      const result = await service.getStatsEleves(
        ECOLE_ID,
        '2026-03-01',
        '2026-03-31',
        USER_ID,
        [Role.ENSEIGNANT],
      );
      expect(result).toEqual([]);
    });
  });

  describe('findByEleveRange / findByEleveMonth', () => {
    it("retourne les présences d'un enfant pour le bon parent", async () => {
      const eleveModel = makeEleveModel({
        findById: undefined,
        find: undefined,
      });
      eleveModel.findOne = jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({ _id: ELEVE_ID }),
      }) as never;
      const presenceModel = makePresenceModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([{ statut: 'present' }]),
        }),
      });
      const service = new PresencesService(
        presenceModel as never,
        makeUserModel() as never,
        eleveModel as never,
        makeSectionAccess() as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
      );
      const result = await service.findByEleveMonth(
        ELEVE_ID,
        2026,
        3,
        PARENT_ID.toHexString(),
        ECOLE_ID,
      );
      expect(result).toHaveLength(1);
      expect(eleveModel.findOne).toHaveBeenCalledWith(expect.objectContaining({
        ecoleId: new Types.ObjectId(ECOLE_ID),
        parentIdsRevoques: { $ne: PARENT_ID },
      }));
      await expect(service.findByEleveMonth(ELEVE_ID, 2026, 3, PARENT_ID.toHexString()))
        .rejects.toThrow(ForbiddenException);
      expect(presenceModel.find).toHaveBeenCalledTimes(1);
    });

    it("lève ForbiddenException si l'enfant n'appartient pas au parent", async () => {
      const eleveModel = makeEleveModel();
      eleveModel.findOne = jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(null),
      }) as never;
      const service = new PresencesService(
        makePresenceModel() as never,
        makeUserModel() as never,
        eleveModel as never,
        makeSectionAccess() as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
      );
      await expect(
        service.findByEleveRange(
          ELEVE_ID,
          new Date('2026-03-01'),
          new Date('2026-03-31'),
          PARENT_ID.toHexString(),
          ECOLE_ID,
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('findHistorique', () => {
    it('retourne les présences enrichies (nom élève, email saisisseur)', async () => {
      const eleveObjId = new Types.ObjectId();
      const presenceModel = makePresenceModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest
            .fn()
            .mockResolvedValue([
              { eleveId: eleveObjId, saisiPar: USER_ID, statut: 'present' },
            ]),
        }),
      });
      const eleveModel = makeEleveModel({
        find: findReturning([
          { _id: eleveObjId, prenom: 'Aya', nom: 'Kouamé' },
        ]),
      });
      const userModel = {
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest
            .fn()
            .mockResolvedValue([{ _id: USER_ID, email: 'ens@ecole.ml' }]),
        }),
      };
      const service = new PresencesService(
        presenceModel as never,
        userModel as never,
        eleveModel as never,
        makeSectionAccess() as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
      );
      const result = await service.findHistorique(
        ECOLE_ID,
        '2026-03-01',
        '2026-03-31',
        USER_ID,
        [Role.DIRECTEUR],
      );
      expect(result[0].prenom).toBe('Aya');
      expect(result[0].saisiPar).toBe('ens@ecole.ml');
    });

    it('retourne [] si enseignant sans section', async () => {
      const sectionAccess = makeSectionAccess({
        getSectionIdsForUser: jest.fn().mockResolvedValue([]),
      });
      const service = new PresencesService(
        makePresenceModel() as never,
        makeUserModel() as never,
        makeEleveModel() as never,
        sectionAccess as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
      );
      const result = await service.findHistorique(
        ECOLE_ID,
        '2026-03-01',
        '2026-03-31',
        USER_ID,
        [Role.ENSEIGNANT],
      );
      expect(result).toEqual([]);
    });

    it('retourne [] si aucun élève dans les sections autorisées', async () => {
      const sectionId = new Types.ObjectId().toString();
      const sectionAccess = makeSectionAccess({
        getSectionIdsForUser: jest.fn().mockResolvedValue([sectionId]),
      });
      const eleveModel = makeEleveModel({ find: findReturning([]) });
      const service = new PresencesService(
        makePresenceModel() as never,
        makeUserModel() as never,
        eleveModel as never,
        sectionAccess as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
      );
      const result = await service.findHistorique(
        ECOLE_ID,
        '2026-03-01',
        '2026-03-31',
        USER_ID,
        [Role.ENSEIGNANT],
      );
      expect(eleveModel.find).toHaveBeenCalledWith({
        ecoleId: new Types.ObjectId(ECOLE_ID),
        sectionId: { $in: [new Types.ObjectId(sectionId)] },
      });
      expect(result).toEqual([]);
    });
  });

  describe('getAlertes', () => {
    it("retourne les élèves dépassant le seuil d'absences", async () => {
      const eleveObjId = new Types.ObjectId();
      const service = makeService({
        aggregate: jest
          .fn()
          .mockResolvedValue([{ _id: eleveObjId, absences: 4 }]),
      });
      const result = await service.getAlertes(ECOLE_ID, 3, 30, STAFF);
      expect(result).toEqual([{ eleveId: eleveObjId.toString(), absences: 4 }]);
    });

    it('retourne [] si enseignant sans section', async () => {
      const sectionAccess = makeSectionAccess({
        getSectionIdsForUser: jest.fn().mockResolvedValue([]),
      });
      const service = new PresencesService(
        makePresenceModel() as never,
        makeUserModel() as never,
        makeEleveModel() as never,
        sectionAccess as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
      );
      const result = await service.getAlertes(ECOLE_ID, 3, 30, {
        userId: USER_ID,
        roles: [Role.ENSEIGNANT],
      });
      expect(result).toEqual([]);
    });

    it('exclut les jours de fermeture (ADR-013) du filtre agrégation', async () => {
      const presenceModel = makePresenceModel({
        aggregate: jest.fn().mockResolvedValue([]),
      });
      const periodeFermee = {
        dateDebut: new Date('2026-03-10'),
        dateFin: new Date('2026-03-15'),
      };
      const calendrierScolaire = {
        getPeriodesFermeesDansPlage: jest
          .fn()
          .mockResolvedValue([periodeFermee]),
      };
      const service = new PresencesService(
        presenceModel as never,
        makeUserModel() as never,
        makeEleveModel() as never,
        makeSectionAccess() as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
        undefined,
        calendrierScolaire as never,
      );

      await service.getAlertes(ECOLE_ID, 3, 30, STAFF);

      expect(
        calendrierScolaire.getPeriodesFermeesDansPlage,
      ).toHaveBeenCalledWith(ECOLE_ID, expect.any(Date), expect.any(Date));
      const pipeline = (presenceModel.aggregate as jest.Mock).mock.calls[0][0];
      const match = pipeline[0].$match;
      expect(match.$nor).toEqual([
        {
          date: { $gte: periodeFermee.dateDebut, $lte: periodeFermee.dateFin },
        },
      ]);
    });

    it("n'ajoute pas de $nor quand aucune période fermée ne chevauche la plage", async () => {
      const presenceModel = makePresenceModel({
        aggregate: jest.fn().mockResolvedValue([]),
      });
      const calendrierScolaire = {
        getPeriodesFermeesDansPlage: jest.fn().mockResolvedValue([]),
      };
      const service = new PresencesService(
        presenceModel as never,
        makeUserModel() as never,
        makeEleveModel() as never,
        makeSectionAccess() as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
        undefined,
        calendrierScolaire as never,
      );

      await service.getAlertes(ECOLE_ID, 3, 30, STAFF);

      const pipeline = (presenceModel.aggregate as jest.Mock).mock.calls[0][0];
      expect(pipeline[0].$match.$nor).toBeUndefined();
    });
  });

  describe('QR code (generateQrToken / scanQr)', () => {
    function eleveAccessible() {
      return makeEleveModel({
        findById: undefined,
        find: undefined,
      });
    }

    it('génère un token QR signé pour un élève accessible', async () => {
      const eleveModel = eleveAccessible();
      eleveModel.findOne = jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({
          _id: new Types.ObjectId(ELEVE_ID),
          prenom: 'Aya',
          nom: 'Kouamé',
          sectionId: null,
        }),
      }) as never;
      const service = new PresencesService(
        makePresenceModel() as never,
        makeUserModel() as never,
        eleveModel as never,
        makeSectionAccess() as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
      );
      const result = await service.generateQrToken(ECOLE_ID, ELEVE_ID, STAFF);
      expect(result.token.split('.')).toHaveLength(2);
      expect(result.eleve.prenom).toBe('Aya');
    });

    it('lève NotFoundException si élève introuvable ou inactif', async () => {
      const eleveModel = eleveAccessible();
      eleveModel.findOne = jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(null),
      }) as never;
      const service = new PresencesService(
        makePresenceModel() as never,
        makeUserModel() as never,
        eleveModel as never,
        makeSectionAccess() as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
      );
      await expect(
        service.generateQrToken(ECOLE_ID, ELEVE_ID, STAFF),
      ).rejects.toThrow(NotFoundException);
    });

    it("lève ForbiddenException si l'enseignant n'a pas accès à la section de l'élève", async () => {
      const eleveModel = eleveAccessible();
      eleveModel.findOne = jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({
          _id: new Types.ObjectId(ELEVE_ID),
          sectionId: new Types.ObjectId(),
        }),
      }) as never;
      const sectionAccess = makeSectionAccess({
        getSectionIdsForUser: jest
          .fn()
          .mockResolvedValue([new Types.ObjectId().toString()]),
      });
      const service = new PresencesService(
        makePresenceModel() as never,
        makeUserModel() as never,
        eleveModel as never,
        sectionAccess as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
      );
      await expect(
        service.generateQrToken(ECOLE_ID, ELEVE_ID, {
          userId: USER_ID,
          roles: [Role.ENSEIGNANT],
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('scanne un QR valide et enregistre la présence', async () => {
      const eleveModel = eleveAccessible();
      eleveModel.findOne = jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({
          _id: new Types.ObjectId(ELEVE_ID),
          prenom: 'Aya',
          nom: 'Kouamé',
          sectionId: null,
        }),
      }) as never;
      const presenceModel = makePresenceModel({
        findOneAndUpdate: jest.fn().mockReturnValue({
          lean: () => ({
            exec: jest.fn().mockResolvedValue({ statut: 'present' }),
          }),
        }),
      });
      const service = new PresencesService(
        presenceModel as never,
        makeUserModel() as never,
        eleveModel as never,
        makeSectionAccess() as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
      );
      const { token } = await service.generateQrToken(
        ECOLE_ID,
        ELEVE_ID,
        STAFF,
      );
      const result = await service.scanQr(ECOLE_ID, token, STAFF);
      expect(result.mode).toBe('qr');
      expect(presenceModel.findOneAndUpdate).toHaveBeenCalled();
    });

    it("lève ForbiddenException si le QR ne correspond pas à l'école appelante", async () => {
      const eleveModel = eleveAccessible();
      eleveModel.findOne = jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({
          _id: new Types.ObjectId(ELEVE_ID),
          sectionId: null,
        }),
      }) as never;
      const service = new PresencesService(
        makePresenceModel() as never,
        makeUserModel() as never,
        eleveModel as never,
        makeSectionAccess() as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
      );
      const { token } = await service.generateQrToken(
        ECOLE_ID,
        ELEVE_ID,
        STAFF,
      );
      const autreEcole = new Types.ObjectId().toString();
      await expect(service.scanQr(autreEcole, token, STAFF)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('lève BadRequestException pour un token malformé', async () => {
      const service = makeService();
      await expect(
        service.scanQr(ECOLE_ID, 'token-invalide-sans-point', STAFF),
      ).rejects.toThrow('QR invalide');
    });

    it('lève BadRequestException pour une signature falsifiée', async () => {
      const service = makeService();
      await expect(
        service.scanQr(ECOLE_ID, 'corps.signature-fausse', STAFF),
      ).rejects.toThrow('QR invalide');
    });

    it('lève BadRequestException pour un token expiré', async () => {
      const eleveModel = eleveAccessible();
      eleveModel.findOne = jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({
          _id: new Types.ObjectId(ELEVE_ID),
          sectionId: null,
        }),
      }) as never;
      const service = new PresencesService(
        makePresenceModel() as never,
        makeUserModel() as never,
        eleveModel as never,
        makeSectionAccess() as never,
        makeNotificationRules() as never,
        makeSmsService() as never,
      );
      const realNow = Date.now;
      Date.now = () => new Date('2020-01-01').getTime();
      const { token } = await service.generateQrToken(
        ECOLE_ID,
        ELEVE_ID,
        STAFF,
      );
      Date.now = realNow;
      await expect(service.scanQr(ECOLE_ID, token, STAFF)).rejects.toThrow(
        'QR expiré',
      );
    });
  });
});
