import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { SessionPresence } from './presence.schema';

export type AbsenceJustificationDocument = AbsenceJustification & Document;

export enum StatutAbsenceJustification {
  EN_ATTENTE = 'en_attente',
  ACCEPTEE = 'acceptee',
  REJETEE = 'rejetee',
}

@Schema({ _id: false })
export class JustificationPiece {
  @Prop({ type: String, required: true })
  objectPath: string;

  @Prop({ type: String, required: true })
  originalName: string;

  @Prop({ type: String, required: true })
  mimeType: string;

  @Prop({ type: Number, required: true })
  size: number;
}

@Schema({ timestamps: true, collection: 'absence_justifications' })
export class AbsenceJustification {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  eleveId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  parentId: Types.ObjectId;

  @Prop({ required: true, index: true })
  date: Date;

  @Prop({
    type: String,
    required: true,
    enum: SessionPresence,
    default: SessionPresence.MATIN,
  })
  session: SessionPresence;

  @Prop({
    type: String,
    required: true,
    enum: StatutAbsenceJustification,
    default: StatutAbsenceJustification.EN_ATTENTE,
    index: true,
  })
  statut: StatutAbsenceJustification;

  @Prop({ type: String, default: null })
  note: string | null;

  @Prop({ type: JustificationPiece, default: null })
  piece: JustificationPiece | null;

  @Prop({ type: String, default: null })
  decisionNote: string | null;

  @Prop({ type: Types.ObjectId, default: null })
  decidedBy: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  decidedAt: Date | null;
}

export const AbsenceJustificationSchema =
  SchemaFactory.createForClass(AbsenceJustification);

AbsenceJustificationSchema.index({ ecoleId: 1, statut: 1, date: -1 });
AbsenceJustificationSchema.index(
  { ecoleId: 1, eleveId: 1, date: 1, session: 1 },
  { unique: true },
);
