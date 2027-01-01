import { School, SchoolDocument } from '../schools/school.schema';
import { countryProfileFor } from '../schools/country-profile';
import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InjectQueue } from '@nestjs/bull';
import type { Queue } from 'bull';
import { Model, Types } from 'mongoose';
import { ConfigService } from '@nestjs/config';
import { SmsLog, SmsLogDocument, SmsTrigger } from './sms-log.schema';
import { SmsSettings, SmsSettingsDocument } from './sms-settings.schema';
import { User, UserDocument } from '../auth/user.schema';

const WELCOME =
  'DONISO : votre compte a été créé. Contactez votre école pour votre première connexion.';
const flags: Record<SmsTrigger, keyof SmsSettings> = {
  ABSENCE: 'absenceEnabled',
  MESSAGE: 'messageEnabled',
  BULLETIN: 'bulletinEnabled',
  PAIEMENT_CONFIRME: 'paiementConfirmeEnabled',
  PAIEMENT_RETARD: 'paiementRetardEnabled',
  COMPTE_CREE: 'compteCreéEnabled',
  AGENDA_J1: 'agendaJ1Enabled',
};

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
    @InjectModel(School.name) private schoolModel: Model<SchoolDocument>,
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

  async triggerCompteCreé(ecoleId: string, userId: string) {
    return this.enqueueIfEnabled(ecoleId, userId, 'COMPTE_CREE', WELCOME);
  }

  /** Envoi effectif via Africa's Talking (appelé par le processor Bull) */
  async sendNow(data: SendSmsJobData): Promise<void> {
    const ttl90j = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
    const settings = await this.getSettings(data.ecoleId);

    // Neutraliser aussi les anciens jobs qui contenaient un mot de passe.
    const message = data.trigger === 'COMPTE_CREE' ? WELCOME : data.message;
    const log = await this.logModel.create({
      ecoleId: new Types.ObjectId(data.ecoleId),
      destinataireId: new Types.ObjectId(data.destinataireId),
      telephone: data.telephone,
      message,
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

    const telephone = await this.authorizedPhone(
      data.ecoleId,
      data.destinataireId,
      data.trigger,
      settings,
    );
    if (!telephone || telephone !== this.normalizePhone(data.telephone)) {
      await this.logModel.findByIdAndUpdate(log._id, {
        status: 'failed',
        errorMessage: 'Autorisation ou numéro SMS non valide',
      });
      return;
    }
    try {
      const senderId = settings?.senderId ?? 'DONISO';
      const res = await this.atSms.send({
        to: [telephone],
        message,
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
      const msg = 'Erreur de communication avec le prestataire SMS';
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

      this.logger.error(msg);
      await this.logModel.findByIdAndUpdate(log._id, {
        status: 'failed',
        errorMessage: msg,
      });
      throw new Error(msg);
    }
  }

  async getLogs(ecoleId: string, limit = 100) {
    const safeLimit = Math.min(100, Math.max(1, Math.floor(limit) || 100));
    const logs = await this.logModel
      .find({ ecoleId: new Types.ObjectId(ecoleId) })
      .sort({ sentAt: -1 })
      .limit(safeLimit)
      .lean();
    return logs.map((log) =>
      log.trigger === 'COMPTE_CREE' ? { ...log, message: WELCOME } : log,
    );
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
    const telephone = await this.authorizedPhone(
      ecoleId,
      destinataireId,
      trigger,
      settings,
    );
    if (!telephone) return false;
    await this.enqueueJob({
      ecoleId,
      destinataireId,
      telephone,
      message,
      trigger,
    });
    return true;
  }

  private async authorizedPhone(
    ecoleId: string,
    userId: string,
    trigger: SmsTrigger,
    settings: Partial<SmsSettings> | null,
  ) {
    if (!this.queueEnabled || settings?.[flags[trigger]] !== true) return null;
    const user = await this.destinataireEcole(ecoleId, userId);
    if (
      !user?.telephone ||
      user.smsOptIn !== true ||
      !user.smsOptInAt ||
      user.contactOptInPhone !== user.telephone
    )
      return null;
    const school = await this.schoolModel
      .findOne({ _id: ecoleId, statut: { $in: ['active', 'trial'] } })
      .select('pays')
      .lean();
    if (!school?.pays) return null;
    const profile = countryProfileFor(school.pays);
    if (!profile) return null;
    const number = this.normalizePhone(user.telephone);
    const local = number.startsWith(profile.indicatif)
      ? number.slice(profile.indicatif.length)
      : number;
    if (!/^\d+$/.test(local) || local.length !== profile.longueurNumeroNational)
      return null;
    return profile.indicatif + local;
  }

  private destinataireEcole(ecoleId: string, userId: string) {
    // User.ecoleId est une chaîne, contrairement au champ ObjectId des élèves.
    return this.userModel
      .findOne({ _id: userId, ecoleId })
      .select('telephone smsOptIn smsOptInAt +contactOptInPhone')
      .lean();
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
    return phone.replace(/[\s.()-]/g, '').replace(/^00/, '+');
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
