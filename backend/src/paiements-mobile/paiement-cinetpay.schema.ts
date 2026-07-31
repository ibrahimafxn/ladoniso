import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type PaiementCinetpayDocument = HydratedDocument<PaiementCinetpay>;

export type StatutCinetpay =
  | 'pending'
  | 'success'
  | 'failed'
  | 'cancelled'
  | 'expired';

/**
 * Trace l'état d'une transaction Mobile Money initiée via CinetPay.
 * Indépendant du modèle `Paiement` (qui ne stocke que les paiements
 * confirmés). Lorsqu'une transaction passe à `success`, on crée
 * un Paiement classique (mode MOBILE_MONEY) qui met à jour Frais.
 */
@Schema({ timestamps: true, collection: 'paiements_cinetpay' })
export class PaiementCinetpay {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  eleveId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  parentId: Types.ObjectId;

  /** Frais ciblés par cette transaction (peut payer plusieurs lignes en une fois). */
  @Prop({ type: [Types.ObjectId], required: true })
  fraisIds: Types.ObjectId[];

  @Prop({ required: true, min: 1 })
  montant: number;

  @Prop({ type: Number, default: null, min: 1 })
  totalParent: number | null;

  @Prop({ required: true, min: 0, default: 0 })
  fraisPaiement: number;

  @Prop({ required: true, min: 0, default: 0 })
  tauxCommission: number;

  @Prop({ required: true, default: true })
  fraisSupportesParParents: boolean;

  /** Identifiant interne envoyé à CinetPay comme `transaction_id`. */
  @Prop({ required: true, unique: true, index: true })
  transactionId: string;

  /** Token retourné par CinetPay à l'initiation (utilisé pour le check). */
  @Prop({ type: String, default: null })
  providerToken: string | null;

  /** URL hébergée CinetPay vers laquelle le parent est redirigé. */
  @Prop({ type: String, default: null })
  providerCheckoutUrl: string | null;

  @Prop({
    required: true,
    enum: ['pending', 'success', 'failed', 'cancelled', 'expired'],
    default: 'pending',
    index: true,
  })
  statut: StatutCinetpay;

  /** Mode d'environnement (sandbox/production). */
  @Prop({ required: true, enum: ['sandbox', 'production'], default: 'sandbox' })
  mode: 'sandbox' | 'production';

  /** Code/message renvoyé par CinetPay lors du check final (audit). */
  @Prop({ type: String, default: null })
  providerCode: string | null;

  @Prop({ type: String, default: null })
  providerMessage: string | null;

  /** Payload IPN brut (audit). */
  @Prop({ type: Object, default: null })
  notifyPayload: Record<string, unknown> | null;

  /** Référence vers Paiement créé lors du succès. */
  @Prop({ type: Types.ObjectId, default: null })
  paiementId: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  paidAt: Date | null;
}

export const PaiementCinetpaySchema =
  SchemaFactory.createForClass(PaiementCinetpay);
PaiementCinetpaySchema.index({ ecoleId: 1, statut: 1, createdAt: -1 });
PaiementCinetpaySchema.index({ parentId: 1, createdAt: -1 });
