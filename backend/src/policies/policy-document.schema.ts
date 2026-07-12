import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type PolicyDocumentDocument = PolicyDocument & Document;

export enum PolicyType {
  PRIVACY = 'privacy',
  SECURITY = 'security',
  RIGHTS = 'rights',
  TERMS = 'terms',
  ROLE_CHARTER = 'role_charter',
}

@Schema({ timestamps: true, collection: 'policy_documents' })
export class PolicyDocument {
  @Prop({
    type: String,
    required: true,
    enum: Object.values(PolicyType),
    index: true,
  })
  type: PolicyType;

  @Prop({ required: true })
  version: string;

  @Prop({ required: true })
  title: string;

  @Prop({ required: true })
  summary: string;

  @Prop({ required: true })
  contentMarkdown: string;

  @Prop({ type: [String], default: [] })
  applicableRoles: string[];

  @Prop({ default: true })
  required: boolean;

  @Prop({ default: true, index: true })
  active: boolean;

  @Prop({ required: true })
  effectiveAt: Date;

  @Prop({ required: true })
  checksum: string;

  @Prop({ default: 'system' })
  createdBy: string;
}

export const PolicyDocumentSchema =
  SchemaFactory.createForClass(PolicyDocument);
PolicyDocumentSchema.index({ type: 1, version: 1 }, { unique: true });
