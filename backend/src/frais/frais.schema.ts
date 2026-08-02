import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type FraisDocument = HydratedDocument<Frais>;

export type TypeFrais =
  | 'INSCRIPTION'
  | 'MENSUALITE'
  | 'SORTIE'
  | 'MATERIEL'
  | 'CANTINE'
  | 'AUTRE';
export type StatutFrais = 'IMPAYE' | 'PARTIEL' | 'SOLDE';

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
