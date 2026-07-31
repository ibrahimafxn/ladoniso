import { BadRequestException, Injectable } from '@nestjs/common';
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
  fraisSupportesParParents: boolean;
  tauxCommissionCinetpay: number;
}

export interface PaiementMobileSettingsView {
  actif: boolean;
  mode: 'sandbox' | 'production';
  configure: boolean;
  cinetpaySiteId: string | null;
  cinetpayApiKeyApercu: string | null;
  fraisSupportesParParents: boolean;
  tauxCommissionCinetpay: number;
}

/** Nombre de caractères visibles à la fin de l'aperçu — seulement si la clé
 * est assez longue pour qu'il en reste une part significative masquée. */
const APERCU_CARACTERES_VISIBLES = 4;
const LONGUEUR_MIN_POUR_APERCU = 8;

type SettingsDoc = Pick<
  PaiementMobileSettings,
  | 'actif'
  | 'mode'
  | 'fraisSupportesParParents'
  | 'tauxCommissionCinetpay'
  | 'cinetpayApiKeyChiffre'
  | 'cinetpaySiteIdChiffre'
  | 'cinetpaySecretKeyChiffre'
  | 'cinetpayApiKeyApercu'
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
   * Met à jour la configuration Orange Money / CinetPay de l'établissement.
   * Les champs de secrets sont optionnels : s'ils sont omis, la valeur
   * chiffrée existante est conservée (on ne force pas une resaisie complète
   * à chaque activation/désactivation).
   *
   * Refuse d'activer (`actif: true`) tant que la clé API et le Site ID ne
   * sont pas tous les deux renseignés (existants ou fournis dans cet appel)
   * — sans ce garde-fou, l'école pouvait se retrouver « active » côté
   * affichage sans qu'aucun paiement ne puisse réellement être initié.
   */
  async upsertSettings(
    ecoleId: string,
    dto: UpdatePaiementMobileSettingsDto,
  ): Promise<PaiementMobileSettingsView> {
    const existing = await this.findDoc(ecoleId);

    const seraActif = dto.actif ?? existing?.actif ?? false;
    const auraUneApiKey =
      dto.cinetpayApiKey !== undefined || !!existing?.cinetpayApiKeyChiffre;
    const auraUnSiteId =
      dto.cinetpaySiteId !== undefined || !!existing?.cinetpaySiteIdChiffre;
    if (seraActif && (!auraUneApiKey || !auraUnSiteId)) {
      throw new BadRequestException(
        "Impossible d'activer le paiement mobile sans renseigner la clé API et le Site ID CinetPay.",
      );
    }

    const $set: Record<string, unknown> = {};
    if (dto.actif !== undefined) $set['actif'] = dto.actif;
    if (dto.mode !== undefined) $set['mode'] = dto.mode;
    if (dto.fraisSupportesParParents !== undefined) {
      $set['fraisSupportesParParents'] = dto.fraisSupportesParParents;
    }
    if (dto.tauxCommissionCinetpay !== undefined) {
      $set['tauxCommissionCinetpay'] = dto.tauxCommissionCinetpay;
    }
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
   * Identifiants pour INITIER un nouveau paiement — nécessite que l'école
   * ait explicitement activé le paiement mobile (`actif`). Renvoie `null`
   * sinon : l'appelant doit refuser l'opération plutôt que de retomber sur
   * un compte partagé (l'argent doit aller sur le compte de l'école).
   */
  async getCredentialsForEcole(
    ecoleId: string,
  ): Promise<CinetpayCredentials | null> {
    const doc = await this.findDoc(ecoleId);
    if (!doc || !doc.actif) return null;
    return this.toCredentials(doc);
  }

  /**
   * Identifiants pour VÉRIFIER une transaction déjà initiée (IPN, retour
   * navigateur). Volontairement indépendant de `actif` : désactiver le
   * paiement mobile pour de NOUVEAUX paiements ne doit pas empêcher de
   * solder les transactions déjà en cours — sinon un directeur qui coupe
   * temporairement l'intégration laisse ses paiements en attente bloqués
   * `pending` pour toujours.
   *
   * Limite connue : si les identifiants sont entièrement remplacés (rotation
   * vers un autre compte marchand CinetPay) pendant qu'une transaction est
   * en attente, celle-ci ne pourra plus être vérifiée automatiquement et
   * nécessitera une réconciliation manuelle — CinetPay ne reconnaît pas un
   * `transaction_id` créé sous un autre `site_id`.
   */
  async getCredentialsForVerification(
    ecoleId: string,
  ): Promise<CinetpayCredentials | null> {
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

  private toCredentials(doc: SettingsDoc): CinetpayCredentials | null {
    if (!doc?.cinetpayApiKeyChiffre || !doc.cinetpaySiteIdChiffre) return null;
    return {
      apiKey: this.crypto.decryptIfPresent(doc.cinetpayApiKeyChiffre)!,
      siteId: this.crypto.decryptIfPresent(doc.cinetpaySiteIdChiffre)!,
      secretKey: this.crypto.decryptIfPresent(doc.cinetpaySecretKeyChiffre),
      mode: doc.mode,
      fraisSupportesParParents: doc.fraisSupportesParParents ?? true,
      tauxCommissionCinetpay: doc.tauxCommissionCinetpay ?? 2.5,
    };
  }

  private toView(doc: SettingsDoc): PaiementMobileSettingsView {
    if (!doc) {
      return {
        actif: false,
        mode: 'sandbox',
        configure: false,
        cinetpaySiteId: null,
        cinetpayApiKeyApercu: null,
        fraisSupportesParParents: true,
        tauxCommissionCinetpay: 2.5,
      };
    }
    return {
      actif: doc.actif,
      mode: doc.mode,
      configure: !!(doc.cinetpayApiKeyChiffre && doc.cinetpaySiteIdChiffre),
      cinetpaySiteId: this.crypto.decryptIfPresent(doc.cinetpaySiteIdChiffre),
      cinetpayApiKeyApercu: doc.cinetpayApiKeyApercu,
      fraisSupportesParParents: doc.fraisSupportesParParents ?? true,
      tauxCommissionCinetpay: doc.tauxCommissionCinetpay ?? 2.5,
    };
  }

  /**
   * Masque une clé API pour affichage. Ne révèle les derniers caractères
   * que si la clé est assez longue pour qu'une part significative reste
   * cachée — sinon une clé courte (ex. 4 caractères, minimum accepté par
   * le DTO) serait entièrement exposée par son « aperçu ».
   */
  private masquerApiKey(apiKey: string): string {
    const visibles =
      apiKey.length > LONGUEUR_MIN_POUR_APERCU
        ? apiKey.slice(-APERCU_CARACTERES_VISIBLES)
        : '';
    return `••••${visibles}`;
  }
}
