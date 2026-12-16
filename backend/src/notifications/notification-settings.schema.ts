import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type NotificationSettingsDocument =
  HydratedDocument<NotificationSettings>;

export const NOTIFICATION_SETTING_KEYS = [
  'presence',
  'absence',
  'photo',
  'message',
  'evenement',
  'devoir',
  'acquis',
  'bulletin',
  'paiement',
  'securite',
  'administratif',
  'institutionnel',
] as const;

export type NotificationSettingKey = (typeof NOTIFICATION_SETTING_KEYS)[number];

@Schema({ timestamps: true })
export class NotificationSettings {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: Boolean, default: true })
  presence: boolean;

  @Prop({ type: Boolean, default: true })
  absence: boolean;

  @Prop({ type: Boolean, default: true })
  photo: boolean;

  @Prop({ type: Boolean, default: true })
  message: boolean;

  @Prop({ type: Boolean, default: true })
  evenement: boolean;

  @Prop({ type: Boolean, default: true })
  devoir: boolean;

  @Prop({ type: Boolean, default: true })
  acquis: boolean;

  @Prop({ type: Boolean, default: true })
  bulletin: boolean;

  @Prop({ type: Boolean, default: true })
  paiement: boolean;

  @Prop({ type: Boolean, default: true })
  securite: boolean;

  @Prop({ type: Boolean, default: true })
  administratif: boolean;

  @Prop({ type: Boolean, default: true })
  institutionnel: boolean;
}

export const NotificationSettingsSchema =
  SchemaFactory.createForClass(NotificationSettings);
NotificationSettingsSchema.index({ ecoleId: 1, userId: 1 }, { unique: true });
