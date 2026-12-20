import { ConflictException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { PointageService } from './pointage.service';

const ECOLE_ID = new Types.ObjectId().toHexString();
const SECTION_ID = new Types.ObjectId().toHexString();
const ELEVE_OID = new Types.ObjectId();
const ELEVE_ID = ELEVE_OID.toHexString();
const PARENT_ID = new Types.ObjectId();
const STAFF_USER = {
  userId: new Types.ObjectId().toHexString(),
  roles: ['DIRECTEUR'],
};

function leanExec(value: unknown) {
  return { lean: () => ({ exec: () => Promise.resolve(value) }) };
}

function makeNotificationRules() {
  return {
    dispatch: jest.fn().mockResolvedValue({ requested: 1, created: 1 }),
  };
}

function makeSectionAccess() {
  return {
    getSectionIdsForUser: jest.fn().mockResolvedValue(null),
  };
}

describe('PointageService.getBySection', () => {
  it('retourne [] si le périmètre de sections autorisées est vide', async () => {
    const svc = new PointageService(
      {} as never,
      {} as never,
      makeNotificationRules() as never,
      makeSectionAccess() as never,
    );
    expect(
      await svc.getBySection(ECOLE_ID, undefined, '2026-06-03', []),
    ).toEqual([]);
  });

  it('fusionne élèves et pointages du jour', async () => {
    const eleveModel = {
      find: jest.fn().mockReturnValue({
        sort: () =>
          leanExec([
            {
              _id: ELEVE_OID,
              prenom: 'Aya',
              nom: 'Kouamé',
              genre: 'Fille',
              photoMinioPath: null,
            },
          ]),
      }),
    };
    const pointageModel = {
      find: jest
        .fn()
        .mockReturnValue(
          leanExec([
            { eleveId: ELEVE_OID, heureArrivee: '08:05', heureDepart: null },
          ]),
        ),
    };
    const svc = new PointageService(
      pointageModel as never,
      eleveModel as never,
      makeNotificationRules() as never,
      makeSectionAccess() as never,
      { find: () => ({ select: () => leanExec([{ eleveId: ELEVE_OID, session: 'matin' }]) }) } as never,
    );
    const res = await svc.getBySection(ECOLE_ID, SECTION_ID, '2026-06-03');
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({
      eleveId: ELEVE_ID,
      prenom: 'Aya',
      absencesAVerifier: ['matin'],
      heureArrivee: '08:05',
    });
  });

  it("liste tous les élèves actifs de l'école sans sectionId pour un rôle non restreint", async () => {
    const eleveModel = {
      find: jest.fn().mockReturnValue({ sort: () => leanExec([]) }),
    };
    const pointageModel = { find: jest.fn().mockReturnValue(leanExec([])) };
    const svc = new PointageService(
      pointageModel as never,
      eleveModel as never,
      makeNotificationRules() as never,
      makeSectionAccess() as never,
    );

    await svc.getBySection(ECOLE_ID, undefined, '2026-06-03', null);

    expect(eleveModel.find).toHaveBeenCalledWith({
      ecoleId: new Types.ObjectId(ECOLE_ID),
      actif: true,
    });
  });
});

describe('PointageService.pointerArrivee / pointerDepart', () => {
  it('lève NotFound si élève introuvable', async () => {
    const eleveModel = { findOne: jest.fn().mockReturnValue(leanExec(null)) };
    const svc = new PointageService(
      {} as never,
      eleveModel as never,
      makeNotificationRules() as never,
      makeSectionAccess() as never,
    );
    await expect(
      svc.pointerArrivee(ECOLE_ID, ELEVE_ID, '2026-06-03', STAFF_USER),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("upsert l'heure d'arrivée", async () => {
    const revoked = new Types.ObjectId();
    const eleveModel = {
      findOne: jest.fn().mockReturnValue(
        leanExec({
          _id: ELEVE_OID,
          prenom: 'Aya',
          nom: 'Kouamé',
          sectionId: new Types.ObjectId(),
          parentIds: [PARENT_ID, revoked],
          parentIdsRevoques: [revoked],
        }),
      ),
    };
    const notificationRules = makeNotificationRules();
    const pointageModel = {
      findOneAndUpdate: jest.fn().mockReturnValue({
        exec: () => Promise.resolve({ ok: 1, heureArrivee: '08:05' }),
      }),
    };
    const svc = new PointageService(
      pointageModel as never,
      eleveModel as never,
      notificationRules as never,
      makeSectionAccess() as never,
    );

    await svc.pointerArrivee(ECOLE_ID, ELEVE_ID, '2026-06-03', STAFF_USER);
    expect(eleveModel.findOne).toHaveBeenCalledWith({
      _id: ELEVE_OID,
      ecoleId: new Types.ObjectId(ECOLE_ID),
      actif: true,
    }, expect.stringContaining('parentIdsRevoques'));
    const [, update, opts] = pointageModel.findOneAndUpdate.mock.calls[0];
    expect(update.$set.arriveePar).toEqual(STAFF_USER.userId);
    expect(pointageModel.findOneAndUpdate.mock.calls[0][0]).toMatchObject({
      heureArrivee: null, heureDepart: null,
    });
    expect(update.$set.heureArrivee).toMatch(/^\d{2}:\d{2}$/);
    expect(opts).toMatchObject({ upsert: true, returnDocument: 'after' });
    expect(notificationRules.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: `pointage:arrivee:${ELEVE_ID}:2026-06-03`,
        recipients: { parents: [PARENT_ID.toHexString()] },
        ressourceId: ELEVE_ID,
      }),
    );
  });

  it('refuse un départ sans arrivée et une arrivée en double sans notifier', async () => {
    const notifications = makeNotificationRules();
    const writes = jest.fn()
      .mockReturnValueOnce({ exec: async () => null })
      .mockReturnValueOnce({ exec: async () => { throw Object.assign(new Error(), { code: 11000 }); } });
    const service = new PointageService(
      { findOneAndUpdate: writes } as never,
      { findOne: () => leanExec({ _id: ELEVE_OID, parentIds: [PARENT_ID] }) } as never,
      notifications as never, makeSectionAccess() as never,
    );
    await expect(service.pointerDepart(ECOLE_ID, ELEVE_ID, '2026-06-03', STAFF_USER))
      .rejects.toThrow(ConflictException);
    await expect(service.pointerArrivee(ECOLE_ID, ELEVE_ID, '2026-06-03', STAFF_USER))
      .rejects.toThrow(ConflictException);
    expect(notifications.dispatch).not.toHaveBeenCalled();
  });

  it("enregistre l'heure de départ après une arrivée", async () => {
    const eleveModel = {
      findOne: jest.fn().mockReturnValue(
        leanExec({
          _id: ELEVE_OID,
          prenom: 'Aya',
          nom: 'Kouamé',
          sectionId: null,
          parentIds: [PARENT_ID],
        }),
      ),
    };
    const notificationRules = makeNotificationRules();
    const pointageModel = {
      findOneAndUpdate: jest.fn().mockReturnValue({
        exec: () => Promise.resolve({ ok: 1, heureDepart: '16:05' }),
      }),
    };
    const svc = new PointageService(
      pointageModel as never,
      eleveModel as never,
      notificationRules as never,
      makeSectionAccess() as never,
    );

    await svc.pointerDepart(ECOLE_ID, ELEVE_ID, '2026-06-03', STAFF_USER);
    const [, update] = pointageModel.findOneAndUpdate.mock.calls[0];
    expect(update.$set.departPar).toEqual(STAFF_USER.userId);
    expect(pointageModel.findOneAndUpdate.mock.calls[0][2].upsert).toBe(false);
    expect(update.$set.heureDepart).toMatch(/^\d{2}:\d{2}$/);
    expect(notificationRules.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: `pointage:depart:${ELEVE_ID}:2026-06-03`,
        recipients: { parents: [PARENT_ID.toHexString()] },
        ressourceId: ELEVE_ID,
      }),
    );
  });
});

