import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type SmsSettingsDocument = HydratedDocument<SmsSettings>;

@Schema({ timestamps: true, collection: 'sms_settings' })
export class SmsSettings {
  @Prop({ type: Types.ObjectId, required: true, unique: true, index: true })
  ecoleId: Types.ObjectId;

  /** Activer/désactiver chaque type d'envoi */
  @Prop({ default: false }) absenceEnabled: boolean;
  @Prop({ default: false }) messageEnabled: boolean;
  @Prop({ default: false }) bulletinEnabled: boolean;
  @Prop({ default: false }) paiementConfirmeEnabled: boolean;
  @Prop({ default: false }) paiementRetardEnabled: boolean;
  @Prop({ default: false }) compteCreéEnabled: boolean;
  @Prop({ default: false }) agendaJ1Enabled: boolean;

  /** Expéditeur affiché (11 car max pour Africa's Talking) */
  @Prop({ default: 'DONISO' })
  senderId: string;
}

export const SmsSettingsSchema = SchemaFactory.createForClass(SmsSettings);
