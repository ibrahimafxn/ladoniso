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

export type PaiementMobileMode = 'sandbox' | 'production';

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
  mode: PaiementMobileMode;
  fraisSupportesParParents: boolean;
  tauxCommission: number;
  cinetpay?: CinetpayCredentials;
  paystack?: PaystackCredentials;
  paydunya?: PaydunyaCredentials;
}

export interface PaiementMobileSettingsView {
  actif: boolean;
  mode: PaiementMobileMode;
  provider: PaiementMobileProvider;
  configure: boolean;
  cinetpaySiteId: string | null;
  cinetpayApiKeyApercu: string | null;
  paystackSecretKeyApercu: string | null;
  paydunyaMasterKeyApercu: string | null;
  paydunyaSandboxMasterKeyApercu: string | null;
  paydunyaProductionMasterKeyApercu: string | null;
  paydunyaSandboxConfigure: boolean;
  paydunyaProductionConfigure: boolean;
  fraisSupportesParParents: boolean;
  tauxCommissionCinetpay: number;
  tauxCommissionPaystack: number;
  tauxCommissionPaydunya: number;
}

export interface PaiementMobileVerificationOptions {
  provider?: PaiementMobileProvider;
  mode?: PaiementMobileMode;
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
  | 'paydunyaSandboxMasterKeyChiffre'
  | 'paydunyaSandboxPrivateKeyChiffre'
  | 'paydunyaSandboxTokenChiffre'
  | 'paydunyaSandboxMasterKeyApercu'
  | 'paydunyaProductionMasterKeyChiffre'
  | 'paydunyaProductionPrivateKeyChiffre'
  | 'paydunyaProductionTokenChiffre'
  | 'paydunyaProductionMasterKeyApercu'
> | null;

interface EncryptedPaydunyaCredentials {
  masterKeyChiffre: string;
  privateKeyChiffre: string;
  tokenChiffre: string;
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
    return this.toView(await this.findDoc(ecoleId));
  }

  /**
   * Met à jour la configuration Mobile Money de l'établissement.
   */
  async upsertSettings(
    ecoleId: string,
    dto: UpdatePaiementMobileSettingsDto,
  ): Promise<PaiementMobileSettingsView> {
    const existing = await this.findDoc(ecoleId);

    const seraActif = dto.actif ?? existing?.actif ?? false;
    const provider = dto.provider ?? existing?.provider ?? 'cinetpay';
    const mode = dto.mode ?? existing?.mode ?? 'sandbox';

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
      } else if (!this.hasPaydunyaCredentialsForMode(existing, mode, dto)) {
        const modeLabel = mode === 'sandbox' ? 'test/sandbox' : 'production';
        throw new BadRequestException(
          `Impossible d'activer PayDunya en mode ${modeLabel} sans renseigner la Master Key, la Private Key et le Token ${modeLabel}.`,
        );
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

    // PayDunya : clés distinctes pour sandbox et production.
    this.assignPaydunyaCredentials($set, 'sandbox', {
      masterKey: dto.paydunyaSandboxMasterKey,
      privateKey: dto.paydunyaSandboxPrivateKey,
      token: dto.paydunyaSandboxToken,
    });
    this.assignPaydunyaCredentials($set, 'production', {
      masterKey: dto.paydunyaProductionMasterKey,
      privateKey: dto.paydunyaProductionPrivateKey,
      token: dto.paydunyaProductionToken,
    });

    // Compatibilité API historique : les champs paydunya* ciblent le mode sélectionné.
    if (
      dto.paydunyaMasterKey !== undefined ||
      dto.paydunyaPrivateKey !== undefined ||
      dto.paydunyaToken !== undefined
    ) {
      this.assignPaydunyaCredentials($set, mode, {
        masterKey: dto.paydunyaMasterKey,
        privateKey: dto.paydunyaPrivateKey,
        token: dto.paydunyaToken,
      });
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
    options: PaiementMobileVerificationOptions = {},
  ): Promise<PaiementMobileCredentials | null> {
    const doc = await this.findDoc(ecoleId);
    if (!doc) return null;
    return this.toCredentials(doc, options.provider, options.mode);
  }

  private async findDoc(ecoleId: string): Promise<SettingsDoc> {
    return this.model
      .findOne({ ecoleId: new Types.ObjectId(ecoleId) })
      .lean()
      .exec();
  }

  private toCredentials(
    doc: SettingsDoc,
    providerOverride?: PaiementMobileProvider,
    modeOverride?: PaiementMobileMode,
  ): PaiementMobileCredentials | null {
    if (!doc) return null;
    const provider = providerOverride ?? doc.provider ?? 'cinetpay';
    const mode = modeOverride ?? doc.mode ?? 'sandbox';

    if (provider === 'cinetpay') {
      if (!doc.cinetpayApiKeyChiffre || !doc.cinetpaySiteIdChiffre) return null;
      return {
        provider: 'cinetpay',
        mode,
        fraisSupportesParParents: doc.fraisSupportesParParents ?? true,
        tauxCommission: doc.tauxCommissionCinetpay ?? 2.5,
        cinetpay: {
          apiKey: this.crypto.decryptIfPresent(doc.cinetpayApiKeyChiffre)!,
          siteId: this.crypto.decryptIfPresent(doc.cinetpaySiteIdChiffre)!,
          secretKey: this.crypto.decryptIfPresent(doc.cinetpaySecretKeyChiffre),
        },
      };
    }

    if (provider === 'paystack') {
      if (!doc.paystackSecretKeyChiffre) return null;
      return {
        provider: 'paystack',
        mode,
        fraisSupportesParParents: doc.fraisSupportesParParents ?? true,
        tauxCommission: doc.tauxCommissionPaystack ?? 1.5,
        paystack: {
          secretKey: this.crypto.decryptIfPresent(
            doc.paystackSecretKeyChiffre,
          )!,
          publicKey: this.crypto.decryptIfPresent(doc.paystackPublicKeyChiffre),
        },
      };
    }

    const paydunya = this.resolvePaydunyaEncryptedCredentials(doc, mode);
    if (!paydunya) return null;

    return {
      provider: 'paydunya',
      mode,
      fraisSupportesParParents: doc.fraisSupportesParParents ?? true,
      tauxCommission: doc.tauxCommissionPaydunya ?? 2,
      paydunya: {
        masterKey: this.crypto.decryptIfPresent(paydunya.masterKeyChiffre)!,
        privateKey: this.crypto.decryptIfPresent(paydunya.privateKeyChiffre)!,
        token: this.crypto.decryptIfPresent(paydunya.tokenChiffre)!,
      },
    };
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
        paydunyaSandboxMasterKeyApercu: null,
        paydunyaProductionMasterKeyApercu: null,
        paydunyaSandboxConfigure: false,
        paydunyaProductionConfigure: false,
        fraisSupportesParParents: true,
        tauxCommissionCinetpay: 2.5,
        tauxCommissionPaystack: 1.5,
        tauxCommissionPaydunya: 2,
      };
    }

