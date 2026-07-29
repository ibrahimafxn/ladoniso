import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type GalerieVisiteDocument = GalerieVisite & Document;

@Schema({ timestamps: false })
export class GalerieVisite {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: Date, required: true })
  lastVisitAt: Date;
}

export const GalerieVisiteSchema = SchemaFactory.createForClass(GalerieVisite);
GalerieVisiteSchema.index({ ecoleId: 1, userId: 1 }, { unique: true });
