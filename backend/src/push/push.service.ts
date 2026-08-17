import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as webpush from 'web-push';
import {
  PrioriteNotification,
  TypeNotification,
} from '../notifications/notification.schema';
import {
  RegisterWebPushSubscriptionDto,
  UnregisterWebPushSubscriptionDto,
} from './dto/web-push-subscription.dto';
import {
  WebPushSubscription,
  WebPushSubscriptionDocument,
} from './push-subscription.schema';
import {
  PushDeliveryLog,
  PushDeliveryLogDocument,
} from './push-delivery-log.schema';

export interface WebPushNotificationPayload {
  ecoleId: string;
  destinataireId: string;
  type: TypeNotification;
  priorite: PrioriteNotification;
  titre: string;
  corps: string;
  ressourceId?: string | null;
  eventId?: string | null;
  badgeCount?: number;
}

type PushError = Error & { statusCode?: number; body?: string };

@Injectable()
export class PushService implements OnModuleInit {
  private readonly logger = new Logger(PushService.name);
  private configured = false;
  private publicKey = '';

  constructor(
    private readonly config: ConfigService,
    @InjectModel(WebPushSubscription.name)
    private readonly subscriptionModel: Model<WebPushSubscriptionDocument>,
    @InjectModel(PushDeliveryLog.name)
    private readonly deliveryLogModel: Model<PushDeliveryLogDocument>,
  ) {}

  onModuleInit(): void {
    if (this.config.get<string>('WEB_PUSH_ENABLED') === 'false') {
      this.logger.log(
        'Web Push PWA désactivé par configuration (WEB_PUSH_ENABLED=false)',
      );
      return;
    }

    this.publicKey =
      this.config.get<string>('WEB_PUSH_VAPID_PUBLIC_KEY') ??
      this.config.get<string>('VAPID_PUBLIC_KEY') ??
      '';
    const privateKey =
      this.config.get<string>('WEB_PUSH_VAPID_PRIVATE_KEY') ??
      this.config.get<string>('VAPID_PRIVATE_KEY') ??
      '';
    const subject =
      this.config.get<string>('WEB_PUSH_VAPID_SUBJECT') ??
      this.config.get<string>('VAPID_SUBJECT') ??
      'mailto:admin@doniso.ci';

    if (!this.publicKey || !privateKey) {
      this.logger.warn('Clés VAPID absentes — Web Push PWA désactivé.');
      return;
    }

    webpush.setVapidDetails(subject, this.publicKey, privateKey);
    this.configured = true;
  }

  capabilities() {
    return {
      configured: this.configured,
      publicKey: this.publicKey || null,
    };
  }

  async register(
    userId: string,
    ecoleId: string | null | undefined,
    dto: RegisterWebPushSubscriptionDto,
  ) {
    const normalizedEcoleId = this.asObjectIdOrNull(ecoleId);
    const userObjectId = new Types.ObjectId(userId);
    const updated = await this.subscriptionModel
      .findOneAndUpdate(
        { endpoint: dto.endpoint },
        {
          $set: {
            userId: userObjectId,
            ecoleId: normalizedEcoleId,
            endpoint: dto.endpoint,
            p256dh: dto.keys.p256dh,
            auth: dto.keys.auth,
            platform: dto.platform ?? 'pwa',
            deviceLabel: dto.deviceLabel ?? null,
            userAgent: dto.userAgent ?? null,
            permission: dto.permission ?? 'granted',
            active: true,
            lastSeenAt: new Date(),
            disabledAt: null,
            disabledReason: null,
          },
        },
        { upsert: true, returnDocument: 'after' },
      )
      .lean()
      .exec();

    return {
      ok: true,
      id: updated?._id?.toString(),
      active: true,
      configured: this.configured,
    };
  }

  async unregister(userId: string, dto: UnregisterWebPushSubscriptionDto) {
    const result = await this.subscriptionModel
      .updateOne(
        {
          userId: new Types.ObjectId(userId),
          endpoint: dto.endpoint,
        },
        {
          active: false,
          disabledAt: new Date(),
          disabledReason: 'user_unsubscribed',
        },
      )
      .exec();
    return { ok: true, updated: result.modifiedCount };
  }

  async listForUser(userId: string) {
    const items = await this.subscriptionModel
      .find({ userId: new Types.ObjectId(userId), active: true })
      .sort({ lastSeenAt: -1 })
      .lean()
      .exec();
    return {
      configured: this.configured,
      publicKey: this.publicKey || null,
      total: items.length,
      items: items.map((item) => ({
        id: item._id.toString(),
        platform: item.platform,
        deviceLabel: item.deviceLabel,
        lastSeenAt: item.lastSeenAt,
      })),
    };
  }

  async send(payload: WebPushNotificationPayload): Promise<void> {
    if (!this.configured) return;

    const subscriptions = await this.subscriptionModel
      .find({
        userId: new Types.ObjectId(payload.destinataireId),
        active: true,
      })
      .exec();
    if (!subscriptions.length) return;

    await Promise.all(
      subscriptions.map((subscription) =>
        this.sendToSubscription(subscription, payload),
      ),
    );
  }

