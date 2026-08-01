import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type PaiementMobileSettingsDocument =
  HydratedDocument<PaiementMobileSettings>;

export type PaiementMobileProvider = 'cinetpay' | 'paystack' | 'paydunya';

/**
 * Identifiants CinetPay ou Paystack propres à chaque établissement — permet à chaque
 * école d'encaisser directement sur son propre compte marchand (Orange
 * Money, MTN, Moov, Wave) au lieu de faire transiter les paiements par un
 * compte partagé de la plateforme. Les secrets sont chiffrés au repos via
 * `CryptoService` (AES-256-GCM) ; jamais renvoyés en clair au front.
 */
@Schema({ timestamps: true, collection: 'paiement_mobile_settings' })
export class PaiementMobileSettings {
  @Prop({ type: Types.ObjectId, required: true, unique: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ default: false })
  actif: boolean;

  @Prop({ required: true, enum: ['sandbox', 'production'], default: 'sandbox' })
  mode: 'sandbox' | 'production';

  @Prop({
    required: true,
    enum: ['cinetpay', 'paystack', 'paydunya'],
    default: 'paystack',
  })
  provider: PaiementMobileProvider;

  @Prop({ default: true })
  fraisSupportesParParents: boolean;

  @Prop({ default: 2.5, min: 0, max: 99 })
  tauxCommissionCinetpay: number;

  @Prop({ default: 1.5, min: 0, max: 99 })
  tauxCommissionPaystack: number;

  @Prop({ default: 2, min: 0, max: 99 })
  tauxCommissionPaydunya: number;

  /** CinetPay — Chiffrés (format `<iv>:<tag>:<ciphertext>` produit par CryptoService). */
  @Prop({ type: String, default: null })
  cinetpayApiKeyChiffre: string | null;

  @Prop({ type: String, default: null })
  cinetpaySiteIdChiffre: string | null;

  @Prop({ type: String, default: null })
  cinetpaySecretKeyChiffre: string | null;

  /** 4 derniers caractères de l'API key, pour affichage sans exposer le secret. */
  @Prop({ type: String, default: null })
  cinetpayApiKeyApercu: string | null;

  /** Paystack — Chiffrés. */
  @Prop({ type: String, default: null })
  paystackSecretKeyChiffre: string | null;

  @Prop({ type: String, default: null })
  paystackPublicKeyChiffre: string | null;

  /** 4 derniers caractères de la Secret Key Paystack. */
  @Prop({ type: String, default: null })
  paystackSecretKeyApercu: string | null;

  /** PayDunya — Chiffrés. */
  @Prop({ type: String, default: null })
  paydunyaMasterKeyChiffre: string | null;

  @Prop({ type: String, default: null })
  paydunyaPrivateKeyChiffre: string | null;

  @Prop({ type: String, default: null })
  paydunyaTokenChiffre: string | null;

  /** 4 derniers caractères de la Master Key PayDunya. */
  @Prop({ type: String, default: null })
  paydunyaMasterKeyApercu: string | null;
}

export const PaiementMobileSettingsSchema = SchemaFactory.createForClass(
  PaiementMobileSettings,
);
