import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type EvaluationDocument = HydratedDocument<Evaluation>;

/** Trimestres scolaires CI : système trimestriel officiel MENA-CI. */
export enum Trimestre {
  T1 = 'T1',
  T2 = 'T2',
  T3 = 'T3',
}

/** Types d'évaluation reconnus en CI (primaire/secondaire). */
export enum TypeEvaluation {
  INTERROGATION = 'interrogation', // note de classe rapide
  DEVOIR = 'devoir', // devoir surveillé
  COMPOSITION = 'composition', // examen trimestriel (gros coefficient)
  PARTICIPATION = 'participation',
  EXERCICE = 'exercice',
  EXAMEN = 'examen',
  EXAMEN_BLANC = 'examen_blanc', // simulation CEPE/BEPC/BAC
}

@Schema({ timestamps: true, collection: 'evaluations' })
export class Evaluation {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  eleveId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  sectionId: Types.ObjectId;

  /** Matière (Mathématiques, Français, Histoire-Géo, etc.). Libre — un référentiel
   *  matières CI par cycle sera ajouté plus tard pour valider/normaliser. */
  @Prop({ required: true, trim: true })
  matiere: string;

  @Prop({
    required: true,
    enum: TypeEvaluation,
    default: TypeEvaluation.DEVOIR,
  })
  type: TypeEvaluation;

  /** Note obtenue (sur `bareme`). Stockée en number pour permettre des notes décimales (12.5). */
  @Prop({ required: true, min: 0 })
  note: number;

  /** Barème — 20 par défaut (système CI). Permet d'accepter aussi /10 pour le primaire. */
  @Prop({ required: true, default: 20, min: 1 })
  bareme: number;

  /** Coefficient de la matière. Par défaut 1 ; composition trimestrielle souvent coef 2-3. */
  @Prop({ required: true, default: 1, min: 0 })
  coefficient: number;

  @Prop({ required: true, enum: Trimestre })
  trimestre: Trimestre;

  @Prop({ required: true })
  anneeScol: string; // "2025-2026"

  @Prop({ type: Date, required: true, default: () => new Date() })
  dateEval: Date;

  @Prop({ type: String, default: null })
  commentaire: string | null;

  /** ID de l'enseignant qui a saisi la note (audit). */
  @Prop({ type: Types.ObjectId, required: true })
  saisiPar: Types.ObjectId;
}

export const EvaluationSchema = SchemaFactory.createForClass(Evaluation);

// Index composites pour les requêtes principales
EvaluationSchema.index({ ecoleId: 1, eleveId: 1, anneeScol: 1, trimestre: 1 });
EvaluationSchema.index({
  ecoleId: 1,
  sectionId: 1,
  anneeScol: 1,
  trimestre: 1,
});
EvaluationSchema.index({ ecoleId: 1, sectionId: 1, matiere: 1, trimestre: 1 });
