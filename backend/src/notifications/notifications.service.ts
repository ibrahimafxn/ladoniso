import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types, isValidObjectId } from 'mongoose';
import {
  Notification,
  NotificationDocument,
  PrioriteNotification,
  TypeNotification,
} from './notification.schema';
import {
  NotificationSettingKey,
  NotificationSettings,
  NotificationSettingsDocument,
  NOTIFICATION_SETTING_KEYS,
} from './notification-settings.schema';
import { NotificationsGateway } from './notifications.gateway';
import { FcmService } from '../devices/fcm.service';
import { PushService } from '../push/push.service';

const TTL_90J = 90 * 24 * 3600 * 1000;
const DEFAULT_SETTINGS: NotificationSettingsResponse = {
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
};

export interface CreateNotifDto {
  ecoleId: string;
  destinataireId: string;
  type: TypeNotification;
  priorite?: PrioriteNotification;
  titre: string;
  corps: string;
  ressourceId?: string;
  dedupeKey?: string;
}

export type NotificationSettingsResponse = Record<
  NotificationSettingKey,
  boolean
>;
export type UpdateNotificationSettingsDto =
  Partial<NotificationSettingsResponse>;

type NotificationSettingsLean = Partial<
  Record<NotificationSettingKey, boolean>
>;

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectModel(Notification.name)
    private notifModel: Model<NotificationDocument>,
    @InjectModel(NotificationSettings.name)
    private settingsModel: Model<NotificationSettingsDocument>,
    private fcm: FcmService,
    private gateway: NotificationsGateway,
    @Optional() private webPush?: PushService,
  ) {}

  async create(dto: CreateNotifDto) {
    // Les préférences ne contrôlent que les canaux push (FCM, Web Push).
    // La notification in-app (base + WebSocket) est toujours persistée pour
    // que le badge et la liste restent fiables même si le push est coupé.
    const settingKey = this.settingKeyForType(dto.type);
    let pushEnabled = true;
    if (settingKey) {
      const settings = await this.getSettings(dto.ecoleId, dto.destinataireId);
      if (!settings[settingKey]) pushEnabled = false;
    }

    if (dto.dedupeKey) {
      const existing = await this.notifModel
        .findOne({
          ecoleId: new Types.ObjectId(dto.ecoleId),
          destinataireId: new Types.ObjectId(dto.destinataireId),
          dedupeKey: dto.dedupeKey,
        })
        .lean()
        .exec();
      if (existing) return existing;
    }

    let notif: NotificationDocument;
    try {
      notif = await this.notifModel.create({
        ecoleId: new Types.ObjectId(dto.ecoleId),
        destinataireId: new Types.ObjectId(dto.destinataireId),
        type: dto.type,
        priorite: dto.priorite ?? PrioriteNotification.NORMALE,
        titre: dto.titre,
        corps: dto.corps,
        ressourceId: dto.ressourceId
          ? new Types.ObjectId(dto.ressourceId)
          : null,
        dedupeKey: dto.dedupeKey ?? null,
        lue: false,
        expireAt: new Date(Date.now() + TTL_90J),
      });
    } catch (err: unknown) {
      // Race condition : deux requêtes concurrentes passent le findOne,
      // la seconde échoue sur l'index unique. On retourne le document
      // déjà créé par la première au lieu de remonter une 500.
      if (this.isDuplicateKeyError(err) && dto.dedupeKey) {
        const existing = await this.notifModel
          .findOne({
            ecoleId: new Types.ObjectId(dto.ecoleId),
            destinataireId: new Types.ObjectId(dto.destinataireId),
            dedupeKey: dto.dedupeKey,
          })
          .lean()
          .exec();
        return existing;
      }
      throw err;
    }

    // In-app : WebSocket temps réel (badge + liste).
    this.gateway.notifyNewNotification(
      dto.destinataireId,
      this.serializeNotification(notif),
    );

    // Push externe : uniquement si les préférences de l'utilisateur le
    // permettent. Fire-and-forget : un incident push ne doit jamais
    // bloquer la création, ni — sans .catch() — tuer le process Node.
    if (pushEnabled) {
      const unreadCount = await this.notifModel
        .countDocuments({
          ecoleId: new Types.ObjectId(dto.ecoleId),
          destinataireId: new Types.ObjectId(dto.destinataireId),
          lue: false,
        })
        .exec();
      this.fcm
        .send({
          destinataireId: dto.destinataireId,
          type: dto.type,
          priorite: dto.priorite ?? PrioriteNotification.NORMALE,
          titre: dto.titre,
          corps: dto.corps,
          ressourceId: dto.ressourceId ?? null,
          badgeCount: unreadCount,
        })
        .catch((err: unknown) => {
          this.logger.warn(`Échec envoi FCM: ${this.describeError(err)}`);
        });
      this.webPush
        ?.send({
          ecoleId: dto.ecoleId,
          destinataireId: dto.destinataireId,
          type: dto.type,
          priorite: dto.priorite ?? PrioriteNotification.NORMALE,
          titre: dto.titre,
          corps: dto.corps,
          ressourceId: dto.ressourceId ?? null,
          eventId: dto.dedupeKey ?? null,
          badgeCount: unreadCount,
        })
        .catch((err: unknown) => {
          this.logger.warn(`Échec envoi Web Push: ${this.describeError(err)}`);
        });
    }
    return notif;
  }

  async findByUser(ecoleId: string, userId: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;
    const filter = {
      ecoleId: new Types.ObjectId(ecoleId),
      destinataireId: new Types.ObjectId(userId),
    };
    const [items, total] = await Promise.all([
      this.notifModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.notifModel.countDocuments(filter).exec(),
    ]);
    return { items, total, page, limit };
  }

  async countUnread(ecoleId: string, userId: string) {
    const count = await this.notifModel
      .countDocuments({
        ecoleId: new Types.ObjectId(ecoleId),
        destinataireId: new Types.ObjectId(userId),
        lue: false,
      })
      .exec();
    return { nonLues: count };
  }

  async countUnreadForResource(
    ecoleId: string,
    userId: string,
    resourceId: string,
  ) {
    const count = await this.notifModel
      .countDocuments({
        ecoleId: new Types.ObjectId(ecoleId),
        destinataireId: new Types.ObjectId(userId),
        ressourceId: new Types.ObjectId(resourceId),
        lue: false,
      })
      .exec();
    return { nonLues: count };
  }

  async countUnreadForResources(
    ecoleId: string,
    userId: string,
    resourceIds: string[],
  ) {
    const validIds = this.toValidObjectIds(resourceIds);
    if (validIds.length === 0) return { nonLues: 0 };
    const count = await this.notifModel
      .countDocuments({
        ecoleId: new Types.ObjectId(ecoleId),
        destinataireId: new Types.ObjectId(userId),
        ressourceId: { $in: validIds },
        lue: false,
      })
      .exec();
    return { nonLues: count };
  }

  async markAsRead(id: string, ecoleId: string, userId: string) {
    const notif = await this.notifModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(id),
          ecoleId: new Types.ObjectId(ecoleId),
          destinataireId: new Types.ObjectId(userId),
        },
        { lue: true },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
    if (!notif) return { message: 'Notification introuvable ou accès refusé' };
    return notif;
  }

  async markResourceAsRead(
    ecoleId: string,
    userId: string,
    resourceId: string,
  ) {
    return this.markResourcesAsRead(ecoleId, userId, [resourceId]);
  }

  async markResourcesAsRead(
    ecoleId: string,
    userId: string,
    resourceIds: string[],
  ) {
    const validIds = this.toValidObjectIds(resourceIds);
    if (validIds.length === 0) return { updated: 0 };
    const result = await this.notifModel.updateMany(
      {
        ecoleId: new Types.ObjectId(ecoleId),
        destinataireId: new Types.ObjectId(userId),
        ressourceId: { $in: validIds },
        lue: false,
      },
      { lue: true },
    );
    return { updated: result.modifiedCount };
  }

  private toValidObjectIds(ids: string[]): Types.ObjectId[] {
    return [...new Set(ids)]
      .filter(isValidObjectId)
      .map((id) => new Types.ObjectId(id));
  }

  async markAllAsRead(ecoleId: string, userId: string) {
    const result = await this.notifModel.updateMany(
      {
        ecoleId: new Types.ObjectId(ecoleId),
        destinataireId: new Types.ObjectId(userId),
        lue: false,
      },
      { lue: true },
    );
    return { updated: result.modifiedCount };
  }

  async getSettings(
    ecoleId: string,
    userId: string,
  ): Promise<NotificationSettingsResponse> {
    const settings = await this.settingsModel
      .findOne({
        ecoleId: new Types.ObjectId(ecoleId),
        userId: new Types.ObjectId(userId),
      })
      .lean()
      .exec();
    return this.normalizeSettings(settings ?? {});
  }

  async updateSettings(
    ecoleId: string,
    userId: string,
    patch: UpdateNotificationSettingsDto,
  ): Promise<NotificationSettingsResponse> {
    const $set: UpdateNotificationSettingsDto = {};
    for (const key of NOTIFICATION_SETTING_KEYS) {
      if (typeof patch[key] === 'boolean') $set[key] = patch[key];
    }

    const updated = await this.settingsModel
      .findOneAndUpdate(
        {
          ecoleId: new Types.ObjectId(ecoleId),
          userId: new Types.ObjectId(userId),
        },
        {
          $setOnInsert: {
            ecoleId: new Types.ObjectId(ecoleId),
            userId: new Types.ObjectId(userId),
          },
          $set,
        },
        { upsert: true, returnDocument: 'after' },
      )
      .lean()
      .exec();
    const settings = this.normalizeSettings(updated ?? {});
    this.gateway.notifySettingsUpdated(userId, settings);
    return settings;
  }

  private settingKeyForType(
    type: TypeNotification,
  ): NotificationSettingKey | null {
    switch (type) {
      case TypeNotification.PRESENCE_ENREGISTREE:
        return 'presence';
      case TypeNotification.ABSENCE_ENREGISTREE:
      case TypeNotification.RETARD_ENREGISTRE:
      case TypeNotification.SORTIE_ENREGISTREE:
      case TypeNotification.JUSTIFICATION_DEMANDEE:
        return 'absence';
      case TypeNotification.PHOTO_AJOUTEE:
      case TypeNotification.PHOTO_GALERIE_AJOUTEE:
        return 'photo';
      case TypeNotification.NOUVEAU_MESSAGE:
        return 'message';
      case TypeNotification.EVENEMENT_AJOUTE:
        return 'evenement';
      case TypeNotification.DEVOIR_AJOUTE:
      case TypeNotification.NOUVEAU_ACQUIS:
        return 'devoir';
      case TypeNotification.BULLETIN_PUBLIE:
        return 'bulletin';
      case TypeNotification.PAIEMENT_ECHEANCE:
      case TypeNotification.PAIEMENT_CONFIRME:
        return 'paiement';
      case TypeNotification.INCIDENT_SECURITE:
      case TypeNotification.ACCES_SENSIBLE:
      case TypeNotification.ALERTE_ACCES:
        return 'securite';
      case TypeNotification.APPEL_NON_FAIT:
      case TypeNotification.VALIDATION_REQUISE:
      case TypeNotification.DOSSIER_DEPOSE:
      case TypeNotification.DOSSIER_MODIFIE_FAMILLE:
      case TypeNotification.DOSSIER_INSCRIT:
      case TypeNotification.CONSENTEMENT_EXPIRE:
      case TypeNotification.EXPORT_DISPONIBLE:
        return 'administratif';
      case TypeNotification.ALERTE_DECROCHAGE:
      case TypeNotification.INCIDENT_TECHNIQUE:
      case TypeNotification.SIGE_SYNC_ECHEC:
      case TypeNotification.ECOLE_SILENCIEUSE:
      case TypeNotification.RAPPORT_DISPONIBLE:
        return 'institutionnel';
      default:
        return null;
    }
  }

  private normalizeSettings(
    settings: NotificationSettingsLean,
  ): NotificationSettingsResponse {
    const normalized = { ...DEFAULT_SETTINGS };
    for (const key of NOTIFICATION_SETTING_KEYS) {
      if (typeof settings[key] === 'boolean') normalized[key] = settings[key];
    }
    return normalized;
  }

  private serializeNotification(
    notif: NotificationDocument,
  ): Record<string, unknown> {
    const raw =
      typeof notif.toObject === 'function'
        ? (notif.toObject() as unknown as Record<string, unknown>)
        : (notif as unknown as Record<string, unknown>);
    return {
      ...raw,
      _id: this.toStringIfPossible(raw['_id']),
      ecoleId: this.toStringIfPossible(raw['ecoleId']),
      destinataireId: this.toStringIfPossible(raw['destinataireId']),
      ressourceId: raw['ressourceId']
        ? this.toStringIfPossible(raw['ressourceId'])
        : null,
    };
  }

  private isDuplicateKeyError(err: unknown): boolean {
    return (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code: unknown }).code === 11000
    );
  }

  private describeError(err: unknown): string {
    return err instanceof Error ? err.message : String(err);
  }

  private toStringIfPossible(value: unknown): unknown {
    if (!value) return value;
    const candidate = value as { toString?: () => string };
    return typeof candidate.toString === 'function'
      ? candidate.toString()
      : value;
  }
}
