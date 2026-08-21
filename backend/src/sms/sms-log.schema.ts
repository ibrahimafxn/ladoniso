import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type SmsLogDocument = HydratedDocument<SmsLog>;

export type SmsStatus = 'queued' | 'sent' | 'delivered' | 'failed';
export type SmsTrigger =
  | 'ABSENCE'
  | 'MESSAGE'
  | 'BULLETIN'
  | 'PAIEMENT_CONFIRME'
  | 'PAIEMENT_RETARD'
  | 'COMPTE_CREE'
  | 'AGENDA_J1';

@Schema({
  timestamps: { createdAt: 'sentAt', updatedAt: false },
  collection: 'sms_logs',
})
export class SmsLog {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  destinataireId: Types.ObjectId;

  @Prop({ required: true })
  telephone: string;

  @Prop({ required: true })
  message: string;

  @Prop({
    required: true,
    enum: [
      'ABSENCE',
      'MESSAGE',
      'BULLETIN',
      'PAIEMENT_CONFIRME',
      'PAIEMENT_RETARD',
      'COMPTE_CREE',
      'AGENDA_J1',
    ],
  })
  trigger: SmsTrigger;

  @Prop({
    required: true,
    enum: ['queued', 'sent', 'delivered', 'failed'],
    default: 'queued',
  })
  status: SmsStatus;

  @Prop({ type: String, default: null })
  providerMessageId: string | null;

  @Prop({ type: String, default: null })
  errorMessage: string | null;

  @Prop({ type: Date, required: true, index: { expireAfterSeconds: 0 } })
  expireAt: Date; // TTL 90 jours
}

export const SmsLogSchema = SchemaFactory.createForClass(SmsLog);
SmsLogSchema.index({ ecoleId: 1, sentAt: -1 });
