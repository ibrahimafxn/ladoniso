import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type DemandeDsarDocument = HydratedDocument<DemandeDsar>;

/** Type de demande d'exercice de droit (loi n°2013-450 / RGPD). */
export type TypeDemandeDsar =
  | 'RECTIFICATION'
  | 'OPPOSITION'
  | 'EFFACEMENT'
  | 'ACCES';

export type StatutDemandeDsar = 'EN_ATTENTE' | 'TRAITEE' | 'REFUSEE';

/**
 * Demande d'exercice de droit (DSAR) entrant dans la file de traitement du
 * DPO, avec échéance légale (< 30 j). Trace l'instruction d'une demande de
 * rectification / opposition / effacement / accès — US-SEC-04.
 */
@Schema({ timestamps: true, collection: 'demandes_dsar' })
export class DemandeDsar {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({
    required: true,
    enum: ['RECTIFICATION', 'OPPOSITION', 'EFFACEMENT', 'ACCES'],
  })
  type: TypeDemandeDsar;

  @Prop({ required: true })
  eleveId: string;

  @Prop({ required: true })
  demandeurUserId: string;

  /** Objet de la demande : champ visé (rectification) ou module (opposition). */
  @Prop({ default: '' })
  objet: string;

  /** Détail libre (valeur souhaitée pour une rectification, etc.). */
  @Prop({ default: '' })
  detail: string;

  @Prop({ default: '' })
  motif: string;

  @Prop({
    required: true,
    enum: ['EN_ATTENTE', 'TRAITEE', 'REFUSEE'],
    default: 'EN_ATTENTE',
    index: true,
  })
  statut: StatutDemandeDsar;

  /** Échéance légale de traitement (création + 30 j). */
  @Prop({ required: true })
  echeanceLegale: Date;

  @Prop({ type: String, default: null })
  traiteePar: string | null;

  @Prop({ type: Date, default: null })
  traiteeLe: Date | null;

  @Prop({ default: '' })
  reponse: string;
}

export const DemandeDsarSchema = SchemaFactory.createForClass(DemandeDsar);
DemandeDsarSchema.index({ ecoleId: 1, statut: 1, echeanceLegale: 1 });