  private async sendToSubscription(
    subscription: WebPushSubscriptionDocument,
    payload: WebPushNotificationPayload,
  ): Promise<void> {
    const eventId =
      payload.eventId ??
      `${payload.type}:${payload.destinataireId}:${payload.ressourceId ?? Date.now()}`;
    const body = JSON.stringify({
      notification: {
        title: this.neutralTitle(payload),
        body: this.neutralBody(payload),
        icon: '/assets/icons/doniso-symbol.svg',
        badge: '/assets/icons/doniso-symbol.svg',
        tag: eventId,
        renotify: payload.priorite === PrioriteNotification.URGENTE,
        requireInteraction: payload.priorite === PrioriteNotification.URGENTE,
        data: {
          eventId,
          type: payload.type,
          priorite: payload.priorite,
          ressourceId: payload.ressourceId ?? null,
          deepLink: this.deepLinkFor(payload),
          badgeCount: payload.badgeCount ?? null,
        },
      },
    });

    try {
      await webpush.sendNotification(
        {
          endpoint: subscription.endpoint,
          keys: {
            p256dh: subscription.p256dh,
            auth: subscription.auth,
          },
        },
        body,
        { TTL: this.ttlFor(payload.priorite) },
      );
      await this.logDelivery(subscription, payload, eventId, 'sent');
    } catch (error) {
      const err = error as PushError;
      await this.logDelivery(
        subscription,
        payload,
        eventId,
        'failed',
        String(err.statusCode ?? 'unknown'),
        err.message,
      );
      if (err.statusCode === 404 || err.statusCode === 410) {
        await this.disableSubscription(subscription._id, 'endpoint_invalid');
      } else {
        this.logger.warn(`Échec Web Push: ${err.message}`);
      }
    }
  }

  private async disableSubscription(id: Types.ObjectId, reason: string) {
    await this.subscriptionModel.updateOne(
      { _id: id },
      {
        active: false,
        disabledAt: new Date(),
        disabledReason: reason,
      },
    );
  }

  private async logDelivery(
    subscription: WebPushSubscriptionDocument,
    payload: WebPushNotificationPayload,
    eventId: string,
    status: 'sent' | 'failed',
    errorCode: string | null = null,
    errorMessage: string | null = null,
  ) {
    await this.deliveryLogModel.create({
      userId: new Types.ObjectId(payload.destinataireId),
      ecoleId: this.asObjectIdOrNull(payload.ecoleId),
      subscriptionId: subscription._id,
      provider: 'web-push',
      category: payload.type,
      priority: payload.priorite,
      eventId,
      status,
      errorCode,
      errorMessage: errorMessage?.slice(0, 500) ?? null,
    });
  }

  private neutralTitle(payload: WebPushNotificationPayload): string {
    if (payload.priorite === PrioriteNotification.URGENTE) {
      return 'Alerte Doniso';
    }
    return payload.titre.slice(0, 80);
  }

  private neutralBody(payload: WebPushNotificationPayload): string {
    if (payload.type === TypeNotification.ABSENCE_ENREGISTREE) {
      return 'Une information de présence est disponible dans Doniso.';
    }
    if (payload.type === TypeNotification.INCIDENT_SECURITE) {
      return 'Une information urgente est disponible dans Doniso.';
    }
    if (payload.type === TypeNotification.NOUVEAU_MESSAGE) {
      return 'Vous avez reçu un nouveau message école.';
    }
    if (payload.type === TypeNotification.PHOTO_GALERIE_AJOUTEE) {
      return 'De nouvelles photos sont disponibles dans la galerie.';
    }
    return payload.corps.slice(0, 120);
  }

  private deepLinkFor(payload: WebPushNotificationPayload): string {
    switch (payload.type) {
      case TypeNotification.NOUVEAU_MESSAGE:
        return '/messages';
      case TypeNotification.PRESENCE_ENREGISTREE:
      case TypeNotification.ABSENCE_ENREGISTREE:
      case TypeNotification.RETARD_ENREGISTRE:
      case TypeNotification.SORTIE_ENREGISTREE:
      case TypeNotification.JUSTIFICATION_DEMANDEE:
        return '/parent/dashboard';
      case TypeNotification.PHOTO_AJOUTEE:
        return '/journal-de-vie';
      case TypeNotification.PHOTO_GALERIE_AJOUTEE:
        return '/galerie';
      case TypeNotification.EVENEMENT_AJOUTE:
        return '/agenda';
      case TypeNotification.DEVOIR_AJOUTE:
      case TypeNotification.NOUVEAU_ACQUIS:
        return '/parent/aide-maison';
      case TypeNotification.BULLETIN_PUBLIE:
        return '/bulletins';
      case TypeNotification.PAIEMENT_ECHEANCE:
      case TypeNotification.PAIEMENT_CONFIRME:
        return '/mes-paiements';
      case TypeNotification.APPEL_NON_FAIT:
        return '/presences';
      case TypeNotification.VALIDATION_REQUISE:
        // Type générique dont le lien vise la santé/PAI. Les dossiers
        // d'inscription ont désormais leurs propres types : ils n'atterrissent
        // plus ici avec un identifiant qui n'est pas celui d'un élève.
        // Reste `presences` (justificatifs d'absence), qui pointe encore ici
        // avec un id de demande — à traiter de la même façon.
        return payload.ressourceId
          ? `/sante?eleve=${payload.ressourceId}`
          : '/sante';
      case TypeNotification.DOSSIER_DEPOSE:
        return '/inscriptions';
      case TypeNotification.DOSSIER_INSCRIT:
        return '/parent/dashboard';
      case TypeNotification.ALERTE_DECROCHAGE:
        return '/alerte-decrochage';
      case TypeNotification.SIGE_SYNC_ECHEC:
        return '/connecteur-sige';
      case TypeNotification.RAPPORT_DISPONIBLE:
        return '/pilotage-national';
      default:
        return '/notifications';
    }
  }

  private ttlFor(priorite: PrioriteNotification): number {
    if (priorite === PrioriteNotification.URGENTE) return 3600;
    if (priorite === PrioriteNotification.IMPORTANTE) return 6 * 3600;
    return 24 * 3600;
  }

  private asObjectIdOrNull(
    value: string | null | undefined,
  ): Types.ObjectId | null {
    return value && Types.ObjectId.isValid(value)
      ? new Types.ObjectId(value)
      : null;
  }
}
