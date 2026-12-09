import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type PushTokenDocument = HydratedDocument<PushToken>;

@Schema({ timestamps: true, collection: 'push_tokens' })
export class PushToken {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, default: null, index: true })
  ecoleId: Types.ObjectId | null;

  // Index direct : registerToken() revendique et nettoie l'appareil par
  // fcmToken, indépendamment du compte actuellement propriétaire.
  @Prop({ required: true, index: true })
  fcmToken: string;

  @Prop({ required: true, enum: ['android', 'ios', 'web'], default: 'android' })
  platform: string;

  @Prop({ default: () => new Date() })
  lastSeenAt: Date;
}

export const PushTokenSchema = SchemaFactory.createForClass(PushToken);

PushTokenSchema.index({ userId: 1, fcmToken: 1 }, { unique: true });
PushTokenSchema.index({ userId: 1, ecoleId: 1, lastSeenAt: -1 });
