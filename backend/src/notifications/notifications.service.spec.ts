import { NotificationsService } from './notifications.service';
import { PrioriteNotification, TypeNotification } from './notification.schema';
import { Types } from 'mongoose';

const ECOLE_ID = new Types.ObjectId();
const USER_ID = new Types.ObjectId();

function makeFcm() {
  return { send: jest.fn().mockResolvedValue(undefined) };
}

function makeModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    findOne: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    findOneAndUpdate: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest
        .fn()
        .mockResolvedValue({ _id: new Types.ObjectId(), lue: true }),
    }),
    countDocuments: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(0) }),
    updateMany: jest.fn().mockResolvedValue({ modifiedCount: 0 }),
    create: jest.fn().mockResolvedValue({
      _id: new Types.ObjectId(),
      ecoleId: ECOLE_ID,
      destinataireId: USER_ID,
      type: TypeNotification.NOUVEAU_MESSAGE,
      priorite: PrioriteNotification.NORMALE,
      ressourceId: null,
      lue: false,
    }),
    ...overrides,
  };
}

function makeSettingsModel(
  settings: Record<string, boolean> | null = null,
  overrides: Partial<Record<string, jest.Mock>> = {},
) {
  return {
    findOne: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(settings),
    }),
    findOneAndUpdate: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(
        settings ?? {
          presence: true,
          absence: true,
          photo: true,
          message: true,
          evenement: true,
          devoir: true,
          bulletin: true,
          paiement: true,
          securite: true,
          administratif: true,
          institutionnel: true,
        },
      ),
    }),
    ...overrides,
  };
}

function makeGateway() {
  return {
    notifyNewNotification: jest.fn(),
    notifySettingsUpdated: jest.fn(),
  };
}

function makeService(
  model = makeModel(),
  settingsModel = makeSettingsModel(),
  fcm = makeFcm(),
  gateway = makeGateway(),
) {
  return {
    service: new NotificationsService(
      model as never,
      settingsModel as never,
      fcm as never,
      gateway as never,
    ),
    model,
    settingsModel,
    fcm,
    gateway,
  };
}

const baseDto = {
  ecoleId: ECOLE_ID.toHexString(),
  destinataireId: USER_ID.toHexString(),
  type: TypeNotification.NOUVEAU_MESSAGE,
  titre: 'Nouveau message',
  corps: 'Vous avez reçu un message.',
};

