import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';

export type AcquisDocument = Acquis & Document;

export enum NiveauMaitrise {
  NON_EVALUE = 'non_evalue',
  EN_COURS = 'en_cours',
  ACQUIS = 'acquis',
}

@Schema({ timestamps: true, collection: 'acquis' })
export class Acquis {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, required: true, index: true })
  eleveId: Types.ObjectId;

  @Prop({ required: true })
  competence: string; // ex: "Reconnaît les lettres de l'alphabet"

  @Prop({ type: String, default: null })
  domaine: string | null; // ex: "Langage", "Mathématiques", "Motricité"

  @Prop({ required: true, enum: NiveauMaitrise })
  niveau: NiveauMaitrise;

  @Prop({ type: String, default: null })
  commentaire: string | null;

  @Prop({ required: true })
  saisiPar: string; // userId

  @Prop({ required: true })
  periode: string; // ex: "2026-2027-T1" ; anciennes clés conservées en lecture
}

export const AcquisSchema = SchemaFactory.createForClass(Acquis);
AcquisSchema.index({ ecoleId: 1, eleveId: 1, periode: 1 });
AcquisSchema.index({ ecoleId: 1, periode: 1, niveau: 1 });
AcquisSchema.index({ eleveId: 1, competence: 1, periode: 1 }, { unique: true });
