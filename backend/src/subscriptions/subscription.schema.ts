import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type SubscriptionDocument = Subscription & Document;

export type PlanAbonnement = 'standard' | 'premium';
export type StatutAbonnement = 'pending' | 'active' | 'expired' | 'cancelled';

export const PLANS: Record<PlanAbonnement, { montant: number; label: string }> =
  {
    standard: { montant: 15_000, label: 'Standard' },
    premium: { montant: 25_000, label: 'Premium' },
  };

@Schema({ timestamps: true, collection: 'subscriptions' })
export class Subscription {
  @Prop({ required: true, index: true })
  ecoleId: string;

  @Prop({ required: true, enum: ['standard', 'premium'] })
  plan: PlanAbonnement;

  @Prop({
    required: true,
    enum: ['pending', 'active', 'expired', 'cancelled'],
    default: 'pending',
  })
  statut: StatutAbonnement;

  @Prop({ required: true })
  montant: number;

  @Prop({ default: 'XOF' })
  devise: string;

  @Prop({ type: Date, default: null })
  dateDebut: Date | null;

  @Prop({ type: Date, default: null })
  dateFin: Date | null;

  @Prop({ type: String, default: null })
  cinetpayTransId: string | null;

  @Prop({ type: String, default: null })
  facturePath: string | null;

  @Prop({ type: Object, default: {} })
  warningLeases: Record<string, Date>;

  // Jours pour lesquels l'avertissement a été envoyé (ex: [7, 3, 1])
  @Prop({ type: [Number], default: [] })
  warningsSent: number[];
}

export const SubscriptionSchema = SchemaFactory.createForClass(Subscription);
SubscriptionSchema.index({ ecoleId: 1, statut: 1 });
SubscriptionSchema.index({ statut: 1, dateFin: 1 });
