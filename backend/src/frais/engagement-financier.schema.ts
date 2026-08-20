import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  CATEGORIES_TARIFAIRES,
  FORMULES_TARIFAIRES,
  MOYENS_PAIEMENT_FINANCIERS,
  PLANS_PAIEMENT,
  STATUTS_ENGAGEMENT_FINANCIER,
  TYPES_DEMANDE_FINANCIERS,
} from './tarification.types';
import type {
  CategorieTarifaire,
  FormuleTarifaire,
  MoyenPaiementFinancier,
  PlanPaiement,
  StatutEngagementFinancier,
  TypeDemandeFinancier,
} from './tarification.types';

export type EngagementFinancierDocument = HydratedDocument<EngagementFinancier>;

@Schema({ _id: false })
export class RemiseEngagement {
  @Prop({ type: String, required: true, enum: ['FRATRIE'] })
  type: 'FRATRIE';

  @Prop({ required: true, min: 0 })
  montant: number;

  @Prop({ required: true })
  justification: string;
}

@Schema({ _id: false })
export class LigneEcheancierEngagement {
  @Prop({ required: true })
  code: string;

  @Prop({
    type: String,
    required: true,
    enum: ['INSCRIPTION', 'MENSUALITE', 'PENALITE', 'AUTRE'],
  })
  typeFrais: 'INSCRIPTION' | 'MENSUALITE' | 'PENALITE' | 'AUTRE';

  @Prop({ required: true })
  libelle: string;

  @Prop({ required: true, min: 0 })
  montantBrut: number;

  @Prop({ type: [RemiseEngagement], default: [] })
  remises: RemiseEngagement[];

  @Prop({ required: true, min: 0 })
  montantNet: number;

  @Prop({ type: Date, default: null })
  dateEcheance: Date | null;

  @Prop({ type: Date, default: null })
  periodeDebut: Date | null;

  @Prop({ type: Date, default: null })
  periodeFin: Date | null;

  @Prop({ default: true })
  genererFrais: boolean;

  @Prop({ type: Types.ObjectId, default: null })
  fraisId: Types.ObjectId | null;
}

@Schema({ _id: false })
export class SignatureEngagement {
  @Prop({ type: Types.ObjectId, required: true })
  signePar: Types.ObjectId;

  @Prop({ type: String, default: null })
  signataireNom: string | null;

  @Prop({ type: Date, default: Date.now })
  signeLe: Date;
}

@Schema({ timestamps: true, collection: 'engagements_financiers' })
export class EngagementFinancier {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ required: true, index: true })
  anneeScol: string;

  @Prop({ type: Types.ObjectId, default: null, index: true })
  dossierId: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  eleveId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, default: null, index: true })
  foyerId: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, required: true })
  grilleTarifaireId: Types.ObjectId;

  @Prop({ required: true, min: 1 })
  grilleVersion: number;

  @Prop({ type: String, required: true, enum: TYPES_DEMANDE_FINANCIERS })
  typeDemande: TypeDemandeFinancier;

  @Prop({ required: true })
  niveauCode: string;

  @Prop({ type: String, required: true, enum: CATEGORIES_TARIFAIRES })
  categorie: CategorieTarifaire;

  @Prop({ type: String, required: true, enum: FORMULES_TARIFAIRES })
  formule: FormuleTarifaire;

  @Prop({ type: String, required: true, enum: PLANS_PAIEMENT })
  planPaiement: PlanPaiement;

  @Prop({
    type: String,
    enum: MOYENS_PAIEMENT_FINANCIERS,
    default: null,
  })
  moyenPaiementPrefere: MoyenPaiementFinancier | null;

  @Prop({ type: Types.ObjectId, default: null })
  payeurPrincipalId: Types.ObjectId | null;

  @Prop({ type: [LigneEcheancierEngagement], default: [] })
  echeancier: LigneEcheancierEngagement[];

  @Prop({ required: true, min: 0 })
  totalBrut: number;

  @Prop({ required: true, min: 0 })
  totalRemises: number;

  @Prop({ required: true, min: 0 })
  totalNet: number;

  @Prop({ type: SignatureEngagement, required: true })
  signature: SignatureEngagement;

  @Prop({
    type: String,
    required: true,
    enum: STATUTS_ENGAGEMENT_FINANCIER,
    default: 'GENERE',
    index: true,
  })
  statut: StatutEngagementFinancier;
}

export const EngagementFinancierSchema =
  SchemaFactory.createForClass(EngagementFinancier);

EngagementFinancierSchema.index(
  { ecoleId: 1, dossierId: 1, anneeScol: 1 },
  {
    unique: true,
    partialFilterExpression: { dossierId: { $type: 'objectId' } },
  },
);
EngagementFinancierSchema.index({ ecoleId: 1, foyerId: 1, anneeScol: 1 });
EngagementFinancierSchema.index({ ecoleId: 1, eleveId: 1, anneeScol: 1 });
