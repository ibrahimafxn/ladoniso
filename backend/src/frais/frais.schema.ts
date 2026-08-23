import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { PLANS_PAIEMENT, SOURCES_FRAIS } from './tarification.types';
import type { PlanPaiement, SourceFrais } from './tarification.types';

export type FraisDocument = HydratedDocument<Frais>;

export type TypeFrais =
  | 'INSCRIPTION'
  | 'MENSUALITE'
  | 'PENALITE'
  | 'SORTIE'
  | 'MATERIEL'
  | 'CANTINE'
  | 'AUTRE';
export type StatutFrais = 'IMPAYE' | 'PARTIEL' | 'SOLDE';

@Schema({ _id: false })
export class RemiseFrais {
  @Prop({ required: true, enum: ['FRATRIE'] })
  type: 'FRATRIE';

  @Prop({ required: true, min: 0 })
  montant: number;

  @Prop({ required: true })
  justification: string;
}

@Schema({ timestamps: true, collection: 'frais' })
export class Frais {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  eleveId: Types.ObjectId;

  @Prop({ required: true })
  libelle: string;

  @Prop({
    required: true,
    enum: [
      'INSCRIPTION',
      'MENSUALITE',
      'PENALITE',
      'SORTIE',
      'MATERIEL',
      'CANTINE',
      'AUTRE',
    ],
  })
  type: TypeFrais;

  @Prop({ required: true, min: 0 })
  montantDu: number;

  @Prop({ default: 0, min: 0 })
  montantPaye: number;

  @Prop({
    required: true,
    enum: ['IMPAYE', 'PARTIEL', 'SOLDE'],
    default: 'IMPAYE',
    index: true,
  })
  statut: StatutFrais;

  @Prop({ required: true })
  anneeScol: string; // ex: "2025-2026"

  @Prop({ type: Date, default: null })
  dateEcheance: Date | null;

  @Prop({ type: Types.ObjectId, default: null, index: true })
  engagementId: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, default: null, index: true })
  dossierId: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, default: null, index: true })
  foyerId: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, default: null })
  grilleTarifaireId: Types.ObjectId | null;

  @Prop({ type: String, default: null, index: true })
  echeanceCode: string | null;

  @Prop({ type: String, enum: PLANS_PAIEMENT, default: null })
  planPaiement: PlanPaiement | null;

  /** Crédit d'un ancien plan appliqué à ce frais, sans faux Paiement. */
  @Prop({ default: 0, min: 0 })
  creditReprise: number;

  /** Ancienne ligne neutralisée lors d'un changement de plan. */
  @Prop({ type: Date, default: null })
  cloturePlanLe: Date | null;

  @Prop({ type: String, default: null })
  cloturePlanMotif: string | null;

  @Prop({ type: [RemiseFrais], default: [] })
  remisesAppliquees: RemiseFrais[];

  @Prop({
    type: String,
    required: true,
    enum: SOURCES_FRAIS,
    default: 'MANUEL',
  })
  source: SourceFrais;

  @Prop({ type: Date, default: null })
  periodeDebut: Date | null;

  @Prop({ type: Date, default: null })
  periodeFin: Date | null;

  /**
   * Verrou anti-double-paiement : posé atomiquement (via une transaction
   * Mongo, `findOneAndUpdate` conditionné sur `null`) à l'ID de la
   * transaction Mobile Money `pending` qui cible ce frais, puis relâché dès
   * qu'elle atteint un état terminal (succès, échec, annulation). Empêche
   * deux paiements concurrents sur le même frais — cf. PaiementsMobileService.
   */
  @Prop({ type: Types.ObjectId, default: null, index: true })
  verrouPaiementId: Types.ObjectId | null;
}

export const FraisSchema = SchemaFactory.createForClass(Frais);
FraisSchema.index({ ecoleId: 1, anneeScol: 1, statut: 1 });
FraisSchema.index({ ecoleId: 1, eleveId: 1 });
FraisSchema.index(
  { ecoleId: 1, engagementId: 1, echeanceCode: 1 },
  {
    unique: true,
    partialFilterExpression: {
      engagementId: { $type: 'objectId' },
      echeanceCode: { $type: 'string' },
    },
  },
);
FraisSchema.index({ ecoleId: 1, foyerId: 1, anneeScol: 1, statut: 1 });
FraisSchema.index({ ecoleId: 1, dateEcheance: 1, statut: 1 });
