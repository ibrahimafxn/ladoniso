import * as admin from 'firebase-admin';
import { FcmService } from './fcm.service';
import {
  PrioriteNotification,
  TypeNotification,
} from '../notifications/notification.schema';

jest.mock('firebase-admin', () => ({
  apps: [] as unknown[],
  credential: { cert: jest.fn().mockReturnValue('cred') },
  initializeApp: jest.fn(),
  messaging: jest.fn(),
}));

function makeConfig(values: Record<string, string | undefined>) {
  return { get: jest.fn((key: string) => values[key]) };
}

function makeDevices(tokens: string[] = []) {
  return {
    getTokensForUser: jest.fn().mockResolvedValue(tokens),
    removeToken: jest.fn().mockResolvedValue(undefined),
  };
}

const basePayload = {
  ecoleId: 'ecole-1',
  destinataireId: 'user-1',
  type: TypeNotification.NOUVEAU_ACQUIS,
  titre: 'Nouvel acquis — Awa Coulibaly',
  corps: 'Awa Coulibaly a validé un nouvel acquis.',
};

describe('FcmService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (admin.apps as unknown[]).length = 0;
  });

  describe('onModuleInit', () => {
    it('ne s’initialise pas si FCM_ENABLED=false', () => {
      const service = new FcmService(
        makeConfig({ FCM_ENABLED: 'false' }) as never,
        makeDevices() as never,
      );
      service.onModuleInit();
      expect(admin.initializeApp).not.toHaveBeenCalled();
    });

    it('ne s’initialise pas si FIREBASE_SERVICE_ACCOUNT absent', () => {
      const service = new FcmService(
        makeConfig({}) as never,
        makeDevices() as never,
      );
      service.onModuleInit();
      expect(admin.initializeApp).not.toHaveBeenCalled();
    });

    it('réutilise une app Firebase déjà initialisée', () => {
      (admin.apps as unknown[]).push({});
      const service = new FcmService(
        makeConfig({ FIREBASE_SERVICE_ACCOUNT: '{"project_id":"x"}' }) as never,
        makeDevices() as never,
      );
      service.onModuleInit();
      expect(admin.initializeApp).not.toHaveBeenCalled();
    });

    it('initialise Firebase Admin avec le service account fourni', () => {
      const service = new FcmService(
        makeConfig({
          FIREBASE_SERVICE_ACCOUNT: '{"project_id":"x"}',
        }) as never,
        makeDevices() as never,
      );
      service.onModuleInit();
      expect(admin.initializeApp).toHaveBeenCalledWith({ credential: 'cred' });
    });

    it('journalise une erreur si le JSON du service account est invalide', () => {
      const service = new FcmService(
        makeConfig({ FIREBASE_SERVICE_ACCOUNT: 'pas-du-json' }) as never,
        makeDevices() as never,
      );
      expect(() => service.onModuleInit()).not.toThrow();
      expect(admin.initializeApp).not.toHaveBeenCalled();
    });
  });

  describe('send', () => {
    it("n'envoie rien si le service n'est pas initialisé", async () => {
      const service = new FcmService(
        makeConfig({}) as never,
        makeDevices(['tok1']) as never,
      );
      await service.send(basePayload);
      expect(admin.messaging).not.toHaveBeenCalled();
    });

    it("n'envoie rien si l'utilisateur n'a aucun token", async () => {
      const sendEachForMulticast = jest.fn();
      (admin.messaging as unknown as jest.Mock).mockReturnValue({
        sendEachForMulticast,
      });
      const service = new FcmService(
        makeConfig({ FIREBASE_SERVICE_ACCOUNT: '{"project_id":"x"}' }) as never,
        makeDevices([]) as never,
      );
      service.onModuleInit();
      await service.send(basePayload);
      expect(sendEachForMulticast).not.toHaveBeenCalled();
    });

    it('envoie un message multicast neutralisé avec les tokens du destinataire', async () => {
      const sendEachForMulticast = jest
        .fn()
        .mockResolvedValue({
          responses: [{ success: true }, { success: true }],
        });
      (admin.messaging as unknown as jest.Mock).mockReturnValue({
        sendEachForMulticast,
      });
      const devices = makeDevices(['tok1', 'tok2']);
      const service = new FcmService(
        makeConfig({ FIREBASE_SERVICE_ACCOUNT: '{"project_id":"x"}' }) as never,
        devices as never,
      );
      service.onModuleInit();
      await service.send({
        ...basePayload,
        priorite: PrioriteNotification.IMPORTANTE,
        ressourceId: 'res-1',
        badgeCount: 3,
      });
      expect(devices.getTokensForUser).toHaveBeenCalledWith(
        'user-1',
        'ecole-1',
      );
      expect(sendEachForMulticast).toHaveBeenCalledWith(
        expect.objectContaining({
          tokens: ['tok1', 'tok2'],
          notification: {
            title: 'Suivi scolaire',
            body: 'Une information de suivi scolaire est disponible dans DONISO.',
          },
          data: {
            type: TypeNotification.NOUVEAU_ACQUIS,
            priorite: PrioriteNotification.IMPORTANTE,
            ressourceId: 'res-1',
            badgeCount: '3',
          },
        }),
      );
    });

    it('journalise un échec transitoire sans supprimer le token', async () => {
      const devices = makeDevices(['tok1', 'tok2']);
      const sendEachForMulticast = jest.fn().mockResolvedValue({
        responses: [
          {
            success: false,
            error: { code: 'messaging/internal-error', message: 'temporary' },
          },
          { success: true },
        ],
      });
      (admin.messaging as unknown as jest.Mock).mockReturnValue({
        sendEachForMulticast,
      });
      const service = new FcmService(
        makeConfig({ FIREBASE_SERVICE_ACCOUNT: '{"project_id":"x"}' }) as never,
        devices as never,
      );
      service.onModuleInit();
      await expect(service.send(basePayload)).resolves.toBeUndefined();
      expect(devices.removeToken).not.toHaveBeenCalled();
    });

    it('supprime un token définitivement invalide en le bornant au propriétaire', async () => {
      const devices = makeDevices(['dead-token', 'good-token']);
      const sendEachForMulticast = jest.fn().mockResolvedValue({
        responses: [
          {
            success: false,
            error: {
              code: 'messaging/registration-token-not-registered',
              message: 'token not registered',
            },
          },
          { success: true },
        ],
      });
      (admin.messaging as unknown as jest.Mock).mockReturnValue({
        sendEachForMulticast,
      });
      const service = new FcmService(
        makeConfig({ FIREBASE_SERVICE_ACCOUNT: '{"project_id":"x"}' }) as never,
        devices as never,
      );
      service.onModuleInit();

      await service.send(basePayload);

      expect(devices.removeToken).toHaveBeenCalledTimes(1);
      expect(devices.removeToken).toHaveBeenCalledWith('user-1', 'dead-token');
    });

    it("n'échoue pas si le nettoyage d'un token invalide échoue", async () => {
      const devices = makeDevices(['dead-token']);
      devices.removeToken.mockRejectedValueOnce(new Error('mongo down'));
      const sendEachForMulticast = jest.fn().mockResolvedValue({
        responses: [
          {
            success: false,
            error: {
              code: 'messaging/invalid-registration-token',
              message: 'bad token',
            },
          },
        ],
      });
      (admin.messaging as unknown as jest.Mock).mockReturnValue({
        sendEachForMulticast,
      });
      const service = new FcmService(
        makeConfig({ FIREBASE_SERVICE_ACCOUNT: '{"project_id":"x"}' }) as never,
        devices as never,
      );
      service.onModuleInit();

      await expect(service.send(basePayload)).resolves.toBeUndefined();
    });

    it("n'échoue pas si l'envoi FCM lève une exception", async () => {
      (admin.messaging as unknown as jest.Mock).mockReturnValue({
        sendEachForMulticast: jest
          .fn()
          .mockRejectedValue(new Error('fcm down')),
      });
      const service = new FcmService(
        makeConfig({ FIREBASE_SERVICE_ACCOUNT: '{"project_id":"x"}' }) as never,
        makeDevices(['tok1']) as never,
      );
      service.onModuleInit();
      await expect(service.send(basePayload)).resolves.toBeUndefined();
    });

    it('neutralise les informations sensibles affichées par la notification système', async () => {
      const sendEachForMulticast = jest
        .fn()
        .mockResolvedValue({ responses: [{ success: true }] });
      (admin.messaging as unknown as jest.Mock).mockReturnValue({
        sendEachForMulticast,
      });
      const service = new FcmService(
        makeConfig({ FIREBASE_SERVICE_ACCOUNT: '{"project_id":"x"}' }) as never,
        makeDevices(['tok1']) as never,
      );
      service.onModuleInit();

      await service.send({
        ...basePayload,
        type: TypeNotification.ABSENCE_ENREGISTREE,
        priorite: PrioriteNotification.URGENTE,
        titre: 'Absence de Fatou Kouadio',
        corps: 'Fatou Kouadio est absente depuis 8h.',
      });

      expect(sendEachForMulticast).toHaveBeenCalledWith(
        expect.objectContaining({
          notification: {
            title: 'Alerte DONISO',
            body: 'Une information de vie scolaire est disponible dans DONISO.',
          },
        }),
      );
    });
  });
});
