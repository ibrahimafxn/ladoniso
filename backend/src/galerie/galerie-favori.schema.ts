import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type GalerieFavoriDocument = GalerieFavori & Document;

@Schema({ timestamps: { createdAt: 'createdAt', updatedAt: false } })
export class GalerieFavori {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  photoId: Types.ObjectId;
}

export const GalerieFavoriSchema = SchemaFactory.createForClass(GalerieFavori);
GalerieFavoriSchema.index({ userId: 1, photoId: 1 }, { unique: true });
