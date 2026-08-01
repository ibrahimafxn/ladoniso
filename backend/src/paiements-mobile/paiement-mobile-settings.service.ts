import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CryptoService } from '../crypto/crypto.service';
import {
  PaiementMobileSettings,
  PaiementMobileSettingsDocument,
  PaiementMobileProvider,
} from './paiement-mobile-settings.schema';
import { UpdatePaiementMobileSettingsDto } from './dto/update-paiement-mobile-settings.dto';

export interface CinetpayCredentials {
  apiKey: string;
  siteId: string;
  secretKey: string | null;
}

export interface PaystackCredentials {
  secretKey: string;
  publicKey: string | null;
}

export interface PaydunyaCredentials {
  masterKey: string;
  privateKey: string;
  token: string;
}

export interface PaiementMobileCredentials {
  provider: PaiementMobileProvider;
  mode: 'sandbox' | 'production';
  fraisSupportesParParents: boolean;
  tauxCommission: number;
  cinetpay?: CinetpayCredentials;
  paystack?: PaystackCredentials;
  paydunya?: PaydunyaCredentials;
}

export interface PaiementMobileSettingsView {
  actif: boolean;
  mode: 'sandbox' | 'production';
  provider: PaiementMobileProvider;
  configure: boolean;
  cinetpaySiteId: string | null;
  cinetpayApiKeyApercu: string | null;
  paystackSecretKeyApercu: string | null;
  paydunyaMasterKeyApercu: string | null;
  fraisSupportesParParents: boolean;
  tauxCommissionCinetpay: number;
  tauxCommissionPaystack: number;
  tauxCommissionPaydunya: number;
}

/** Nombre de caractères visibles à la fin de l'aperçu — seulement si la clé
 * est assez longue pour qu'il en reste une part significative masquée. */
const APERCU_CARACTERES_VISIBLES = 4;
const LONGUEUR_MIN_POUR_APERCU = 8;

type SettingsDoc = Pick<
  PaiementMobileSettings,
  | 'actif'
  | 'mode'
  | 'provider'
  | 'fraisSupportesParParents'
  | 'tauxCommissionCinetpay'
  | 'tauxCommissionPaystack'
  | 'tauxCommissionPaydunya'
  | 'cinetpayApiKeyChiffre'
  | 'cinetpaySiteIdChiffre'
  | 'cinetpaySecretKeyChiffre'
  | 'cinetpayApiKeyApercu'
  | 'paystackSecretKeyChiffre'
  | 'paystackPublicKeyChiffre'
  | 'paystackSecretKeyApercu'
  | 'paydunyaMasterKeyChiffre'
  | 'paydunyaPrivateKeyChiffre'
  | 'paydunyaTokenChiffre'
  | 'paydunyaMasterKeyApercu'
> | null;

@Injectable()
export class PaiementMobileSettingsService {
  constructor(
    @InjectModel(PaiementMobileSettings.name)
    private readonly model: Model<PaiementMobileSettingsDocument>,
    private readonly crypto: CryptoService,
  ) {}

  /** Vue exposable au directeur — aucun secret en clair n'y transite jamais. */
  async getSettings(ecoleId: string): Promise<PaiementMobileSettingsView> {
    return this.toView(await this.findDoc(ecoleId));
  }

