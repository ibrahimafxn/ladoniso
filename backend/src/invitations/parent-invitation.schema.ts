import { Schema, Prop, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type ParentInvitationDocument = HydratedDocument<ParentInvitation>;

@Schema({ timestamps: true })
export class ParentInvitation {
  @Prop({ required: true })
  token: string;

  @Prop({ required: true })
  schoolId: Types.ObjectId;

  @Prop({ required: false })
  email?: string;

  @Prop({ default: false })
  isGroupCode?: boolean;

  @Prop({ required: false })
  code?: string;

  @Prop()
  firstName?: string;

  @Prop()
  lastName?: string;

  @Prop({
    type: String,
    enum: ['PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED'],
    default: 'PENDING',
  })
  status: 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED';

  @Prop({
    type: Date,
    default: () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  })
  expiresAt: Date;

  @Prop()
  createdBy: string;

  @Prop()
  acceptedAt?: Date;

  @Prop()
  acceptedBy?: string;

  createdAt: Date;
  updatedAt: Date;
}

export const ParentInvitationSchema =
  SchemaFactory.createForClass(ParentInvitation);
ParentInvitationSchema.index({ token: 1 });
ParentInvitationSchema.index({ code: 1 });
ParentInvitationSchema.index({ schoolId: 1, email: 1 });
ParentInvitationSchema.index({ expiresAt: 1 });
