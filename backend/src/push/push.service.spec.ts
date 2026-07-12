import { Types } from 'mongoose';
import * as webpush from 'web-push';
import { PushService } from './push.service';
import {
  PrioriteNotification,
  TypeNotification,
} from '../notifications/notification.schema';

jest.mock('web-push', () => ({
  setVapidDetails: jest.fn(),
  sendNotification: jest.fn().mockResolvedValue(undefined),
}));

const USER_ID = new Types.ObjectId();
const ECOLE_ID = new Types.ObjectId();
const SUBSCRIPTION_ID = new Types.ObjectId();

function makeConfig(values: Record<string, string | undefined> = {}) {
  return {
    get: jest.fn((key: string) => values[key]),
  };
}

function queryResult<T>(value: T) {
  return {
    lean: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(value),
  };
}

function makeSubscriptionModel() {
  return {
    findOneAndUpdate: jest.fn().mockReturnValue(
      queryResult({
        _id: SUBSCRIPTION_ID,
        active: true,
      }),
    ),
    updateOne: jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
    }),
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([
        {
          _id: SUBSCRIPTION_ID,
          endpoint: 'https://push.example.test/endpoint',
          p256dh: 'p256dh',
          auth: 'auth',
          platform: 'pwa',
          deviceLabel: 'Android parent',
          lastSeenAt: new Date('2026-06-01T12:00:00.000Z'),
        },
      ]),
    }),
  };
}

function makeDeliveryLogModel() {
  return {
    create: jest.fn().mockResolvedValue({ _id: new Types.ObjectId() }),
  };
}

function makeService(configValues: Record<string, string | undefined> = {}) {
  const subscriptionModel = makeSubscriptionModel();
  const deliveryLogModel = makeDeliveryLogModel();
  const service = new PushService(
    makeConfig(configValues) as never,
    subscriptionModel as never,
    deliveryLogModel as never,
  );
  return { service, subscriptionModel, deliveryLogModel };
}

const dto = {
  endpoint: 'https://push.example.test/endpoint',
  keys: {
    p256dh: 'p256dh',
    auth: 'auth',
  },
  platform: 'pwa',
  userAgent: 'Mozilla/5.0',
};

describe('PushService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('reste désactivé sans clés VAPID', () => {
    const { service } = makeService();

    service.onModuleInit();

    expect(service.capabilities()).toEqual({
      configured: false,
      publicKey: null,
    });
    expect(webpush.setVapidDetails).not.toHaveBeenCalled();
  });

  it('configure Web Push avec les clés VAPID', () => {
    const { service } = makeService({
      WEB_PUSH_VAPID_PUBLIC_KEY: 'public',
      WEB_PUSH_VAPID_PRIVATE_KEY: 'private',
      WEB_PUSH_VAPID_SUBJECT: 'mailto:test@doniso.ci',
    });

    service.onModuleInit();

    expect(service.capabilities()).toEqual({
      configured: true,
      publicKey: 'public',
    });
    expect(webpush.setVapidDetails).toHaveBeenCalledWith(
      'mailto:test@doniso.ci',
      'public',
      'private',
    );
  });

  it('enregistre un abonnement PWA par endpoint', async () => {
    const { service, subscriptionModel } = makeService({
      WEB_PUSH_VAPID_PUBLIC_KEY: 'public',
      WEB_PUSH_VAPID_PRIVATE_KEY: 'private',
    });

    service.onModuleInit();
    const result = await service.register(
      USER_ID.toHexString(),
      ECOLE_ID.toHexString(),
      dto,
    );

    expect(result).toEqual({
      ok: true,
      id: SUBSCRIPTION_ID.toHexString(),
      active: true,
      configured: true,
    });
    expect(subscriptionModel.findOneAndUpdate).toHaveBeenCalledWith(
      { endpoint: dto.endpoint },
      expect.objectContaining({
        $set: expect.objectContaining({
          endpoint: dto.endpoint,
          p256dh: 'p256dh',
          auth: 'auth',
          active: true,
        }),
      }),
      { upsert: true, returnDocument: 'after' },
    );
  });

  it('désactive un abonnement utilisateur', async () => {
    const { service, subscriptionModel } = makeService();

    const result = await service.unregister(USER_ID.toHexString(), {
      endpoint: dto.endpoint,
    });

    expect(result).toEqual({ ok: true, updated: 1 });
    expect(subscriptionModel.updateOne).toHaveBeenCalledWith(
      {
        userId: expect.any(Types.ObjectId),
        endpoint: dto.endpoint,
      },
      expect.objectContaining({
        active: false,
        disabledReason: 'user_unsubscribed',
      }),
    );
  });

  it('envoie une notification structurée et journalise la livraison', async () => {
    const { service, deliveryLogModel } = makeService({
      WEB_PUSH_VAPID_PUBLIC_KEY: 'public',
      WEB_PUSH_VAPID_PRIVATE_KEY: 'private',
    });
    service.onModuleInit();

    await service.send({
      ecoleId: ECOLE_ID.toHexString(),
      destinataireId: USER_ID.toHexString(),
      type: TypeNotification.ABSENCE_ENREGISTREE,
      priorite: PrioriteNotification.URGENTE,
      titre: 'Absence',
      corps: 'Absence enregistrée.',
      ressourceId: 'presence-1',
      eventId: 'absence-1',
    });

    expect(webpush.sendNotification).toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: dto.endpoint }),
      expect.stringContaining('"deepLink":"/parent/dashboard"'),
      { TTL: 3600 },
    );
    expect(deliveryLogModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'web-push',
        category: TypeNotification.ABSENCE_ENREGISTREE,
        priority: PrioriteNotification.URGENTE,
        eventId: 'absence-1',
        status: 'sent',
      }),
    );
  });
});
