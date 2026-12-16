import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  CATEGORIES_TARIFAIRES,
  FORMULES_TARIFAIRES,
  PLANS_PAIEMENT,
  STATUTS_GRILLE_TARIFAIRE,
  TYPES_DEMANDE_FINANCIERS,
} from './tarification.types';
import type {
  CategorieTarifaire,
  FormuleTarifaire,
  PlanPaiement,
  StatutGrilleTarifaire,
  TypeDemandeFinancier,
} from './tarification.types';

export type GrilleTarifaireDocument = HydratedDocument<GrilleTarifaire>;

@Schema({ _id: false })
export class DroitEntreeTarif {
  @Prop({ type: String, required: true, enum: CATEGORIES_TARIFAIRES })
  categorie: CategorieTarifaire;

  @Prop({ type: String, default: null })
  niveauCode: string | null;

  @Prop({ type: String, required: true, enum: TYPES_DEMANDE_FINANCIERS })
  typeDemande: TypeDemandeFinancier;

  @Prop({ required: true, min: 0 })
  montant: number;

  @Prop({ required: true })
  libelle: string;
}

@Schema({ _id: false })
export class EcheanceGrilleTarifaire {
  @Prop({ required: true })
  code: string;

  @Prop({ required: true })
  libelle: string;

  @Prop({ required: true, min: 0 })
  montant: number;

  @Prop({ required: true })
  dateLimite: string;

  @Prop({ type: String, default: null })
  periodeDebut: string | null;

  @Prop({ type: String, default: null })
  periodeFin: string | null;
}

@Schema({ _id: false })
export class ModeScolariteTarif {
  @Prop({ type: String, required: true, enum: PLANS_PAIEMENT })
  planPaiement: PlanPaiement;

  @Prop({ type: [EcheanceGrilleTarifaire], default: [] })
  echeances: EcheanceGrilleTarifaire[];
}

@Schema({ _id: false })
export class ScolariteTarif {
  /** Absent sur les grilles historiques communes à un cycle. */
  @Prop({ type: String, default: null })
  niveauCode?: string | null;

  @Prop({ default: true })
  juinInscription?: boolean;

  @Prop({ type: String, required: true, enum: CATEGORIES_TARIFAIRES })
  categorie: CategorieTarifaire;

  @Prop({ type: String, required: true, enum: FORMULES_TARIFAIRES })
  formule: FormuleTarifaire;

  @Prop({
    type: String,
    required: true,
    enum: ['SEPTEMBRE_JUIN', 'OCTOBRE_JUIN'],
  })
  calendrier: 'SEPTEMBRE_JUIN' | 'OCTOBRE_JUIN';

  @Prop({ type: [ModeScolariteTarif], default: [] })
  modes: ModeScolariteTarif[];
}

@Schema({ _id: false })
export class RemiseFratrieConfig {
  @Prop({ default: true })
  active: boolean;

  @Prop({ default: 2, min: 2 })
  seuilEnfants: number;

  @Prop({
    type: Object,
    default: { MENSUEL: 5000, TRIMESTRIEL: 10000, ANNUEL: 20000 },
  })
  montantParPlan: Record<PlanPaiement, number>;
}

@Schema({ _id: false })
export class PenaliteRetardConfig {
  @Prop({ default: true })
  active: boolean;

  @Prop({ default: 5000, min: 0 })
  montant: number;

  @Prop({ default: '17:30' })
  heureLimite: string;

  @Prop({ default: 20, min: 0 })
  toleranceMinutes: number;
}

@Schema({ _id: false })
export class ReglesTarifaires {
  @Prop({ type: RemiseFratrieConfig, default: () => ({}) })
  remiseFratrie: RemiseFratrieConfig;

  @Prop({ type: PenaliteRetardConfig, default: () => ({}) })
  penaliteRetard: PenaliteRetardConfig;

  @Prop({ default: true })
  droitsEntreeNonRemboursables: boolean;

  @Prop({ default: true })
  scolariteDueMemeAbsence: boolean;
}

@Schema({ _id: false })
export class SourceDocumentTarifaire {
  @Prop({ required: true })
  nom: string;

  @Prop({ required: true })
  version: string;

  @Prop({ type: Date, default: null })
  dateMaj: Date | null;
}

@Schema({ timestamps: true, collection: 'grilles_tarifaires' })
export class GrilleTarifaire {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ required: true, index: true })
  anneeScol: string;

  @Prop({ required: true, min: 1 })
  version: number;

  @Prop({
    type: String,
    required: true,
    enum: STATUTS_GRILLE_TARIFAIRE,
    index: true,
  })
  statut: StatutGrilleTarifaire;

  @Prop({ default: 'XOF' })
  devise: string;

  @Prop({ type: Date, default: null })
  datePublication: Date | null;

  @Prop({ type: Types.ObjectId, default: null })
  publieePar: Types.ObjectId | null;

  @Prop({ type: [DroitEntreeTarif], default: [] })
  droitsEntree: DroitEntreeTarif[];

  @Prop({ type: [ScolariteTarif], default: [] })
  scolarites: ScolariteTarif[];

  @Prop({ type: ReglesTarifaires, default: () => ({}) })
  regles: ReglesTarifaires;

  @Prop({ type: SourceDocumentTarifaire, required: true })
  sourceDocument: SourceDocumentTarifaire;
}

export const GrilleTarifaireSchema =
  SchemaFactory.createForClass(GrilleTarifaire);

GrilleTarifaireSchema.index(
  { ecoleId: 1, anneeScol: 1, version: 1 },
  { unique: true },
);
GrilleTarifaireSchema.index(
  { ecoleId: 1, anneeScol: 1, statut: 1 },
  {
    unique: true,
    partialFilterExpression: { statut: 'PUBLIEE' },
  },
);