  /**
   * Met à jour la configuration Orange Money / CinetPay / Paystack de l'établissement.
   */
  async upsertSettings(
    ecoleId: string,
    dto: UpdatePaiementMobileSettingsDto,
  ): Promise<PaiementMobileSettingsView> {
    const existing = await this.findDoc(ecoleId);

    const seraActif = dto.actif ?? existing?.actif ?? false;
    const provider = dto.provider ?? existing?.provider ?? 'cinetpay';

    if (seraActif) {
      if (provider === 'cinetpay') {
        const auraUneApiKey =
          dto.cinetpayApiKey !== undefined || !!existing?.cinetpayApiKeyChiffre;
        const auraUnSiteId =
          dto.cinetpaySiteId !== undefined || !!existing?.cinetpaySiteIdChiffre;
        if (!auraUneApiKey || !auraUnSiteId) {
          throw new BadRequestException(
            "Impossible d'activer CinetPay sans renseigner la clé API et le Site ID.",
          );
        }
      } else if (provider === 'paystack') {
        const auraUneSecretKey =
          dto.paystackSecretKey !== undefined ||
          !!existing?.paystackSecretKeyChiffre;
        if (!auraUneSecretKey) {
          throw new BadRequestException(
            "Impossible d'activer Paystack sans renseigner la Secret Key.",
          );
        }
      } else if (provider === 'paydunya') {
        const auraUneMasterKey =
          dto.paydunyaMasterKey !== undefined ||
          !!existing?.paydunyaMasterKeyChiffre;
        const auraUnePrivateKey =
          dto.paydunyaPrivateKey !== undefined ||
          !!existing?.paydunyaPrivateKeyChiffre;
        const auraUnToken =
          dto.paydunyaToken !== undefined || !!existing?.paydunyaTokenChiffre;
        if (!auraUneMasterKey || !auraUnePrivateKey || !auraUnToken) {
          throw new BadRequestException(
            "Impossible d'activer PayDunya sans renseigner la Master Key, la Private Key et le Token.",
          );
        }
      }
    }

    const $set: Record<string, unknown> = {};
    if (dto.actif !== undefined) $set['actif'] = dto.actif;
    if (dto.mode !== undefined) $set['mode'] = dto.mode;
    if (dto.provider !== undefined) $set['provider'] = dto.provider;
    if (dto.fraisSupportesParParents !== undefined) {
      $set['fraisSupportesParParents'] = dto.fraisSupportesParParents;
    }
    if (dto.tauxCommissionCinetpay !== undefined) {
      $set['tauxCommissionCinetpay'] = dto.tauxCommissionCinetpay;
    }
    if (dto.tauxCommissionPaystack !== undefined) {
      $set['tauxCommissionPaystack'] = dto.tauxCommissionPaystack;
    }
    if (dto.tauxCommissionPaydunya !== undefined) {
      $set['tauxCommissionPaydunya'] = dto.tauxCommissionPaydunya;
    }

    // CinetPay
    if (dto.cinetpayApiKey !== undefined) {
      $set['cinetpayApiKeyChiffre'] = this.crypto.encrypt(dto.cinetpayApiKey);
      $set['cinetpayApiKeyApercu'] = this.masquerApiKey(dto.cinetpayApiKey);
    }
    if (dto.cinetpaySiteId !== undefined) {
      $set['cinetpaySiteIdChiffre'] = this.crypto.encrypt(dto.cinetpaySiteId);
    }
    if (dto.cinetpaySecretKey !== undefined) {
      $set['cinetpaySecretKeyChiffre'] = this.crypto.encrypt(
        dto.cinetpaySecretKey,
      );
    }

    // Paystack
    if (dto.paystackSecretKey !== undefined) {
      $set['paystackSecretKeyChiffre'] = this.crypto.encrypt(
        dto.paystackSecretKey,
      );
      $set['paystackSecretKeyApercu'] = this.masquerApiKey(
        dto.paystackSecretKey,
      );
    }
    if (dto.paystackPublicKey !== undefined) {
      $set['paystackPublicKeyChiffre'] = this.crypto.encrypt(
        dto.paystackPublicKey,
      );
    }

    // PayDunya
    if (dto.paydunyaMasterKey !== undefined) {
      $set['paydunyaMasterKeyChiffre'] = this.crypto.encrypt(
        dto.paydunyaMasterKey,
      );
      $set['paydunyaMasterKeyApercu'] = this.masquerApiKey(
        dto.paydunyaMasterKey,
      );
    }
    if (dto.paydunyaPrivateKey !== undefined) {
      $set['paydunyaPrivateKeyChiffre'] = this.crypto.encrypt(
        dto.paydunyaPrivateKey,
      );
    }
    if (dto.paydunyaToken !== undefined) {
      $set['paydunyaTokenChiffre'] = this.crypto.encrypt(dto.paydunyaToken);
    }

    const updated = await this.model
      .findOneAndUpdate(
        { ecoleId: new Types.ObjectId(ecoleId) },
        { $set, $setOnInsert: { ecoleId: new Types.ObjectId(ecoleId) } },
        { upsert: true, returnDocument: 'after' },
      )
      .lean()
      .exec();

    return this.toView(updated);
  }

  /**
   * Identifiants pour INITIER un nouveau paiement.
   */
  async getCredentialsForEcole(
    ecoleId: string,
  ): Promise<PaiementMobileCredentials | null> {
    const doc = await this.findDoc(ecoleId);
    if (!doc || !doc.actif) return null;
    return this.toCredentials(doc);
  }

  async getCredentialsForVerification(
    ecoleId: string,
  ): Promise<PaiementMobileCredentials | null> {
    const doc = await this.findDoc(ecoleId);
    if (!doc) return null;
    return this.toCredentials(doc);
  }

  private async findDoc(ecoleId: string): Promise<SettingsDoc> {
    return this.model
      .findOne({ ecoleId: new Types.ObjectId(ecoleId) })
      .lean()
      .exec();
  }

