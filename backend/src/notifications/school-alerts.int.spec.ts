import { ConflictException, NotFoundException } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Connection, createConnection, Types } from 'mongoose';
import { AcquisSchema } from '../acquis/acquis.schema';
import { AppreciationSchema } from '../appreciations/appreciation.schema';
import { UserSchema } from '../auth/user.schema';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums/roles.enum';
import { EleveSchema } from '../eleves/eleve.schema';
import { PresenceSchema, SessionPresence } from '../presences/presence.schema';
import { SectionSchema } from '../sections/section.schema';
import { NotificationSettingsSchema } from './notification-settings.schema';
import { NotificationSchema, TypeNotification } from './notification.schema';
import {
  NotificationBusinessEventType,
  NotificationRulesService,
} from './notification-rules.service';
import { NotificationsService } from './notifications.service';
import { SchoolAlertsController } from './school-alerts.controller';
import { SchoolAlertsService } from './school-alerts.service';
import { FamilyPublicationsService } from './family-publications.service';

describe('Alertes scolaires avec MongoDB', () => {
  let mongo: MongoMemoryServer;
  let db: Connection;
  let alerts: SchoolAlertsService;
  let families: FamilyPublicationsService;
  let notifications: NotificationsService;
  const gateway = {
    notifySettingsUpdated: jest.fn(),
    notifyNewNotification: jest.fn(),
  };
  const push = { send: jest.fn().mockResolvedValue(undefined) };
  const school = new Types.ObjectId();
  const ecoleId = String(school);
  const section = new Types.ObjectId();
  const pupil = new Types.ObjectId();
  const teacher = new Types.ObjectId();
  const parent = new Types.ObjectId();
  const siblingParent = new Types.ObjectId();
  const revoked = new Types.ObjectId();
  const otherSchool = new Types.ObjectId();
  const year = '2026-2027';
  const date = new Date().toISOString().slice(0, 10);

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create({
      instance: { launchTimeout: 60_000 },
    });
    db = await createConnection(mongo.getUri()).asPromise();
    const settings = db.model(
      'NotificationSettings',
      NotificationSettingsSchema,
    );
    const model = db.model('Notification', NotificationSchema);
    const pupils = db.model('Eleve', EleveSchema);
    const users = db.model('User', UserSchema);
    const classes = db.model('Section', SectionSchema);
    const presence = db.model('Presence', PresenceSchema);
    const skills = db.model('Acquis', AcquisSchema);
    const comments = db.model('Appreciation', AppreciationSchema);
    await Promise.all([model.init(), settings.init()]);
    notifications = new NotificationsService(
      model as never,
      settings as never,
      push as never,
      gateway as never,
      push as never,
    );
    const rules = new NotificationRulesService(notifications);
    families = new FamilyPublicationsService(
      pupils as never,
      users as never,
      rules,
    );
    alerts = new SchoolAlertsService(
      pupils as never,
      classes as never,
      users as never,
      presence as never,
      skills as never,
      comments as never,
      families,
      rules,
    );
    await users.collection.insertMany(
      [parent, siblingParent, teacher, revoked, otherSchool].map((_id) => ({
        _id,
        ecoleId: _id === otherSchool ? String(new Types.ObjectId()) : ecoleId,
        roles: [_id === teacher ? Role.ENSEIGNANT : Role.PARENT],
        email: String(_id) + '@example.test',
      })),
    );
    await classes.collection.insertOne({
      _id: section,
      nom: 'PS',
      niveau: 'PS',
      anneeScol: year,
      active: true,
      ecoleId: school,
      enseignantId: teacher,
    });
    const base = { ecoleId: school, actif: true, sectionId: section };
    await pupils.collection.insertMany([
      {
        ...base,
        _id: pupil,
        prenom: 'Test',
        parentIds: [parent, revoked, otherSchool, teacher],
        parentIdsRevoques: [revoked],
      },
      {
        ...base,
        _id: new Types.ObjectId(),
        parentIds: [parent, siblingParent],
      },
      {
        ...base,
        _id: new Types.ObjectId(),
        actif: false,
        parentIds: [revoked],
      },
    ]);
  }, 120_000);

  beforeEach(async () => {
    await Promise.all(
      ['Notification', 'NotificationSettings', 'Acquis', 'Presence'].map(
        (name) => db.model(name).deleteMany({}),
      ),
    );
    push.send.mockClear();
  });

  afterAll(async () => {
    await db?.close();
    await mongo?.stop();
  });

  it.each(['announceReport', 'remindAttendance'] as const)(
    'réserve %s à la direction et aux administrateurs',
    (method) => {
      expect(
        Reflect.getMetadata(
          ROLES_KEY,
          SchoolAlertsController.prototype[method],
        ),
      ).toEqual([Role.DIRECTEUR, Role.ADMIN]);
    },
  );

  it('cible les familles actives et autorisées de la classe, une seule fois par publication', async () => {
    const post = String(new Types.ObjectId());
    for (let i = 0; i < 2; i++) {
      await families.notify(ecoleId, post, {
        type: NotificationBusinessEventType.JOURNAL_VIE_PUBLIE,
        sectionId: String(section),
      });
    }
    const rows = await db
      .model('Notification')
      .find({ type: TypeNotification.PHOTO_AJOUTEE });
    expect(rows.map((r) => String(r.destinataireId)).sort()).toEqual(
      [String(parent), String(siblingParent)].sort(),
    );
    expect(push.send).toHaveBeenCalledTimes(4);
  });

  it('ne transmet une activité qu’au parent de l’élève et respecte le choix Devoirs', async () => {
    const publish = () =>
      families.notify(ecoleId, String(new Types.ObjectId()), {
        type: NotificationBusinessEventType.DEVOIR_AJOUTE,
        eleveId: String(pupil),
      });
    await notifications.updateSettings(ecoleId, String(parent), {
      devoir: false,
      acquis: true,
    });
    await publish();
    expect(push.send).not.toHaveBeenCalled();
    await notifications.updateSettings(ecoleId, String(parent), {
      devoir: true,
      acquis: false,
    });
    await publish();
    expect(
      await db.model('Notification').countDocuments({ destinataireId: parent }),
    ).toBe(1);
    expect(push.send).toHaveBeenCalledTimes(2);
  });

  it('refuse un bulletin vide ou hors école et annonce le bilan une fois par année', async () => {
    const announce = () => alerts.announceReport(ecoleId, String(pupil), year);
    await expect(announce()).rejects.toThrow(ConflictException);
    await db
      .model('Acquis')
      .collection.insertOne({
        eleveId: pupil,
        ecoleId: school,
        periode: year + '-T1',
      });
    await expect(
      alerts.announceReport(String(otherSchool), String(pupil), year),
    ).rejects.toThrow(NotFoundException);
    await notifications.updateSettings(ecoleId, String(parent), {
      bulletin: false,
    });
    await announce();
    expect(push.send).not.toHaveBeenCalled();
    await notifications.updateSettings(ecoleId, String(parent), {
      bulletin: true,
    });
    await announce();
    await announce();
    expect(
      await db
        .model('Notification')
        .countDocuments({
          type: TypeNotification.BULLETIN_PUBLIE,
          destinataireId: parent,
        }),
    ).toBe(1);
    expect(push.send).toHaveBeenCalledTimes(2);
  });

  it('vérifie la séance en base et le choix de l’enseignant avant toute relance', async () => {
    const remind = () =>
      alerts.remindAttendance(
        ecoleId,
        String(section),
        date,
        SessionPresence.MATIN,
      );
    await notifications.updateSettings(ecoleId, String(teacher), {
      administratif: false,
    });
    await remind();
    expect(push.send).not.toHaveBeenCalled();
    await notifications.updateSettings(ecoleId, String(teacher), {
      administratif: true,
    });
    await remind();
    await remind();
    expect(
      await db
        .model('Notification')
        .countDocuments({
          type: TypeNotification.APPEL_NON_FAIT,
          destinataireId: teacher,
        }),
    ).toBe(1);
    const ids = await db.model('Eleve').distinct('_id', { actif: true });
    await db
      .model('Presence')
      .collection.insertMany(
        ids.map((eleveId) => ({
          eleveId,
          ecoleId: school,
          date: new Date(date),
          session: SessionPresence.MATIN,
        })),
      );
    await expect(remind()).rejects.toThrow(ConflictException);
    await alerts.remindAttendance(
      ecoleId,
      String(section),
      date,
      SessionPresence.APRES_MIDI,
    );
    expect(push.send).toHaveBeenCalledTimes(4);
  });
});
