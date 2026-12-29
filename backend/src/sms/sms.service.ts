import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InjectQueue } from '@nestjs/bull';
import type { Queue } from 'bull';
import { Model, Types } from 'mongoose';
import { ConfigService } from '@nestjs/config';
import { SmsLog, SmsLogDocument, SmsTrigger } from './sms-log.schema';
import { SmsSettings, SmsSettingsDocument } from './sms-settings.schema';
import { User, UserDocument } from '../auth/user.schema';

export const SMS_QUEUE = 'sms';

export interface SendSmsJobData {
  ecoleId: string;
  destinataireId: string;
  telephone: string;
  message: string;
  trigger: SmsTrigger;
}

@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  private readonly atSms: any = null;
  private readonly smsEnabled: boolean;
  private readonly queueEnabled: boolean;

  constructor(
    private config: ConfigService,
    @InjectModel(SmsLog.name) private logModel: Model<SmsLogDocument>,
    @InjectModel(SmsSettings.name)
    private settingsModel: Model<SmsSettingsDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectQueue(SMS_QUEUE) private smsQueue: Queue<SendSmsJobData>,
  ) {
    const apiKey = this.config.get<string>('AT_API_KEY')?.trim();
    const username = this.config.get<string>('AT_USERNAME')?.trim();
    this.smsEnabled = this.configFlag('SMS_ENABLED');
    this.queueEnabled = this.smsEnabled && this.configFlag('REDIS_ENABLED');

    if (!this.smsEnabled) {
      this.logger.warn('SMS désactivé par configuration (SMS_ENABLED=false)');
    } else if (!this.queueEnabled) {
      this.logger.warn(
        'SMS activé mais Redis désactivé (REDIS_ENABLED=true absent) — aucune mise en file SMS.',
      );
    } else if (apiKey && username) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const AfricasTalking = require('africastalking');
      const at = AfricasTalking({ apiKey, username });
      this.atSms = at.SMS;
    } else {
      this.logger.warn("Africa's Talking credentials absentes — SMS désactivé");
    }
  }

  async triggerAbsence(
    ecoleId: string,
    parentId: string,
    elevePrenom: string,
    eleveNom: string,
    date: string,
  ): Promise<boolean> {
    const msg = `DONISO: Absence enregistrée pour ${elevePrenom} ${eleveNom} le ${date}. Contactez l'école pour plus d'infos.`;
    return this.enqueueIfEnabled(ecoleId, parentId, 'ABSENCE', msg);
  }

  async triggerMessage(
    ecoleId: string,
    destinataireId: string,
    expediteurNom: string,
  ): Promise<boolean> {
    const msg = `DONISO: Nouveau message de ${expediteurNom}. Connectez-vous pour le lire.`;
    return this.enqueueIfEnabled(ecoleId, destinataireId, 'MESSAGE', msg);
  }

  /**
   * Renvoie `true` seulement si un job a réellement été empilé dans la file
   * d'envoi. `enqueueIfEnabled` peut se terminer sans rien empiler (type de
   * rappel désactivé pour l'école, parent sans téléphone, parent
   * désabonné) — un appelant qui compte des « rappels envoyés » sur la seule
   * résolution de la promesse compterait aussi ces cas silencieux.
   */
  async triggerPaiementRetard(
    ecoleId: string,
    parentId: string,
    eleveNom: string,
    montant: number,
  ): Promise<boolean> {
    const msg = `DONISO: Rappel frais scolaires — ${eleveNom}. Solde restant : ${montant.toLocaleString('fr-FR')} FCFA. Merci de régulariser auprès de l'école.`;
    return this.enqueueIfEnabled(ecoleId, parentId, 'PAIEMENT_RETARD', msg);
  }

  async triggerPaiementConfirme(
    ecoleId: string,
    parentId: string,
    eleveNom: string,
    montant: number,
    numeroRecu: string,
    resteDu: number,
  ): Promise<boolean> {
    const msg = `DONISO: Paiement reçu pour ${eleveNom}: ${montant.toLocaleString('fr-FR')} FCFA. Reçu ${numeroRecu}. Reste dû: ${resteDu.toLocaleString('fr-FR')} FCFA.`;
    return this.enqueueIfEnabled(ecoleId, parentId, 'PAIEMENT_CONFIRME', msg);
  }

  async triggerBulletin(
    ecoleId: string,
    parentId: string,
    elevePrenom: string,
    periode: string,
  ): Promise<boolean> {
    const msg = `DONISO: Le bulletin de ${elevePrenom} (${periode}) est disponible. Connectez-vous pour le consulter.`;
    return this.enqueueIfEnabled(ecoleId, parentId, 'BULLETIN', msg);
  }

  async triggerCompteCreé(
    ecoleId: string,
    userId: string,
    email: string,
    motDePasse: string,
  ) {
    if (!this.queueEnabled) return;
    const settings = await this.getSettings(ecoleId);
    if (!settings?.compteCreéEnabled) return;
    const user = await this.destinataireEcole(ecoleId, userId);
    if (!user?.telephone || user.smsOptIn === false) return;
    const msg = `DONISO: Bienvenue ! Email: ${email} — Mot de passe temporaire: ${motDePasse}. Changez-le dès la première connexion.`;
    await this.enqueueJob({
      ecoleId,
      destinataireId: userId,
      telephone: user.telephone,
      message: msg,
      trigger: 'COMPTE_CREE',
    });
  }

  /** Envoi effectif via Africa's Talking (appelé par le processor Bull) */
  async sendNow(data: SendSmsJobData): Promise<void> {
    const ttl90j = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
    const settings = await this.getSettings(data.ecoleId);

    const log = await this.logModel.create({
      ecoleId: new Types.ObjectId(data.ecoleId),
      destinataireId: new Types.ObjectId(data.destinataireId),
      telephone: data.telephone,
      message: data.message,
      trigger: data.trigger,
      status: 'queued',
      expireAt: ttl90j,
    });

    if (!this.smsEnabled) {
      await this.logModel.findByIdAndUpdate(log._id, {
        status: 'failed',
        errorMessage: 'SMS désactivé par configuration',
      });
      return;
    }

    if (!this.atSms) {
      await this.logModel.findByIdAndUpdate(log._id, {
        status: 'failed',
        errorMessage: 'Provider non configuré',
      });
      return;
    }

    try {
      const senderId = settings?.senderId ?? 'DONISO';
      const telephone = this.normalizePhone(data.telephone);
      const res = await this.atSms.send({
        to: [telephone],
        message: data.message,
        from: senderId,
      });
      const recipient = res?.SMSMessageData?.Recipients?.[0];
      const ok = recipient?.status === 'Success';
      await this.logModel.findByIdAndUpdate(log._id, {
        status: ok ? 'sent' : 'failed',
        providerMessageId: recipient?.messageId ?? null,
        errorMessage: ok ? null : (recipient?.status ?? 'Unknown error'),
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const statusCode = this.extractHttpStatus(err);
      if (statusCode === 401 || statusCode === 403) {
        const errorMessage = `Authentification SMS refusée par Africa's Talking (${statusCode}). Vérifiez AT_USERNAME et AT_API_KEY.`;
        this.logger.error(
          `SMS auth failed → ${this.maskPhone(data.telephone)}: ${errorMessage}`,
        );
        await this.logModel.findByIdAndUpdate(log._id, {
          status: 'failed',
          errorMessage,
        });
        return;
      }

      this.logger.error(`SMS failed → ${data.telephone}: ${msg}`);
      await this.logModel.findByIdAndUpdate(log._id, {
        status: 'failed',
        errorMessage: msg,
      });
      throw err;
    }
  }

  async getLogs(ecoleId: string, limit = 100) {
    const safeLimit = Math.min(100, Math.max(1, Math.floor(limit) || 100));
    return this.logModel
      .find({ ecoleId: new Types.ObjectId(ecoleId) })
      .sort({ sentAt: -1 })
      .limit(safeLimit)
      .lean();
  }

  async getSettings(ecoleId: string) {
    return this.settingsModel
      .findOne({ ecoleId: new Types.ObjectId(ecoleId) })
      .lean();
  }

  async upsertSettings(ecoleId: string, patch: Partial<SmsSettings>) {
    const allowed: Partial<SmsSettings> = {};
    for (const key of [
      'absenceEnabled',
      'messageEnabled',
      'bulletinEnabled',
      'paiementConfirmeEnabled',
      'paiementRetardEnabled',
      'compteCreéEnabled',
      'agendaJ1Enabled',
    ] as const) {
      if (typeof patch[key] === 'boolean') allowed[key] = patch[key];
    }
    if (typeof patch.senderId === 'string') {
      const senderId = patch.senderId.trim().slice(0, 11);
      if (senderId) allowed.senderId = senderId;
    }

    return this.settingsModel.findOneAndUpdate(
      { ecoleId: new Types.ObjectId(ecoleId) },
      { $set: allowed },
      { upsert: true, returnDocument: 'after' },
    );
  }

  /** `true` si un job a réellement été empilé, `false` si le rappel a été
   *  silencieusement ignoré (type désactivé, destinataire sans téléphone,
   *  désabonnement). Cette distinction est ce qui permet aux appelants
   *  (ex. rappels de frais impayés) de compter des envois réels plutôt que
   *  des tentatives.
   */
  private async enqueueIfEnabled(
    ecoleId: string,
    destinataireId: string,
    trigger: SmsTrigger,
    message: string,
  ): Promise<boolean> {
    if (!this.queueEnabled) return false;

    const settings = await this.getSettings(ecoleId);
    const flagMap: Record<SmsTrigger, keyof SmsSettings> = {
      ABSENCE: 'absenceEnabled',
      MESSAGE: 'messageEnabled',
      BULLETIN: 'bulletinEnabled',
      PAIEMENT_CONFIRME: 'paiementConfirmeEnabled',
      PAIEMENT_RETARD: 'paiementRetardEnabled',
      COMPTE_CREE: 'compteCreéEnabled',
      AGENDA_J1: 'agendaJ1Enabled',
    };
    if (settings && !settings[flagMap[trigger]]) return false;
    const user = await this.destinataireEcole(ecoleId, destinataireId);
    if (!user?.telephone || user.smsOptIn === false) return false;
    await this.enqueueJob({
      ecoleId,
      destinataireId,
      telephone: user.telephone,
      message,
      trigger,
    });
    return true;
  }

  private destinataireEcole(ecoleId: string, userId: string) {
    // User.ecoleId est une chaîne, contrairement au champ ObjectId des élèves.
    return this.userModel.findOne({ _id: userId, ecoleId }).select('telephone smsOptIn').lean();
  }

  private async enqueueJob(data: SendSmsJobData) {
    await this.smsQueue.add(data, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 60_000 },
      removeOnComplete: true,
    });
  }

  private configFlag(name: string): boolean {
    return this.config.get<string>(name)?.trim().toLowerCase() === 'true';
  }

  private normalizePhone(phone: string): string {
    return phone.replace(/[\s.-]/g, '');
  }

  private maskPhone(phone: string): string {
    const normalized = this.normalizePhone(phone);
    if (normalized.length <= 6) return normalized;
    return `${normalized.slice(0, 4)}****${normalized.slice(-3)}`;
  }

  private extractHttpStatus(err: unknown): number | null {
    if (!err || typeof err !== 'object') return null;
    const maybeResponse = (err as { response?: { status?: unknown } }).response;
    return typeof maybeResponse?.status === 'number'
      ? maybeResponse.status
      : null;
  }
}