    const provider = doc.provider ?? 'cinetpay';
    const mode = doc.mode ?? 'sandbox';
    const paydunyaSandboxConfigure = this.hasStoredPaydunyaCredentialsForMode(
      doc,
      'sandbox',
    );
    const paydunyaProductionConfigure =
      this.hasStoredPaydunyaCredentialsForMode(doc, 'production');
    const configure =
      provider === 'cinetpay'
        ? !!(doc.cinetpayApiKeyChiffre && doc.cinetpaySiteIdChiffre)
        : provider === 'paystack'
          ? !!doc.paystackSecretKeyChiffre
          : mode === 'sandbox'
            ? paydunyaSandboxConfigure
            : paydunyaProductionConfigure;

    return {
      actif: doc.actif,
      mode,
      provider,
      configure,
      cinetpaySiteId: this.crypto.decryptIfPresent(doc.cinetpaySiteIdChiffre),
      cinetpayApiKeyApercu: doc.cinetpayApiKeyApercu,
      paystackSecretKeyApercu: doc.paystackSecretKeyApercu,
      paydunyaMasterKeyApercu: this.paydunyaMasterPreviewForMode(doc, mode),
      paydunyaSandboxMasterKeyApercu: this.paydunyaMasterPreviewForMode(
        doc,
        'sandbox',
      ),
      paydunyaProductionMasterKeyApercu: this.paydunyaMasterPreviewForMode(
        doc,
        'production',
      ),
      paydunyaSandboxConfigure,
      paydunyaProductionConfigure,
      fraisSupportesParParents: doc.fraisSupportesParParents ?? true,
      tauxCommissionCinetpay: doc.tauxCommissionCinetpay ?? 2.5,
      tauxCommissionPaystack: doc.tauxCommissionPaystack ?? 1.5,
      tauxCommissionPaydunya: doc.tauxCommissionPaydunya ?? 2,
    };
  }

  private assignPaydunyaCredentials(
    $set: Record<string, unknown>,
    mode: PaiementMobileMode,
    credentials: {
      masterKey?: string;
      privateKey?: string;
      token?: string;
    },
  ): void {
    const prefix =
      mode === 'sandbox' ? 'paydunyaSandbox' : 'paydunyaProduction';
    if (credentials.masterKey !== undefined) {
      $set[`${prefix}MasterKeyChiffre`] = this.crypto.encrypt(
        credentials.masterKey,
      );
      $set[`${prefix}MasterKeyApercu`] = this.masquerApiKey(
        credentials.masterKey,
      );
    }
    if (credentials.privateKey !== undefined) {
      $set[`${prefix}PrivateKeyChiffre`] = this.crypto.encrypt(
        credentials.privateKey,
      );
    }
    if (credentials.token !== undefined) {
      $set[`${prefix}TokenChiffre`] = this.crypto.encrypt(credentials.token);
    }
  }

  private hasPaydunyaCredentialsForMode(
    doc: SettingsDoc,
    mode: PaiementMobileMode,
    dto: UpdatePaiementMobileSettingsDto,
  ): boolean {
    const legacyAllowed = (dto.mode ?? doc?.mode ?? mode) === mode;

    if (mode === 'sandbox') {
      return (
        (dto.paydunyaSandboxMasterKey !== undefined ||
          !!doc?.paydunyaSandboxMasterKeyChiffre ||
          (legacyAllowed &&
            (dto.paydunyaMasterKey !== undefined ||
              !!doc?.paydunyaMasterKeyChiffre))) &&
        (dto.paydunyaSandboxPrivateKey !== undefined ||
          !!doc?.paydunyaSandboxPrivateKeyChiffre ||
          (legacyAllowed &&
            (dto.paydunyaPrivateKey !== undefined ||
              !!doc?.paydunyaPrivateKeyChiffre))) &&
        (dto.paydunyaSandboxToken !== undefined ||
          !!doc?.paydunyaSandboxTokenChiffre ||
          (legacyAllowed &&
            (dto.paydunyaToken !== undefined || !!doc?.paydunyaTokenChiffre)))
      );
    }

    return (
      (dto.paydunyaProductionMasterKey !== undefined ||
        !!doc?.paydunyaProductionMasterKeyChiffre ||
        (legacyAllowed &&
          (dto.paydunyaMasterKey !== undefined ||
            !!doc?.paydunyaMasterKeyChiffre))) &&
      (dto.paydunyaProductionPrivateKey !== undefined ||
        !!doc?.paydunyaProductionPrivateKeyChiffre ||
        (legacyAllowed &&
          (dto.paydunyaPrivateKey !== undefined ||
            !!doc?.paydunyaPrivateKeyChiffre))) &&
      (dto.paydunyaProductionToken !== undefined ||
        !!doc?.paydunyaProductionTokenChiffre ||
        (legacyAllowed &&
          (dto.paydunyaToken !== undefined || !!doc?.paydunyaTokenChiffre)))
    );
  }

  private resolvePaydunyaEncryptedCredentials(
    doc: SettingsDoc,
    mode: PaiementMobileMode,
  ): EncryptedPaydunyaCredentials | null {
    if (!doc) return null;

    if (mode === 'sandbox') {
      if (
        doc.paydunyaSandboxMasterKeyChiffre &&
        doc.paydunyaSandboxPrivateKeyChiffre &&
        doc.paydunyaSandboxTokenChiffre
      ) {
        return {
          masterKeyChiffre: doc.paydunyaSandboxMasterKeyChiffre,
          privateKeyChiffre: doc.paydunyaSandboxPrivateKeyChiffre,
          tokenChiffre: doc.paydunyaSandboxTokenChiffre,
        };
      }
    } else if (
      doc.paydunyaProductionMasterKeyChiffre &&
      doc.paydunyaProductionPrivateKeyChiffre &&
      doc.paydunyaProductionTokenChiffre
    ) {
      return {
        masterKeyChiffre: doc.paydunyaProductionMasterKeyChiffre,
        privateKeyChiffre: doc.paydunyaProductionPrivateKeyChiffre,
        tokenChiffre: doc.paydunyaProductionTokenChiffre,
      };
    }

    if (
      doc.mode === mode &&
      doc.paydunyaMasterKeyChiffre &&
      doc.paydunyaPrivateKeyChiffre &&
      doc.paydunyaTokenChiffre
    ) {
      return {
        masterKeyChiffre: doc.paydunyaMasterKeyChiffre,
        privateKeyChiffre: doc.paydunyaPrivateKeyChiffre,
        tokenChiffre: doc.paydunyaTokenChiffre,
      };
    }

    return null;
  }

  private hasStoredPaydunyaCredentialsForMode(
    doc: SettingsDoc,
    mode: PaiementMobileMode,
  ): boolean {
    return !!this.resolvePaydunyaEncryptedCredentials(doc, mode);
  }

  private paydunyaMasterPreviewForMode(
    doc: SettingsDoc,
    mode: PaiementMobileMode,
  ): string | null {
    if (!doc) return null;
    if (mode === 'sandbox' && doc.paydunyaSandboxMasterKeyApercu) {
      return doc.paydunyaSandboxMasterKeyApercu;
    }
    if (mode === 'production' && doc.paydunyaProductionMasterKeyApercu) {
      return doc.paydunyaProductionMasterKeyApercu;
    }
    if (doc.mode === mode) return doc.paydunyaMasterKeyApercu;
    return null;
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
