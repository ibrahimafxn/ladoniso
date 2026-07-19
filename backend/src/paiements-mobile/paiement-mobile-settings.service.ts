import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CryptoService } from '../crypto/crypto.service';
import {
  PaiementMobileSettings,
  PaiementMobileSettingsDocument,
} from './paiement-mobile-settings.schema';
import { UpdatePaiementMobileSettingsDto } from './dto/update-paiement-mobile-settings.dto';

export interface CinetpayCredentials {
  apiKey: string;
  siteId: string;
  secretKey: string | null;
  mode: 'sandbox' | 'production';
}

export interface PaiementMobileSettingsView {
  actif: boolean;
  mode: 'sandbox' | 'production';
  configure: boolean;
  cinetpaySiteId: string | null;
  cinetpayApiKeyApercu: string | null;
}

@Injectable()
export class PaiementMobileSettingsService {
  constructor(
    @InjectModel(PaiementMobileSettings.name)
    private readonly model: Model<PaiementMobileSettingsDocument>,
    private readonly crypto: CryptoService,
  ) {}

  /** Vue exposable au directeur — aucun secret en clair n'y transite jamais. */
  async getSettings(ecoleId: string): Promise<PaiementMobileSettingsView> {
    const doc = await this.model
      .findOne({ ecoleId: new Types.ObjectId(ecoleId) })
      .lean()
      .exec();
    if (!doc) {
      return {
        actif: false,
        mode: 'sandbox',
        configure: false,
        cinetpaySiteId: null,
        cinetpayApiKeyApercu: null,
      };
    }
    return {
      actif: doc.actif,
      mode: doc.mode,
      configure: !!(doc.cinetpayApiKeyChiffre && doc.cinetpaySiteIdChiffre),
      cinetpaySiteId: doc.cinetpaySiteIdChiffre
        ? this.crypto.decrypt(doc.cinetpaySiteIdChiffre)
        : null,
      cinetpayApiKeyApercu: doc.cinetpayApiKeyApercu,
    };
  }

  /**
   * Met à jour la configuration Orange Money / CinetPay de l'établissement.
   * Les champs de secrets sont optionnels : s'ils sont omis, la valeur
   * chiffrée existante est conservée (on ne force pas une resaisie complète
   * à chaque activation/désactivation).
   */
  async upsertSettings(
    ecoleId: string,
    dto: UpdatePaiementMobileSettingsDto,
  ): Promise<PaiementMobileSettingsView> {
    const $set: Record<string, unknown> = {};
    if (dto.actif !== undefined) $set['actif'] = dto.actif;
    if (dto.mode !== undefined) $set['mode'] = dto.mode;
    if (dto.cinetpayApiKey !== undefined) {
      $set['cinetpayApiKeyChiffre'] = this.crypto.encrypt(dto.cinetpayApiKey);
      $set['cinetpayApiKeyApercu'] = `••••${dto.cinetpayApiKey.slice(-4)}`;
    }
    if (dto.cinetpaySiteId !== undefined) {
      $set['cinetpaySiteIdChiffre'] = this.crypto.encrypt(dto.cinetpaySiteId);
    }
    if (dto.cinetpaySecretKey !== undefined) {
      $set['cinetpaySecretKeyChiffre'] = this.crypto.encrypt(
        dto.cinetpaySecretKey,
      );
    }

    await this.model
      .findOneAndUpdate(
        { ecoleId: new Types.ObjectId(ecoleId) },
        { $set, $setOnInsert: { ecoleId: new Types.ObjectId(ecoleId) } },
        { upsert: true },
      )
      .exec();

    return this.getSettings(ecoleId);
  }

  /**
   * Identifiants déchiffrés pour appeler CinetPay au nom de cette école.
   * Renvoie `null` si l'école n'a pas activé/configuré Orange Money — dans
   * ce cas l'appelant doit refuser l'opération plutôt que de retomber sur un
   * compte partagé (l'argent doit aller sur le compte de l'école).
   */
  async getCredentialsForEcole(
    ecoleId: string,
  ): Promise<CinetpayCredentials | null> {
    const doc = await this.model
      .findOne({ ecoleId: new Types.ObjectId(ecoleId) })
      .lean()
      .exec();
    if (
      !doc ||
      !doc.actif ||
      !doc.cinetpayApiKeyChiffre ||
      !doc.cinetpaySiteIdChiffre
    ) {
      return null;
    }
    return {
      apiKey: this.crypto.decrypt(doc.cinetpayApiKeyChiffre),
      siteId: this.crypto.decrypt(doc.cinetpaySiteIdChiffre),
      secretKey: doc.cinetpaySecretKeyChiffre
        ? this.crypto.decrypt(doc.cinetpaySecretKeyChiffre)
        : null,
      mode: doc.mode,
    };
  }
}
