import { MongoMemoryServer } from 'mongodb-memory-server';
import { Connection, createConnection, Types } from 'mongoose';
import {
  NotificationSettingsSchema,
  NOTIFICATION_SETTING_KEYS,
} from './notification-settings.schema';
import { NotificationSchema, TypeNotification } from './notification.schema';
import { NotificationsService } from './notifications.service';

describe('Préférences de notification avec MongoDB', () => {
  let mongo: MongoMemoryServer;
  let db: Connection;
  let service: NotificationsService;
  const gateway = {
    notifySettingsUpdated: jest.fn(),
    notifyNewNotification: jest.fn(),
  };
  const native = { send: jest.fn().mockResolvedValue(undefined) };
  const web = { send: jest.fn().mockResolvedValue(undefined) };
  const id = () => new Types.ObjectId().toHexString();

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create({
      instance: { launchTimeout: 60_000 },
    });
    db = await createConnection(mongo.getUri()).asPromise();
    const settings = db.model(
      'NotificationSettings',
      NotificationSettingsSchema,
    );
    await settings.init();
    service = new NotificationsService(
      db.model('Notification', NotificationSchema) as never,
      settings as never,
      native as never,
      gateway as never,
      web as never,
    );
  }, 120_000);

  afterAll(async () => {
    await db?.close();
    await mongo?.stop();
  });

  it('conserve les refus historiques même si le premier changement réactive les devoirs', async () => {
    const ecoleId = new Types.ObjectId();
    const userId = new Types.ObjectId();
    await db
      .model('NotificationSettings')
      .collection.insertOne({ ecoleId, userId, devoir: false });
    const read = () => service.getSettings(String(ecoleId), String(userId));
    expect((await read()).acquis).toBe(false);
    await service.updateSettings(String(ecoleId), String(userId), {
      devoir: true,
    });
    expect(await read()).toMatchObject({ acquis: false, devoir: true });
    await service.updateSettings(String(ecoleId), String(userId), {
      acquis: true,
    });
    await service.updateSettings(String(ecoleId), String(userId), {
      devoir: false,
    });
    expect(await read()).toMatchObject({ acquis: true, devoir: false });
  });

  it('isole les refus par école et compte et filtre avant tout envoi', async () => {
    const ecoleId = id();
    const destinataireId = id();
    const dto = {
      ecoleId,
      destinataireId,
      type: TypeNotification.SORTIE_ENREGISTREE,
      titre: 'Sortie',
      corps: 'Test',
    };
    await service.updateSettings(ecoleId, destinataireId, { presence: false });
    await service.updateSettings(ecoleId, destinataireId, { absence: true });
    expect(await service.create(dto)).toBeNull();
    expect(await db.model('Notification').countDocuments({ ecoleId })).toBe(0);
    for (const send of [gateway.notifyNewNotification, native.send, web.send]) {
      expect(send).not.toHaveBeenCalled();
    }
    await service.create({ ...dto, destinataireId: id() });
    await service.create({ ...dto, ecoleId: id() });
    expect(await db.model('Notification').countDocuments()).toBe(2);
    for (const send of [gateway.notifyNewNotification, native.send, web.send]) {
      expect(send).toHaveBeenCalledTimes(2);
    }
  });

  it('bloque chaque type déclaré lorsque les catégories sont toutes refusées', async () => {
    const ecoleId = id();
    const destinataireId = id();
    await service.updateSettings(
      ecoleId,
      destinataireId,
      Object.fromEntries(NOTIFICATION_SETTING_KEYS.map((key) => [key, false])),
    );
    gateway.notifyNewNotification.mockClear();
    native.send.mockClear();
    web.send.mockClear();
    for (const type of Object.values(TypeNotification)) {
      expect(
        await service.create({
          ecoleId,
          destinataireId,
          type,
          titre: type,
          corps: 'Test',
        }),
      ).toBeNull();
    }
    expect(await db.model('Notification').countDocuments({ ecoleId })).toBe(0);
    for (const send of [gateway.notifyNewNotification, native.send, web.send]) {
      expect(send).not.toHaveBeenCalled();
    }
  });
});
