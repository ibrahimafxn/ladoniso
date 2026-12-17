import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type CantineRepasDocument = HydratedDocument<CantineRepas>;

export enum EtatRepas {
  MANGE = 'mange',
  PARTIEL = 'partiel',
  NON_MANGE = 'non_mange',
  ABSENT = 'absent',
}

/**
 * Saisie journalière, par élève, de l'état du repas pris à la cantine.
 * Distinct de `CantineMenu` (planification des menus) : une ligne par
 * (école, élève, date), renseignée par le gestionnaire cantine.
 */
@Schema({ timestamps: true, collection: 'cantine_repas' })
export class CantineRepas {
  @Prop({ default: 0 }) revision: number;

  @Prop({
    type: [
      {
        _id: false,
        at: Date,
        actor: String,
        before: String,
        after: String,
        noteBefore: String,
        noteAfter: String,
      },
    ],
    select: false,
    default: [],
  })
  changes: {
    at: Date;
    actor: string;
    before: EtatRepas | null;
    after: EtatRepas;
    noteBefore: string | null;
    noteAfter: string | null;
  }[];

  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  eleveId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, default: null })
  sectionId: Types.ObjectId | null;

  @Prop({ required: true })
  date: string; // YYYY-MM-DD

  @Prop({ type: String, enum: EtatRepas, required: true })
  etat: EtatRepas;

  @Prop({ type: String, default: null, trim: true })
  notes: string | null;

  @Prop({ type: String, default: null })
  saisiParId: string | null;

  @Prop({ type: String, default: null })
  saisiParEmail: string | null;
}

export const CantineRepasSchema = SchemaFactory.createForClass(CantineRepas);

CantineRepasSchema.index({ ecoleId: 1, date: 1 });
CantineRepasSchema.index({ ecoleId: 1, eleveId: 1, date: 1 }, { unique: true });
