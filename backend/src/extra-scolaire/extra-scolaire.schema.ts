import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type ActiviteExtraScolaireDocument =
  HydratedDocument<ActiviteExtraScolaire>;
export type InscriptionActiviteExtraScolaireDocument =
  HydratedDocument<InscriptionActiviteExtraScolaire>;

export enum CategorieActiviteExtraScolaire {
  SPORT = 'sport',
  LANGUE = 'langue',
  CULTURE = 'culture',
  ART = 'art',
  SCIENCE = 'science',
  RELIGION = 'religion',
  AUTRE = 'autre',
}

export enum StatutActiviteExtraScolaire {
  ACTIVE = 'active',
  SUSPENDUE = 'suspendue',
  ARCHIVEE = 'archivee',
}

export enum StatutInscriptionActivite {
  INSCRIT = 'inscrit',
  LISTE_ATTENTE = 'liste_attente',
  ANNULE = 'annule',
}

export interface CreneauActiviteExtraScolaire {
  jour: string;
  heureDebut: string;
  heureFin: string;
}

@Schema({ timestamps: true, collection: 'activites_extra_scolaires' })
export class ActiviteExtraScolaire {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  nom: string;

  @Prop({
    type: String,
    enum: CategorieActiviteExtraScolaire,
    default: CategorieActiviteExtraScolaire.AUTRE,
    index: true,
  })
  categorie: CategorieActiviteExtraScolaire;

  @Prop({ type: String, default: null, trim: true })
  description: string | null;

  @Prop({ type: String, default: null, trim: true })
  lieu: string | null;

  @Prop({ type: String, default: null, trim: true })
  encadrant: string | null;

  // Compte utilisateur (Role.RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE) affecté par
  // la direction à CETTE activité. Distinct d'`encadrant` (texte libre affiché
  // sur la fiche) : c'est ce champ qui pilote le cloisonnement d'accès dans
  // ActiviteAccessService. Un responsable n'est jamais affecté qu'à une seule
  // activité (contrainte applicative, voir ExtraScolaireService).
  @Prop({ type: Types.ObjectId, default: null, index: true })
  responsableId: Types.ObjectId | null;

  @Prop({ type: [String], default: [] })
  jours: string[];

  // `_id: false` : ce sont de simples value-objects (jour/heures), pas des
  // entités identifiables. Sans ça, Mongoose donne un `_id` à chaque
  // créneau ; relu puis renvoyé tel quel par le formulaire d'édition, ce
  // champ non attendu par CreneauActiviteExtraScolaireDto faisait rejeter
  // la mise à jour (ValidationPipe whitelist : "creneaux.N.property _id
  // should not exist").
  @Prop({
    type: [
      {
        _id: false,
        jour: { type: String, required: true, trim: true },
        heureDebut: { type: String, required: true, trim: true },
        heureFin: { type: String, required: true, trim: true },
      },
    ],
    default: [],
  })
  creneaux: CreneauActiviteExtraScolaire[];

  @Prop({ type: String, default: null, trim: true })
  heureDebut: string | null;

  @Prop({ type: String, default: null, trim: true })
  heureFin: string | null;

  @Prop({ min: 1, max: 500, default: 30 })
  capacite: number;

  @Prop({ min: 0, default: 0 })
  cout: number;

  @Prop({
    type: String,
    enum: StatutActiviteExtraScolaire,
    default: StatutActiviteExtraScolaire.ACTIVE,
    index: true,
  })
  statut: StatutActiviteExtraScolaire;

  @Prop({ required: true })
  createdBy: string;

  @Prop({ type: String, default: null })
  updatedBy: string | null;
}

@Schema({
  timestamps: true,
  collection: 'inscriptions_activites_extra_scolaires',
})
export class InscriptionActiviteExtraScolaire {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  activiteId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, index: true, ref: 'Eleve' })
  eleveId: Types.ObjectId;

  @Prop({
    type: String,
    enum: StatutInscriptionActivite,
    default: StatutInscriptionActivite.INSCRIT,
    index: true,
  })
  statut: StatutInscriptionActivite;

  @Prop({ type: String, default: null, trim: true })
  notes: string | null;

  @Prop({ required: true })
  createdBy: string;

  @Prop({ type: Date, default: null })
  cancelledAt: Date | null;

  @Prop({ type: String, default: null })
  cancelledBy: string | null;
}

export const ActiviteExtraScolaireSchema = SchemaFactory.createForClass(
  ActiviteExtraScolaire,
);
export const InscriptionActiviteExtraScolaireSchema =
  SchemaFactory.createForClass(InscriptionActiviteExtraScolaire);

ActiviteExtraScolaireSchema.index({ ecoleId: 1, statut: 1, nom: 1 });
ActiviteExtraScolaireSchema.index({ ecoleId: 1, nom: 1 }, { unique: true });
// Résolution rapide "quelle activité pour ce responsable" (ActiviteAccessService).
// Un responsable n'a qu'une seule activité active à la fois : partialFilterExpression
// pour ne pas bloquer la réaffectation d'une activité archivée à un nouveau responsable.
ActiviteExtraScolaireSchema.index(
  { ecoleId: 1, responsableId: 1 },
  {
    unique: true,
    partialFilterExpression: { responsableId: { $type: 'objectId' } },
  },
);

InscriptionActiviteExtraScolaireSchema.index({
  ecoleId: 1,
  activiteId: 1,
  statut: 1,
});
InscriptionActiviteExtraScolaireSchema.index(
  { ecoleId: 1, activiteId: 1, eleveId: 1, statut: 1 },
  {
    unique: true,
    partialFilterExpression: {
      statut: {
        $in: [
          StatutInscriptionActivite.INSCRIT,
          StatutInscriptionActivite.LISTE_ATTENTE,
        ],
      },
    },
  },
);
