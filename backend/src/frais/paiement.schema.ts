import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { MOYENS_PAIEMENT_FINANCIERS } from './tarification.types';
import type { MoyenPaiementFinancier } from './tarification.types';

export type PaiementDocument = HydratedDocument<Paiement>;

export type ModePaiement = MoyenPaiementFinancier;
export type CanalPaiement =
  | 'GUICHET'
  | 'PORTAIL_PARENT'
  | 'IMPORT'
  | 'WEBHOOK_PROVIDER';
export type StatutPaiement = 'CONFIRME' | 'EN_ATTENTE_VALIDATION' | 'ANNULE';

@Schema({ _id: false })
export class PreuvePaiement {
  @Prop({ required: true })
  cheminObjet: string;

  @Prop({ required: true })
  mimeType: string;

  @Prop({ type: String, default: null })
  nomOriginal: string | null;
}

@Schema({ _id: false })
export class AnnulationPaiement {
  @Prop({ required: true })
  motif: string;

  @Prop({ required: true })
  par: string;

  @Prop({ type: Date, default: Date.now })
  date: Date;
}

@Schema({
  timestamps: { createdAt: 'date', updatedAt: false },
  collection: 'paiements',
})
export class Paiement {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Frais', index: true })
  fraisId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  eleveId: Types.ObjectId;

  @Prop({ required: true, min: 1 })
  montant: number;

  @Prop({
    type: String,
    required: true,
    enum: MOYENS_PAIEMENT_FINANCIERS,
  })
  modePaiement: ModePaiement;

  @Prop({ type: String, default: null })
  reference: string | null;

  @Prop({ type: Types.ObjectId, default: null, index: true })
  foyerId: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, default: null, index: true })
  engagementId: Types.ObjectId | null;

  @Prop({
    type: String,
    required: true,
    enum: ['GUICHET', 'PORTAIL_PARENT', 'IMPORT', 'WEBHOOK_PROVIDER'],
    default: 'GUICHET',
  })
  canal: CanalPaiement;

  @Prop({ type: String, default: null })
  provider: string | null;

  @Prop({ type: String, default: null })
  providerTransactionId: string | null;

  @Prop({ type: PreuvePaiement, default: null })
  preuveObjet: PreuvePaiement | null;

  @Prop({
    type: String,
    required: true,
    enum: ['CONFIRME', 'EN_ATTENTE_VALIDATION', 'ANNULE'],
    default: 'CONFIRME',
  })
  statut: StatutPaiement;

  @Prop({ type: AnnulationPaiement, default: null })
  annulation: AnnulationPaiement | null;

  @Prop({ required: true })
  saisiPar: string; // userId

  @Prop({ required: true })
  numeroRecu: string; // REC-2026-00001

  date: Date;
}

export const PaiementSchema = SchemaFactory.createForClass(Paiement);
PaiementSchema.index({ ecoleId: 1, date: -1 });
// Unicité par école, pas globale : le compteur qui génère numeroRecu est
// scopé par ecoleId (multi-tenant), donc deux écoles émettent chacune un
// "REC-2026-00001" indépendant. Un index unique global sur numeroRecu seul
// faisait échouer le paiement de la 2e école à recevoir son 1er reçu de
// l'année (voir migration migrate-numerorecu-index.ts).
PaiementSchema.index({ ecoleId: 1, numeroRecu: 1 }, { unique: true });
