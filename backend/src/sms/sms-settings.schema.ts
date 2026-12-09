import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type SmsSettingsDocument = HydratedDocument<SmsSettings>;

@Schema({ timestamps: true, collection: 'sms_settings' })
export class SmsSettings {
  @Prop({ type: Types.ObjectId, required: true, unique: true, index: true })
  ecoleId: Types.ObjectId;

  /** Activer/désactiver chaque type d'envoi */
  @Prop({ default: true }) absenceEnabled: boolean;
  @Prop({ default: true }) messageEnabled: boolean;
  @Prop({ default: true }) bulletinEnabled: boolean;
  @Prop({ default: true }) paiementConfirmeEnabled: boolean;
  @Prop({ default: true }) paiementRetardEnabled: boolean;
  @Prop({ default: true }) compteCreéEnabled: boolean;
  @Prop({ default: false }) agendaJ1Enabled: boolean;

  /** Expéditeur affiché (11 car max pour Africa's Talking) */
  @Prop({ default: 'DONISO' })
  senderId: string;
}

export const SmsSettingsSchema = SchemaFactory.createForClass(SmsSettings);
