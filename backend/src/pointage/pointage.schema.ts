import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type PointageDocument = Pointage & Document;

@Schema({ timestamps: true, collection: 'pointages' })
export class Pointage {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  eleveId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, default: null })
  sectionId: Types.ObjectId | null;

  @Prop({ required: true })
  date: string; // YYYY-MM-DD

  @Prop({ type: String, default: null })
  heureArrivee: string | null; // HH:MM

  @Prop({ type: String, default: null })
  heureDepart: string | null; // HH:MM

  @Prop({ type: String, select: false }) arriveePar?: string;
  @Prop({ type: String, select: false }) departPar?: string;
  @Prop({ type: Date }) arriveeSaisieLe?: Date;
  @Prop({ type: Date }) arriveeRecueLe?: Date;
  @Prop({ type: Date }) departSaisieLe?: Date;
  @Prop({ type: Date }) departRecueLe?: Date;
}

export const PointageSchema = SchemaFactory.createForClass(Pointage);

PointageSchema.index({ ecoleId: 1, sectionId: 1, date: -1, heureArrivee: 1 });
PointageSchema.index({ ecoleId: 1, date: 1 });
PointageSchema.index({ ecoleId: 1, date: 1, heureArrivee: 1, heureDepart: 1 });
PointageSchema.index({ ecoleId: 1, eleveId: 1, date: 1 }, { unique: true });
