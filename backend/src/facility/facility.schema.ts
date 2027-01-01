import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type FacilityDocument = HydratedDocument<Facility>;

export enum TypeLocal {
  SALLE_CLASSE = 'salle_classe',
  BUREAU = 'bureau',
  CANTINE = 'cantine',
  INFIRMERIE = 'infirmerie',
  SALLE_REPOS = 'salle_repos',
  BLOC_SANITAIRE = 'bloc_sanitaire',
  COUR = 'cour',
  BIBLIOTHEQUE = 'bibliotheque',
  SALLE_SPORT = 'salle_sport',
  AUTRE = 'autre',
}

export enum EtatLocal {
  BON = 'bon',
  ACCEPTABLE = 'acceptable',
  DEGRADE = 'degrade',
}

export enum SousTypeLocal {
  DUR = 'dur',
  SEMI_DUR = 'semi_dur',
  PREFABRIQUE = 'prefabrique',
}

export enum UsageLocal {
  PEDAGOGIQUE = 'pedagogique',
  ADMINISTRATIF = 'administratif',
  SANITAIRE = 'sanitaire',
  AUTRE = 'autre',
}

export enum NiveauUrgenceInfrastructure {
  NORMAL = 'normal',
  A_SURVEILLER = 'a_surveiller',
  URGENT = 'urgent',
  CRITIQUE = 'critique',
}

@Schema({ _id: false })
export class EquipementLocal {
  @Prop({ required: true, trim: true })
  nom: string;

  @Prop({ required: true, min: 1, default: 1 })
  quantite: number;

  @Prop({ required: true, enum: EtatLocal, default: EtatLocal.BON })
  etat: EtatLocal;
}

@Schema({ timestamps: true, collection: 'facilities' })
export class Facility {
  @Prop({ type: String, default: null })
  classeCle: string | null;

  @Prop({ type: Boolean, default: false })
  aCompleter: boolean;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  nom: string;

  @Prop({ required: true, enum: TypeLocal })
  type: TypeLocal;

  @Prop({ type: String, enum: SousTypeLocal, default: SousTypeLocal.DUR })
  sousType: SousTypeLocal;

  @Prop({ type: String, enum: UsageLocal, default: UsageLocal.AUTRE })
  usage: UsageLocal;

  @Prop({ type: Number, default: null })
  superficie: number | null; // m²

  @Prop({ type: Number, default: null })
  capacite: number | null; // nb de personnes

  @Prop({ required: true, enum: EtatLocal, default: EtatLocal.BON })
  etat: EtatLocal;

  @Prop({ type: [String], default: [] })
  equipements: string[]; // ex: ["tableau noir", "ventilateur", "éclairage"]

  @Prop({ type: [EquipementLocal], default: [] })
  equipementsDetails: EquipementLocal[];

  @Prop({ type: String, default: null, trim: true })
  site: string | null;

  @Prop({ type: String, default: null, trim: true })
  commentaires: string | null;

  @Prop({ type: Boolean, default: false, index: true })
  besoinUrgent: boolean;

  @Prop({
    type: String,
    enum: NiveauUrgenceInfrastructure,
    default: NiveauUrgenceInfrastructure.NORMAL,
    index: true,
  })
  niveauUrgence: NiveauUrgenceInfrastructure;

  @Prop({ type: [String], default: [] })
  photosJustificatives: string[];

  @Prop({ default: true })
  actif: boolean;
}

export const FacilitySchema = SchemaFactory.createForClass(Facility);
FacilitySchema.index({ ecoleId: 1, type: 1 });

FacilitySchema.index(
  { ecoleId: 1, classeCle: 1 },
  {
    unique: true,
    partialFilterExpression: { actif: true, classeCle: { $type: 'string' } },
  },
);