describe('NotificationsService', () => {
  describe('create', () => {
    it('crée une notification avec TTL', async () => {
      const fcm = makeFcm();
      const { service, model, gateway } = makeService(
        makeModel({
          countDocuments: jest
            .fn()
            .mockReturnValue({ exec: jest.fn().mockResolvedValue(3) }),
        }),
        makeSettingsModel(),
        fcm,
      );
      await service.create(baseDto);
      const arg = model.create.mock.calls[0][0] as {
        expireAt: Date;
        lue: boolean;
        priorite: PrioriteNotification;
      };
      expect(arg.lue).toBe(false);
      expect(arg.priorite).toBe(PrioriteNotification.NORMALE);
      expect(arg.expireAt.getTime()).toBeGreaterThan(Date.now());
      expect(fcm.send).toHaveBeenCalledWith(
        expect.objectContaining({ badgeCount: 3 }),
      );
      expect(gateway.notifyNewNotification).toHaveBeenCalled();
    });

    // Non-régression : un envoi push fire-and-forget qui rejette sans
    // .catch() devient une rejection de promesse non gérée — Node tue tout
    // le process (toutes les écoles) au moindre incident réseau/Mongo lors
    // d'un envoi. Cf. rapport d'audit API.
    it("ne provoque pas de rejet de promesse non géré si l'envoi FCM échoue", async () => {
      const fcm = { send: jest.fn().mockRejectedValue(new Error('FCM down')) };
      const { service } = makeService(
        makeModel(),
        makeSettingsModel(),
        fcm as never,
      );

      const onUnhandledRejection = jest.fn();
      process.on('unhandledRejection', onUnhandledRejection);
      try {
        await service.create(baseDto);
        // Laisse le temps à la promesse fire-and-forget rejetée d'être traitée.
        await new Promise((resolve) => setImmediate(resolve));
        expect(onUnhandledRejection).not.toHaveBeenCalled();
      } finally {
        process.off('unhandledRejection', onUnhandledRejection);
      }
    });

    it("ne provoque pas de rejet de promesse non géré si l'envoi Web Push échoue", async () => {
      const model = makeModel();
      const settingsModel = makeSettingsModel();
      const fcm = makeFcm();
      const gateway = makeGateway();
      const webPush = {
        send: jest.fn().mockRejectedValue(new Error('Push down')),
      };
      const service = new NotificationsService(
        model as never,
        settingsModel as never,
        fcm as never,
        gateway as never,
        webPush as never,
      );

      const onUnhandledRejection = jest.fn();
      process.on('unhandledRejection', onUnhandledRejection);
      try {
        await service.create(baseDto);
        await new Promise((resolve) => setImmediate(resolve));
        expect(webPush.send).toHaveBeenCalled();
        expect(onUnhandledRejection).not.toHaveBeenCalled();
      } finally {
        process.off('unhandledRejection', onUnhandledRejection);
      }
    });

    it('accepte une ressourceId optionnelle', async () => {
      const { service, model } = makeService();
      const ressourceId = new Types.ObjectId().toHexString();
      await service.create({ ...baseDto, ressourceId });
      const arg = model.create.mock.calls[0][0] as {
        ressourceId: Types.ObjectId;
      };
      expect(arg.ressourceId.toHexString()).toBe(ressourceId);
    });

    it('ignore complètement la notification si le type est désactivé pour cet utilisateur', async () => {
      const model = makeModel({
        countDocuments: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(1) }),
      });
      const settingsModel = makeSettingsModel({
        presence: true,
        absence: true,
        photo: true,
        message: false,
        evenement: true,
        devoir: true,
      });
      const fcm = makeFcm();
      const gateway = makeGateway();
      const service = new NotificationsService(
        model as never,
        settingsModel as never,
        fcm as never,
        gateway as never,
      );

      const result = await service.create(baseDto);

      expect(result).toBeNull();
      expect(model.create).not.toHaveBeenCalled();
      expect(model.countDocuments).not.toHaveBeenCalled();
      expect(gateway.notifyNewNotification).not.toHaveBeenCalled();
      expect(fcm.send).not.toHaveBeenCalled();
    });

    it('désactive seulement le destinataire concerné et laisse les autres recevoir', async () => {
      const otherUserId = new Types.ObjectId();
      const settingsModel = makeSettingsModel(null, {
        findOne: jest
          .fn()
          .mockImplementation(({ userId }: { userId: Types.ObjectId }) => ({
            lean: jest.fn().mockReturnThis(),
            exec: jest
              .fn()
              .mockResolvedValue(
                userId.toHexString() === USER_ID.toHexString()
                  ? { message: false }
                  : { message: true },
              ),
          })),
      });
      const model = makeModel();
      const fcm = makeFcm();
      const gateway = makeGateway();
      const service = new NotificationsService(
        model as never,
        settingsModel as never,
        fcm as never,
        gateway as never,
      );

      await service.create(baseDto);
      const resultForOtherUser = await service.create({
        ...baseDto,
        destinataireId: otherUserId.toHexString(),
      });

      expect(resultForOtherUser).not.toBeNull();
      expect(model.create).toHaveBeenCalledTimes(1);
      expect(model.create.mock.calls[0][0]).toEqual(
        expect.objectContaining({
          ecoleId: ECOLE_ID,
          destinataireId: otherUserId,
        }),
      );
      expect(fcm.send).toHaveBeenCalledTimes(1);
      expect(fcm.send).toHaveBeenCalledWith(
        expect.objectContaining({
          ecoleId: ECOLE_ID.toHexString(),
          destinataireId: otherUserId.toHexString(),
        }),
      );
    });

    it('ne recrée pas une notification avec la même clé de dédoublonnage', async () => {
      const existing = { _id: new Types.ObjectId(), dedupeKey: 'message:1' };
      const model = makeModel({
        findOne: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(existing),
        }),
      });
      const fcm = makeFcm();
      const gateway = makeGateway();
      const service = new NotificationsService(
        model as never,
        makeSettingsModel() as never,
        fcm as never,
        gateway as never,
      );

      const result = await service.create({
        ...baseDto,
        dedupeKey: 'message:1',
      });

      expect(result).toBe(existing);
      expect(model.create).not.toHaveBeenCalled();
      expect(fcm.send).not.toHaveBeenCalled();
      expect(gateway.notifyNewNotification).not.toHaveBeenCalled();
    });

    it('retourne la notification existante si une création concurrente déclenche E11000', async () => {
      const existing = { _id: new Types.ObjectId(), dedupeKey: 'message:race' };
      const findOne = jest
        .fn()
        .mockReturnValueOnce({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(null),
        })
        .mockReturnValueOnce({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(existing),
        });
      const model = makeModel({
        findOne,
        create: jest.fn().mockRejectedValue({ code: 11000 }),
      });
      const fcm = makeFcm();
      const gateway = makeGateway();
      const service = new NotificationsService(
        model as never,
        makeSettingsModel() as never,
        fcm as never,
        gateway as never,
      );

      const result = await service.create({
        ...baseDto,
        dedupeKey: 'message:race',
      });

      expect(result).toBe(existing);
      expect(model.create).toHaveBeenCalled();
      expect(findOne).toHaveBeenCalledTimes(2);
      expect(fcm.send).not.toHaveBeenCalled();
      expect(gateway.notifyNewNotification).not.toHaveBeenCalled();
    });
  });

  describe('findByUser', () => {
    it('retourne une page vide si aucune notification', async () => {
      const { service } = makeService();
      const result = await service.findByUser(
        ECOLE_ID.toHexString(),
        USER_ID.toHexString(),
      );
      expect(result.items).toHaveLength(0);
      expect(result.total).toBe(0);
    });

    it('retourne les notifications avec pagination', async () => {
      const notifs = [
        { type: TypeNotification.ABSENCE_ENREGISTREE, lue: false },
      ];
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          skip: jest.fn().mockReturnThis(),
          limit: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(notifs),
        }),
        countDocuments: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(1) }),
      });
      const { service } = makeService(model);
      const result = await service.findByUser(
        ECOLE_ID.toHexString(),
        USER_ID.toHexString(),
      );
      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
    });
  });

  describe('countUnread', () => {
    it('retourne le nombre de non-lues', async () => {
      const model = makeModel({
        countDocuments: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(5) }),
      });
      const { service } = makeService(model);
      const result = await service.countUnread(
        ECOLE_ID.toHexString(),
        USER_ID.toHexString(),
      );
      expect(result.nonLues).toBe(5);
    });
  });

  describe('markAsRead', () => {
    it('marque une notification comme lue avec cloisonnement ecoleId', async () => {
      const model = makeModel();
      const { service } = makeService(model);
      const notifId = new Types.ObjectId().toHexString();
      const result = await service.markAsRead(
        notifId,
        ECOLE_ID.toHexString(),
        USER_ID.toHexString(),
      );
      expect(model.findOneAndUpdate).toHaveBeenCalled();
      const filter = model.findOneAndUpdate.mock.calls[0][0] as Record<
        string,
        unknown
      >;
      expect(filter).toHaveProperty('ecoleId');
      expect(result).toHaveProperty('lue', true);
    });
  });

  describe('markResourcesAsRead', () => {
    it('marque les notifications de plusieurs ressources valides comme lues', async () => {
      const photoA = new Types.ObjectId().toHexString();
      const photoB = new Types.ObjectId().toHexString();
      const model = makeModel({
        updateMany: jest.fn().mockResolvedValue({ modifiedCount: 2 }),
      });
      const { service } = makeService(model);

      const result = await service.markResourcesAsRead(
        ECOLE_ID.toHexString(),
        USER_ID.toHexString(),
        [photoA, photoB, photoA, 'id-invalide'],
      );

      expect(model.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          ressourceId: {
            $in: [expect.any(Types.ObjectId), expect.any(Types.ObjectId)],
          },
          lue: false,
        }),
        { lue: true },
      );
      expect(result.updated).toBe(2);
    });

    it("n'interroge pas Mongo si aucune ressource valide n'est fournie", async () => {
      const model = makeModel();
      const { service } = makeService(model);

      const result = await service.markResourcesAsRead(
        ECOLE_ID.toHexString(),
        USER_ID.toHexString(),
        ['id-invalide'],
      );

      expect(model.updateMany).not.toHaveBeenCalled();
      expect(result.updated).toBe(0);
    });
  });

  describe('markAllAsRead', () => {
    it('met à jour toutes les non-lues', async () => {
      const model = makeModel({
        updateMany: jest.fn().mockResolvedValue({ modifiedCount: 7 }),
      });
      const { service } = makeService(model);
      const result = await service.markAllAsRead(
        ECOLE_ID.toHexString(),
        USER_ID.toHexString(),
      );
      expect(result.updated).toBe(7);
    });
  });

  describe('settings', () => {
    it.each([
      [TypeNotification.SORTIE_ENREGISTREE, 'presence', 'absence'],
      [TypeNotification.NOUVEAU_ACQUIS, 'acquis', 'devoir'],
      [TypeNotification.DEVOIR_AJOUTE, 'devoir', 'acquis'],
    ] as const)('%s dépend uniquement de %s', async (type, key, other) => {
      for (const enabled of [false, true]) {
        const { service, model, gateway, fcm } = makeService(
          makeModel(),
          makeSettingsModel({ [key]: enabled, [other]: !enabled }),
        );
        await service.create({ ...baseDto, type });
        expect(model.create).toHaveBeenCalledTimes(Number(enabled));
        expect(gateway.notifyNewNotification).toHaveBeenCalledTimes(
          Number(enabled),
        );
        expect(fcm.send).toHaveBeenCalledTimes(Number(enabled));
      }
    });

    it('conserve le refus historique des notifications de devoirs pour les acquis', async () => {
      const { service } = makeService(
        makeModel(),
        makeSettingsModel({ devoir: false }),
      );
      const result = await service.create({
        ...baseDto,
        type: TypeNotification.NOUVEAU_ACQUIS,
      });
      expect(result).toBeNull();
    });

    it('retourne les préférences par défaut', async () => {
      const { service } = makeService();
      const result = await service.getSettings(
        ECOLE_ID.toHexString(),
        USER_ID.toHexString(),
      );
      expect(result).toEqual({
        presence: true,
        absence: true,
        photo: true,
        message: true,
        evenement: true,
        devoir: true,
        acquis: true,
        bulletin: true,
        paiement: true,
        securite: true,
        administratif: true,
        institutionnel: true,
      });
    });

    it('met à jour seulement les clés booléennes autorisées', async () => {
      const settingsModel = makeSettingsModel({
        presence: true,
        absence: false,
        photo: true,
        message: true,
        evenement: true,
        devoir: true,
      });
      const { service, gateway } = makeService(makeModel(), settingsModel);

      const result = await service.updateSettings(
        ECOLE_ID.toHexString(),
        USER_ID.toHexString(),
        {
          absence: false,
          photo: true,
        },
      );

      expect(result.absence).toBe(false);
      expect(settingsModel.findOneAndUpdate).toHaveBeenCalled();
      expect(gateway.notifySettingsUpdated).toHaveBeenCalledWith(
        USER_ID.toHexString(),
        result,
      );
    });
  });
});
