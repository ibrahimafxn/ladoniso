import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type GaleriePhotoDocument = GaleriePhoto & Document;

@Schema({ timestamps: true, collection: 'galerie_photos' })
export class GaleriePhoto {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, default: null })
  sectionId: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, default: null, index: true })
  eleveId: Types.ObjectId | null;

  @Prop({ required: true })
  album: string; // nom de l'album / événement

  @Prop({ required: true })
  minioPath: string;

  @Prop({ type: String, enum: ['photo', 'video'], default: 'photo' })
  type: 'photo' | 'video';

  @Prop({ type: String, default: null })
  mimeType: string | null;

  @Prop({ type: String, default: null })
  thumbnailPath: string | null;

  @Prop({ type: String, default: null })
  legende: string | null;

  @Prop({ required: true })
  uploadedBy: string; // userId
}

export const GaleriePhotoSchema = SchemaFactory.createForClass(GaleriePhoto);
GaleriePhotoSchema.index({ ecoleId: 1, album: 1 });
GaleriePhotoSchema.index({ ecoleId: 1, sectionId: 1 });
