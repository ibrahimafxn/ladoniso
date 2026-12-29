import { CATEGORIES_SCOLARITE, type CategorieScolarite as CategorieCommune } from '../common/niveaux-scolaires';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type ReinscriptionDocument = HydratedDocument<Reinscription>;

export type ReinscriptionParcours = 'creche' | 'maternelle-elementaire';
export type ReinscriptionStatut = 'soumise' | 'validee' | 'rejetee';

/**
 * Catégorie tarifaire et calendaire, dérivée du niveau demandé.
 *
 * Le `parcours` du formulaire n'en distingue que deux, alors que la grille
 * tarifaire et le calendrier en séparent trois : la crèche court de
 * septembre à juin (10 mois, premier trimestre de 4 mois) quand la
 * maternelle et l'élémentaire courent d'octobre à juin (9 mois), avec des
 * tarifs et des horaires de demi-journée distincts. Cf. ADR-018.
 */
export type ReinscriptionCategorie = CategorieCommune;

@Schema({ timestamps: true, collection: 'reinscriptions' })
export class Reinscription {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ required: true, default: '2026-2027', index: true })
  anneeScol: string;

  @Prop({
    required: true,
    enum: ['creche', 'maternelle-elementaire'],
    index: true,
  })
  parcours: ReinscriptionParcours;

  /**
   * Dérivée du niveau demandé, donc jamais fournie par le client.
   * Optionnelle : les dossiers antérieurs à EPIC-INS ne la portent pas.
   */
  @Prop({
    type: String,
    enum: CATEGORIES_SCOLARITE,
    default: null,
    index: true,
  })
  categorie: ReinscriptionCategorie | null;

  @Prop({ required: true })
  niveauDemande: string;

  @Prop({ required: true, trim: true, index: true })
  enfantNomComplet: string;

  @Prop({ type: String, default: null, index: true })
  parentContactNom: string | null;

  @Prop({ type: String, default: null })
  parentContactTelephone: string | null;

  @Prop({ type: String, default: null })
  parentContactEmail: string | null;

  @Prop({ required: true })
  donneesChiffrees: string;

  @Prop({
    type: String,
    enum: ['soumise', 'validee', 'rejetee'],
    default: 'soumise',
    index: true,
  })
  statut: ReinscriptionStatut;

  /** Date de la décision administrative (validation OU rejet). */
  @Prop({ type: Date, default: null })
  valideeAt: Date | null;

  /** Identifiant (email) de l'admin/directeur ayant tranché le dossier. */
  @Prop({ type: String, default: null })
  valideePar: string | null;

  /** Motif communiqué en cas de rejet du dossier. */
  @Prop({ type: String, default: null })
  motifRejet: string | null;

  /** Élève rattaché au dossier lors de la validation (traçabilité). */
  @Prop({ type: Types.ObjectId, default: null })
  eleveId: Types.ObjectId | null;

  /** Section dans laquelle l'élève a été affecté automatiquement. */
  @Prop({ type: Types.ObjectId, default: null })
  sectionAffecteeId: Types.ObjectId | null;
}

export const ReinscriptionSchema = SchemaFactory.createForClass(Reinscription);
ReinscriptionSchema.index({
  ecoleId: 1,
  anneeScol: 1,
  parcours: 1,
  createdAt: -1,
});
