import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { PolicyType } from './policy-document.schema';

export type PolicyAcceptanceDocument = PolicyAcceptance & Document;

@Schema({ timestamps: true, collection: 'policy_acceptances' })
export class PolicyAcceptance {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, default: null, index: true })
  ecoleId: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  policyId: Types.ObjectId;

  @Prop({
    type: String,
    required: true,
    enum: Object.values(PolicyType),
    index: true,
  })
  policyType: PolicyType;

  @Prop({ required: true })
  version: string;

  @Prop({ required: true })
  acceptedAt: Date;

  @Prop({ type: [String], default: [] })
  rolesAtAcceptance: string[];

  @Prop({ type: String, default: null })
  ipAddress: string | null;

  @Prop({ type: String, default: null })
  userAgent: string | null;

  @Prop({ required: true })
  checksum: string;

  @Prop({ default: 'fr' })
  locale: string;

  @Prop({ default: 'web' })
  source: string;
}

export const PolicyAcceptanceSchema =
  SchemaFactory.createForClass(PolicyAcceptance);
PolicyAcceptanceSchema.index(
  { userId: 1, policyId: 1, version: 1 },
  { unique: true },
);