describe('PointageService.getHistorique', () => {
  function pointageModelWith(list: unknown[]) {
    return {
      find: jest.fn().mockReturnValue({ sort: () => leanExec(list) }),
    };
  }

  it('retourne [] si enseignant sans section (sectionIds=[])', async () => {
    const svc = new PointageService(
      pointageModelWith([]) as never,
      {} as never,
      makeNotificationRules() as never,
      makeSectionAccess() as never,
    );
    expect(
      await svc.getHistorique(ECOLE_ID, '2026-06-01', '2026-06-30', []),
    ).toEqual([]);
  });

  it("n'applique aucun filtre section si sectionIds null, et enrichit les noms", async () => {
    const pointageModel = pointageModelWith([
      { eleveId: ELEVE_OID, date: '2026-06-03', heureArrivee: '08:00' },
    ]);
    const eleveModel = {
      find: jest.fn().mockReturnValue({
        select: () =>
          leanExec([
            { _id: ELEVE_OID, prenom: 'Yao', nom: 'Bamba', genre: 'Garçon' },
          ]),
      }),
    };
    const svc = new PointageService(
      pointageModel as never,
      eleveModel as never,
      makeNotificationRules() as never,
      makeSectionAccess() as never,
    );

    const res = await svc.getHistorique(
      ECOLE_ID,
      '2026-06-01',
      '2026-06-30',
      null,
    );
    const filter = pointageModel.find.mock.calls[0][0] as Record<
      string,
      unknown
    >;
    expect(filter.sectionId).toBeUndefined();
    expect(res[0]).toMatchObject({ prenom: 'Yao', nom: 'Bamba' });
  });

  it('retire les élèves sortis du périmètre enseignant mais conserve les archives direction', async () => {
    const records = pointageModelWith([{ eleveId: ELEVE_OID }]);
    const pupils = {
      find: jest.fn()
        .mockReturnValueOnce({ select: () => leanExec([]) })
        .mockReturnValueOnce({ select: () => leanExec([{ _id: ELEVE_OID, prenom: 'Aya' }]) }),
    };
    const svc = new PointageService(
      records as never, pupils as never,
      makeNotificationRules() as never, makeSectionAccess() as never,
    );
    const history = (restricted: boolean) =>
      svc.getHistorique(ECOLE_ID, '2026-06-01', '2026-06-30', [SECTION_ID], restricted);
    expect(await history(true)).toEqual([]);
    expect(pupils.find).toHaveBeenCalledWith(expect.objectContaining({
      ecoleId: new Types.ObjectId(ECOLE_ID),
      actif: true,
      sectionId: { $in: [new Types.ObjectId(SECTION_ID)] },
    }));
    expect(await history(false)).toMatchObject([{ prenom: 'Aya' }]);
    expect(pupils.find.mock.calls[1][0]).not.toHaveProperty('sectionId');
  });

  it('filtre par sectionIds fournis ($in)', async () => {
    const pointageModel = pointageModelWith([]);
    const eleveModel = {
      find: jest.fn().mockReturnValue({ select: () => leanExec([]) }),
    };
    const svc = new PointageService(
      pointageModel as never,
      eleveModel as never,
      makeNotificationRules() as never,
      makeSectionAccess() as never,
    );

    await svc.getHistorique(ECOLE_ID, '2026-06-01', '2026-06-30', [SECTION_ID]);
    const filter = pointageModel.find.mock.calls[0][0] as {
      sectionId?: { $in: unknown[] };
    };
    expect(filter.sectionId?.$in).toHaveLength(1);
  });
});

