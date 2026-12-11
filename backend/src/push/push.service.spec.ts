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
    const { service, subscriptionModel, deliveryLogModel } = makeService({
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

    expect(subscriptionModel.find).toHaveBeenCalledWith({
      userId: expect.any(Types.ObjectId),
      ecoleId: expect.any(Types.ObjectId),
      active: true,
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

  it('reste désactivé si WEB_PUSH_ENABLED=false même avec des clés VAPID', () => {
    const { service } = makeService({
      WEB_PUSH_ENABLED: 'false',
      WEB_PUSH_VAPID_PUBLIC_KEY: 'public',
      WEB_PUSH_VAPID_PRIVATE_KEY: 'private',
    });
    service.onModuleInit();
    expect(service.capabilities().configured).toBe(false);
    expect(webpush.setVapidDetails).not.toHaveBeenCalled();
  });

  it('accepte les clés VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY historiques', () => {
    const { service } = makeService({
      VAPID_PUBLIC_KEY: 'public-legacy',
      VAPID_PRIVATE_KEY: 'private-legacy',
    });
    service.onModuleInit();
    expect(service.capabilities()).toEqual({
      configured: true,
      publicKey: 'public-legacy',
    });
  });

  it('applique le sujet VAPID par défaut si non fourni', () => {
    const { service } = makeService({
      WEB_PUSH_VAPID_PUBLIC_KEY: 'public',
      WEB_PUSH_VAPID_PRIVATE_KEY: 'private',
    });
    service.onModuleInit();
    expect(webpush.setVapidDetails).toHaveBeenCalledWith(
      'mailto:admin@doniso.ci',
      'public',
      'private',
    );
  });

  it('register accepte un ecoleId invalide → null', async () => {
    const { service, subscriptionModel } = makeService();
    await service.register(USER_ID.toHexString(), 'pas-un-id', dto);
    const setArg = subscriptionModel.findOneAndUpdate.mock.calls[0][1] as {
      $set: { ecoleId: unknown };
    };
    expect(setArg.$set.ecoleId).toBeNull();
  });

  it("listForUser retourne les abonnements actifs de l'utilisateur", async () => {
    const { service } = makeService({
      WEB_PUSH_VAPID_PUBLIC_KEY: 'public',
      WEB_PUSH_VAPID_PRIVATE_KEY: 'private',
    });
    service.onModuleInit();
    const result = await service.listForUser(USER_ID.toHexString());
    expect(result.configured).toBe(true);
    expect(result.total).toBe(1);
    expect(result.items[0]).toMatchObject({
      id: SUBSCRIPTION_ID.toHexString(),
      platform: 'pwa',
      deviceLabel: 'Android parent',
    });
  });

  it("send ne fait rien si le service n'est pas configuré", async () => {
    const { service, subscriptionModel } = makeService();
    await service.send({
      ecoleId: ECOLE_ID.toHexString(),
      destinataireId: USER_ID.toHexString(),
      type: TypeNotification.NOUVEAU_MESSAGE,
      priorite: PrioriteNotification.NORMALE,
      titre: 'x',
      corps: 'x',
    });
    expect(subscriptionModel.find).not.toHaveBeenCalled();
    expect(webpush.sendNotification).not.toHaveBeenCalled();
  });

  it("send ne fait rien si l'utilisateur n'a aucun abonnement actif", async () => {
    const subscriptionModel = makeSubscriptionModel();
    subscriptionModel.find = jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    });
    const service = new PushService(
      makeConfig({
        WEB_PUSH_VAPID_PUBLIC_KEY: 'public',
        WEB_PUSH_VAPID_PRIVATE_KEY: 'private',
      }) as never,
      subscriptionModel as never,
      makeDeliveryLogModel() as never,
    );
    service.onModuleInit();
    await service.send({
      ecoleId: ECOLE_ID.toHexString(),
      destinataireId: USER_ID.toHexString(),
      type: TypeNotification.NOUVEAU_MESSAGE,
      priorite: PrioriteNotification.NORMALE,
      titre: 'x',
      corps: 'x',
    });
    expect(webpush.sendNotification).not.toHaveBeenCalled();
  });

  it('génère un eventId par défaut si non fourni', async () => {
    const { service } = makeService({
      WEB_PUSH_VAPID_PUBLIC_KEY: 'public',
      WEB_PUSH_VAPID_PRIVATE_KEY: 'private',
    });
    service.onModuleInit();
    await service.send({
      ecoleId: ECOLE_ID.toHexString(),
      destinataireId: USER_ID.toHexString(),
      type: TypeNotification.NOUVEAU_MESSAGE,
      priorite: PrioriteNotification.NORMALE,
      titre: 'x',
      corps: 'x',
      ressourceId: 'res-1',
    });
    expect(webpush.sendNotification).toHaveBeenCalledWith(
      expect.anything(),
      expect.stringContaining(
        `"eventId":"${TypeNotification.NOUVEAU_MESSAGE}:${USER_ID.toHexString()}:res-1"`,
      ),
      expect.anything(),
    );
  });

  it('désactive un abonnement expiré (404/410) après échec d’envoi', async () => {
    (webpush.sendNotification as jest.Mock).mockRejectedValueOnce(
      Object.assign(new Error('Gone'), { statusCode: 410 }),
    );
    const { service, subscriptionModel, deliveryLogModel } = makeService({
      WEB_PUSH_VAPID_PUBLIC_KEY: 'public',
      WEB_PUSH_VAPID_PRIVATE_KEY: 'private',
    });
    service.onModuleInit();
    await service.send({
      ecoleId: ECOLE_ID.toHexString(),
      destinataireId: USER_ID.toHexString(),
      type: TypeNotification.NOUVEAU_MESSAGE,
      priorite: PrioriteNotification.NORMALE,
      titre: 'x',
      corps: 'x',
    });
    expect(subscriptionModel.updateOne).toHaveBeenCalledWith(
      { _id: SUBSCRIPTION_ID },
      expect.objectContaining({ disabledReason: 'endpoint_invalid' }),
    );
    expect(deliveryLogModel.create).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'failed', errorCode: '410' }),
    );
  });

  it('journalise un échec sans désactiver pour une autre erreur (ex: 500)', async () => {
    (webpush.sendNotification as jest.Mock).mockRejectedValueOnce(
      Object.assign(new Error('Server error'), { statusCode: 500 }),
    );
    const { service, subscriptionModel } = makeService({
      WEB_PUSH_VAPID_PUBLIC_KEY: 'public',
      WEB_PUSH_VAPID_PRIVATE_KEY: 'private',
    });
    service.onModuleInit();
    await service.send({
      ecoleId: ECOLE_ID.toHexString(),
      destinataireId: USER_ID.toHexString(),
      type: TypeNotification.NOUVEAU_MESSAGE,
      priorite: PrioriteNotification.NORMALE,
      titre: 'x',
      corps: 'x',
    });
    expect(subscriptionModel.updateOne).not.toHaveBeenCalled();
  });

  describe('contenu neutre et deep links', () => {
    async function sendAndCapture(
      overrides: Partial<Parameters<PushService['send']>[0]>,
    ) {
      const { service } = makeService({
        WEB_PUSH_VAPID_PUBLIC_KEY: 'public',
        WEB_PUSH_VAPID_PRIVATE_KEY: 'private',
      });
      service.onModuleInit();
      await service.send({
        ecoleId: ECOLE_ID.toHexString(),
        destinataireId: USER_ID.toHexString(),
        type: TypeNotification.NOUVEAU_MESSAGE,
        priorite: PrioriteNotification.NORMALE,
        titre: 'Titre normal',
        corps: 'Corps normal',
        ...overrides,
      });
      const call = (webpush.sendNotification as jest.Mock).mock.calls.slice(
        -1,
      )[0];
      return JSON.parse(call[1] as string) as {
        notification: {
          title: string;
          body: string;
          data: { deepLink: string };
        };
      };
    }

    it('titre neutre "Alerte DONISO" pour une priorité URGENTE', async () => {
      const payload = await sendAndCapture({
        priorite: PrioriteNotification.URGENTE,
      });
      expect(payload.notification.title).toBe('Alerte DONISO');
    });

    it('utilise un titre de catégorie neutre pour une priorité normale', async () => {
      const payload = await sendAndCapture({});
      expect(payload.notification.title).toBe('Nouveau message');
    });

    it('corps neutre pour INCIDENT_SECURITE', async () => {
      const payload = await sendAndCapture({
        type: TypeNotification.INCIDENT_SECURITE,
      });
      expect(payload.notification.body).toBe(
        'Une information de sécurité est disponible dans DONISO.',
      );
    });

    it('corps neutre pour NOUVEAU_MESSAGE', async () => {
      const payload = await sendAndCapture({});
      expect(payload.notification.body).toBe(
        'Vous avez reçu un nouveau message dans DONISO.',
      );
    });

    it('deepLink /agenda pour EVENEMENT_AJOUTE', async () => {
      const payload = await sendAndCapture({
        type: TypeNotification.EVENEMENT_AJOUTE,
      });
      expect(payload.notification.data.deepLink).toBe('/agenda');
    });

    it('deepLink /sante?eleve=<id> pour VALIDATION_REQUISE avec ressourceId', async () => {
      const payload = await sendAndCapture({
        type: TypeNotification.VALIDATION_REQUISE,
        ressourceId: 'eleve-1',
      });
      expect(payload.notification.data.deepLink).toBe('/sante?eleve=eleve-1');
    });

    it.each([
      TypeNotification.DOSSIER_DEPOSE,
      TypeNotification.DOSSIER_MODIFIE_FAMILLE,
    ])(
      '%s ouvre directement le dossier transmis, quelle que soit son année',
      async (type) => {
        const payload = await sendAndCapture({
          type,
          ressourceId: 'dossier-2027',
        });
        expect(payload.notification.data.deepLink).toBe(
          '/inscriptions/dossier-2027',
        );
      },
    );

    it('deepLink /notifications par défaut pour un type non mappé', async () => {
      const payload = await sendAndCapture({
        type: 'TYPE_INCONNU' as TypeNotification,
      });
      expect(payload.notification.data.deepLink).toBe('/notifications');
    });

    it.each([
      [TypeNotification.PHOTO_AJOUTEE, '/journal-de-vie'],
      [TypeNotification.DEVOIR_AJOUTE, '/parent/aide-maison'],
      [TypeNotification.NOUVEAU_ACQUIS, '/parent/aide-maison'],
      [TypeNotification.BULLETIN_PUBLIE, '/bulletins'],
      [TypeNotification.PAIEMENT_ECHEANCE, '/mes-paiements'],
      [TypeNotification.PAIEMENT_CONFIRME, '/mes-paiements'],
      [TypeNotification.APPEL_NON_FAIT, '/presences'],
      [TypeNotification.VALIDATION_REQUISE, '/sante'],
      [TypeNotification.DOSSIER_DEPOSE, '/inscriptions'],
      [TypeNotification.DOSSIER_MODIFIE_FAMILLE, '/inscriptions'],
      [TypeNotification.DOSSIER_INSCRIT, '/parent/dashboard'],
      [TypeNotification.CONSENTEMENT_EXPIRE, '/consentements'],
      [TypeNotification.EXPORT_DISPONIBLE, '/profil'],
      [TypeNotification.ALERTE_DECROCHAGE, '/alerte-decrochage'],
      [TypeNotification.SIGE_SYNC_ECHEC, '/connecteur-sige'],
      [TypeNotification.RAPPORT_DISPONIBLE, '/pilotage-national'],
      [TypeNotification.INCIDENT_SECURITE, '/notifications'],
      [TypeNotification.INCIDENT_TECHNIQUE, '/notifications'],
      [TypeNotification.ECOLE_SILENCIEUSE, '/notifications'],
      [TypeNotification.ACCES_SENSIBLE, '/notifications'],
      [TypeNotification.ALERTE_ACCES, '/notifications'],
    ])('deepLink %s → %s', async (type, deepLink) => {
      const payload = await sendAndCapture({ type });
      expect(payload.notification.data.deepLink).toBe(deepLink);
    });
  });

  describe('ttlFor', () => {
    it.each([
      [PrioriteNotification.URGENTE, 3600],
      [PrioriteNotification.IMPORTANTE, 6 * 3600],
      [PrioriteNotification.NORMALE, 24 * 3600],
    ])('priorite %s → TTL %d', async (priorite, ttl) => {
      const { service } = makeService({
        WEB_PUSH_VAPID_PUBLIC_KEY: 'public',
        WEB_PUSH_VAPID_PRIVATE_KEY: 'private',
      });
      service.onModuleInit();
      await service.send({
        ecoleId: ECOLE_ID.toHexString(),
        destinataireId: USER_ID.toHexString(),
        type: TypeNotification.NOUVEAU_MESSAGE,
        priorite,
        titre: 'x',
        corps: 'x',
      });
      expect(webpush.sendNotification).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        { TTL: ttl },
      );
    });
  });
});
