import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

@Schema({ versionKey: false })
export class TransfertClasse {
  @Prop({ type: Types.ObjectId, required: true }) ecoleId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) eleveId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) sourceId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) destinationId: Types.ObjectId;
  @Prop({ required: true }) source: string;
  @Prop({ required: true }) destination: string;
  @Prop({ required: true }) anneeScol: string;
  @Prop({ required: true }) auteurId: string;
  @Prop({ required: true }) auteur: string;
  @Prop({ maxlength: 250 }) motif?: string;
  @Prop({ default: Date.now }) date: Date;
}

export const TransfertClasseSchema =
  SchemaFactory.createForClass(TransfertClasse);
TransfertClasseSchema.index({ ecoleId: 1, eleveId: 1, date: -1, _id: -1 });