describe('PointageService.resetPointage', () => {
  it('supprime le pointage et confirme', async () => {
    const pointageModel = {
      deleteOne: jest
        .fn()
        .mockReturnValue({ exec: () => Promise.resolve({ deletedCount: 1 }) }),
    };
    const svc = new PointageService(
      pointageModel as never,
      {} as never,
      makeNotificationRules() as never,
      makeSectionAccess() as never,
    );
    expect(await svc.resetPointage(ECOLE_ID, ELEVE_ID, '2026-06-03')).toEqual({
      reset: true,
    });
    expect(pointageModel.deleteOne).toHaveBeenCalledTimes(1);
  });
});

describe('PointageService — horodatage de la saisie hors ligne', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-04T15:30:00Z'));
  });
  afterEach(() => {
    jest.useRealTimers();
  });
  function setup() {
    const model = {
      findOneAndUpdate: jest
        .fn()
        .mockReturnValue({
          exec: async () => ({ heureArrivee: '08:00', heureDepart: '12:00' }),
        }),
    };
    const service = new PointageService(
      model as never,
      {
        findOne: () =>
          leanExec({
            _id: ELEVE_OID,
            sectionId: new Types.ObjectId(SECTION_ID),
            parentIds: [],
          }),
      } as never,
      makeNotificationRules() as never,
      makeSectionAccess() as never,
    );
    return { model, service };
  }
  it('conserve 08:00 à l’arrivée même si la synchronisation a lieu à 15:30', async () => {
    const { model, service } = setup();
    await service.pointerArrivee(
      ECOLE_ID,
      ELEVE_ID,
      '2026-12-04',
      STAFF_USER,
      '2026-12-04T08:00:00Z',
    );
    const update = model.findOneAndUpdate.mock.calls[0][1].$set;
    expect(update.heureArrivee).toBe('08:00');
    expect(update.arriveeSaisieLe.toISOString()).toBe(
      '2026-12-04T08:00:00.000Z',
    );
    expect(update.arriveeRecueLe.toISOString()).toBe(
      '2026-12-04T15:30:00.000Z',
    );
  });
  it('conserve également l’heure réelle du départ', async () => {
    const { model, service } = setup();
    await service.pointerDepart(
      ECOLE_ID,
      ELEVE_ID,
      '2026-12-04',
      STAFF_USER,
      '2026-12-04T12:00:00Z',
    );
    expect(model.findOneAndUpdate.mock.calls[0][1].$set.heureDepart).toBe(
      '12:00',
    );
  });
  it.each([
    '2026-12-04T16:00:00Z',
    '2026-09-01T08:00:00Z',
    '2026-12-03T08:00:00Z',
    'invalide',
  ])(
    'rejette un horodatage incohérent avant toute écriture : %s',
    async (timestamp) => {
      const { model, service } = setup();
      await expect(
        service.pointerArrivee(
          ECOLE_ID,
          ELEVE_ID,
          '2026-12-04',
          STAFF_USER,
          timestamp,
        ),
      ).rejects.toThrow('Horodatage');
      expect(model.findOneAndUpdate).not.toHaveBeenCalled();
    },
  );
});