  private toCredentials(doc: SettingsDoc): PaiementMobileCredentials | null {
    if (!doc) return null;
    const provider = doc.provider ?? 'cinetpay';

    if (provider === 'cinetpay') {
      if (!doc.cinetpayApiKeyChiffre || !doc.cinetpaySiteIdChiffre) return null;
      return {
        provider: 'cinetpay',
        mode: doc.mode,
        fraisSupportesParParents: doc.fraisSupportesParParents ?? true,
        tauxCommission: doc.tauxCommissionCinetpay ?? 2.5,
        cinetpay: {
          apiKey: this.crypto.decryptIfPresent(doc.cinetpayApiKeyChiffre)!,
          siteId: this.crypto.decryptIfPresent(doc.cinetpaySiteIdChiffre)!,
          secretKey: this.crypto.decryptIfPresent(doc.cinetpaySecretKeyChiffre),
        },
      };
    } else if (provider === 'paystack') {
      if (!doc.paystackSecretKeyChiffre) return null;
      return {
        provider: 'paystack',
        mode: doc.mode,
        fraisSupportesParParents: doc.fraisSupportesParParents ?? true,
        tauxCommission: doc.tauxCommissionPaystack ?? 1.5,
        paystack: {
          secretKey: this.crypto.decryptIfPresent(doc.paystackSecretKeyChiffre)!,
          publicKey: this.crypto.decryptIfPresent(doc.paystackPublicKeyChiffre),
        },
      };
    } else {
      if (
        !doc.paydunyaMasterKeyChiffre ||
        !doc.paydunyaPrivateKeyChiffre ||
        !doc.paydunyaTokenChiffre
      )
        return null;
      return {
        provider: 'paydunya',
        mode: doc.mode,
        fraisSupportesParParents: doc.fraisSupportesParParents ?? true,
        tauxCommission: doc.tauxCommissionPaydunya ?? 2,
        paydunya: {
          masterKey: this.crypto.decryptIfPresent(doc.paydunyaMasterKeyChiffre)!,
          privateKey: this.crypto.decryptIfPresent(
            doc.paydunyaPrivateKeyChiffre,
          )!,
          token: this.crypto.decryptIfPresent(doc.paydunyaTokenChiffre)!,
        },
      };
    }
  }

  private toView(doc: SettingsDoc): PaiementMobileSettingsView {
    if (!doc) {
      return {
        actif: false,
        mode: 'sandbox',
        provider: 'cinetpay',
        configure: false,
        cinetpaySiteId: null,
        cinetpayApiKeyApercu: null,
        paystackSecretKeyApercu: null,
        paydunyaMasterKeyApercu: null,
        fraisSupportesParParents: true,
        tauxCommissionCinetpay: 2.5,
        tauxCommissionPaystack: 1.5,
        tauxCommissionPaydunya: 2,
      };
    }
    const provider = doc.provider ?? 'cinetpay';
    const configure =
      provider === 'cinetpay'
        ? !!(doc.cinetpayApiKeyChiffre && doc.cinetpaySiteIdChiffre)
        : provider === 'paystack'
          ? !!doc.paystackSecretKeyChiffre
          : !!(
              doc.paydunyaMasterKeyChiffre &&
              doc.paydunyaPrivateKeyChiffre &&
              doc.paydunyaTokenChiffre
            );

    return {
      actif: doc.actif,
      mode: doc.mode,
      provider,
      configure,
      cinetpaySiteId: this.crypto.decryptIfPresent(doc.cinetpaySiteIdChiffre),
      cinetpayApiKeyApercu: doc.cinetpayApiKeyApercu,
      paystackSecretKeyApercu: doc.paystackSecretKeyApercu,
      paydunyaMasterKeyApercu: doc.paydunyaMasterKeyApercu,
      fraisSupportesParParents: doc.fraisSupportesParParents ?? true,
      tauxCommissionCinetpay: doc.tauxCommissionCinetpay ?? 2.5,
      tauxCommissionPaystack: doc.tauxCommissionPaystack ?? 1.5,
      tauxCommissionPaydunya: doc.tauxCommissionPaydunya ?? 2,
    };
  }

  /**
   * Masque une clé API pour affichage.
   */
  private masquerApiKey(apiKey: string): string {
    const visibles =
      apiKey.length > LONGUEUR_MIN_POUR_APERCU
        ? apiKey.slice(-APERCU_CARACTERES_VISIBLES)
        : '';
    return `••••${visibles}`;
  }
}
