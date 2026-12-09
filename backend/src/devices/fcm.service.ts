import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as admin from 'firebase-admin';
import { DevicesService } from './devices.service';
import {
  PrioriteNotification,
  TypeNotification,
} from '../notifications/notification.schema';
import {
  neutralPushTitle,
  neutralPushBody,
} from '../notifications/push-content.util';

export interface PushPayload {
  ecoleId: string;
  destinataireId: string;
  type: TypeNotification;
  priorite?: PrioriteNotification;
  titre: string;
  corps: string;
  ressourceId?: string | null;
  badgeCount?: number;
}

@Injectable()
export class FcmService implements OnModuleInit {
  private readonly logger = new Logger(FcmService.name);
  private initialized = false;

  constructor(
    private config: ConfigService,
    private devices: DevicesService,
  ) {}

  onModuleInit(): void {
    if (this.config.get<string>('FCM_ENABLED') === 'false') {
      this.logger.log(
        'Push Firebase désactivé par configuration (FCM_ENABLED=false)',
      );
      return;
    }

    const serviceAccountJson = this.config.get<string>(
      'FIREBASE_SERVICE_ACCOUNT',
    );
    if (!serviceAccountJson) {
      this.logger.warn(
        'FIREBASE_SERVICE_ACCOUNT non défini — push notifications désactivées',
      );
      return;
    }
    if (admin.apps.length) {
      this.initialized = true;
      return;
    }
    try {
      const serviceAccount = JSON.parse(
        serviceAccountJson,
      ) as admin.ServiceAccount;
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
      });
      this.initialized = true;
      this.logger.log('Firebase Admin initialisé');
    } catch (err) {
      this.logger.error("Impossible d'initialiser Firebase Admin", err);
    }
  }

  async send(payload: PushPayload): Promise<void> {
    if (!this.initialized) return;

    const tokens = await this.devices.getTokensForUser(
      payload.destinataireId,
      payload.ecoleId,
    );
    if (!tokens.length) return;

    const data: Record<string, string> = { type: payload.type };
    if (payload.priorite) data['priorite'] = payload.priorite;
    if (payload.ressourceId) data['ressourceId'] = payload.ressourceId;
    if (payload.badgeCount !== undefined) {
      data['badgeCount'] = String(payload.badgeCount);
    }

    const priorite = payload.priorite ?? PrioriteNotification.NORMALE;
    const message: admin.messaging.MulticastMessage = {
      tokens,
      notification: {
        title: neutralPushTitle(priorite, payload.type),
        body: neutralPushBody(payload.type),
      },
      data,
      android: {
        priority: 'high',
        notification:
          payload.badgeCount !== undefined
            ? { notificationCount: payload.badgeCount }
            : undefined,
      },
      apns: {
        payload: {
          aps: {
            sound: 'default',
            badge: payload.badgeCount,
          },
        },
      },
    };

    try {
      const result = await admin.messaging().sendEachForMulticast(message);
      await Promise.all(
        result.responses.map(async (res, i) => {
          if (res.success) return;

          const token = tokens[i];
          const code = res.error?.code;
          this.logger.warn(
            `Token[${i}] échec${code ? ` (${code})` : ''}: ${res.error?.message}`,
          );

          if (!token || !this.isPermanentTokenError(code)) return;

          try {
            // Borné au propriétaire : si le token a été transféré à un autre
            // compte entre la lecture et la réponse Firebase, on ne le supprime
            // pas du nouveau propriétaire.
            await this.devices.removeToken(payload.destinataireId, token);
          } catch (cleanupError) {
            this.logger.warn(
              `Nettoyage token FCM impossible: ${this.describeError(cleanupError)}`,
            );
          }
        }),
      );
    } catch (err) {
      this.logger.error('Erreur envoi FCM', err);
    }
  }

  private isPermanentTokenError(code: string | undefined): boolean {
    return (
      code === 'messaging/registration-token-not-registered' ||
      code === 'messaging/invalid-registration-token'
    );
  }

  private describeError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
