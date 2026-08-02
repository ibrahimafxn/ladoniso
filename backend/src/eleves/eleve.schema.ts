import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type EleveDocument = Eleve & Document;

@Schema({ _id: false })
export class SanteSubdoc {
  @Prop({ type: String, default: null })
  allergies: string | null; // chiffré AES-256

  @Prop({ type: String, default: null })
  pathologies: string | null; // chiffré AES-256

  @Prop({ type: String, default: null })
  traitements: string | null; // chiffré AES-256

  @Prop({ type: String, default: null })
  medecinContact: string | null; // chiffré AES-256

  @Prop({ type: Date, default: null })
  updatedAt: Date | null;
}

@Schema({ _id: false })
export class SanteDemandeParentSubdoc {
  @Prop({ type: String, default: null })
  allergies: string | null; // chiffré AES-256

  @Prop({ type: String, default: null })
  pathologies: string | null; // chiffré AES-256

  @Prop({ type: String, default: null })
  traitements: string | null; // chiffré AES-256

  @Prop({ type: String, default: null })
  medecinContact: string | null; // chiffré AES-256

  @Prop({ type: Types.ObjectId, required: true })
  submittedBy: Types.ObjectId;

  @Prop({ type: Date, default: Date.now })
  submittedAt: Date;

  @Prop({ type: String, enum: ['en_attente'], default: 'en_attente' })
  statut: 'en_attente';
}

export enum TypeResponsable {
  PERE = 'pere',
  MERE = 'mere',
  TUTEUR = 'tuteur',
}

@Schema({ _id: true })
export class PersonneAutoriseeRetrait {
  @Prop({ required: true, trim: true })
  prenom: string;

  @Prop({ required: true, trim: true })
  nom: string;

  @Prop({ type: String, default: null })
  telephone: string | null;

  @Prop({ required: true, trim: true })
  lienAvecEnfant: string; // "nourrice", "grand-mère", "chauffeur"…

  @Prop({ type: String, default: null })
  photoMinioPath: string | null;
}

@Schema({ _id: true })
export class ResponsableLegalSubdoc {
  // Identifiant stable de ce responsable, indépendant de sa position dans
  // le tableau : `_id: false` obligeait à référencer un responsable par
  // index, ce qui devenait invalide dès qu'un autre responsable était
  // ajouté/supprimé entre le chargement de la fiche et l'action (front) ou
  // par un autre utilisateur (concurrence). Auto-généré par Mongoose.
  _id?: Types.ObjectId;

  @Prop({ required: true, enum: TypeResponsable })
  type: TypeResponsable;

  @Prop({ required: true, trim: true })
  prenom: string;

  @Prop({ required: true, trim: true })
  nom: string;

  @Prop({ type: String, default: null })
  telephone: string | null;

  @Prop({ type: String, default: null })
  email: string | null;

  @Prop({ type: String, default: null })
  adresse: string | null;

  @Prop({ type: String, default: null })
  situationFamiliale: string | null; // chiffré AES-256

  @Prop({ default: false })
  autoriteParentale: boolean;

  // Compte utilisateur lié à ce responsable (un seul par responsable).
  @Prop({ type: Types.ObjectId, default: null })
  userId: Types.ObjectId | null;
}

/**
 * Marqueurs d'inclusion et de vulnérabilité — alimentent le tableau de
 * bord national de l'inclusion (engagements CI / UNESCO). Volontairement
 * catégoriels et NON chiffrés : seuls des comptages agrégés et anonymes
 * sont exposés au niveau national. Le détail médical reste, lui, dans
 * SanteSubdoc (chiffré AES-256).
 */
@Schema({ _id: false })
export class VulnerabiliteSubdoc {
  @Prop({ default: false })
  situationHandicap: boolean;

  @Prop({
    type: String,
    enum: [
      'moteur',
      'visuel',
      'auditif',
      'intellectuel',
      'langage',
      'multiple',
      'autre',
    ],
    default: null,
  })
  typeHandicap: string | null;

  /** L'élève nécessite des aménagements pédagogiques particuliers (PAI). */
  @Prop({ default: false })
  amenagementRequis: boolean;

  /** Orphelin : 'non', 'partiel' (un parent) ou 'total' (deux parents). */
  @Prop({ type: String, enum: ['non', 'partiel', 'total'], default: 'non' })
  orphelin: string;

  /** Enfant déplacé interne (zones affectées par l'insécurité). */
  @Prop({ default: false })
  deplaceInterne: boolean;

  /** Enfant réfugié. */
  @Prop({ default: false })
  enfantRefugie: boolean;

  /** Niveau de risque de décrochage scolaire. */
  @Prop({
    type: String,
    enum: ['aucun', 'surveille', 'eleve'],
    default: 'aucun',
  })
  risqueDecrochage: string;

  /** Bénéficie d'une prise en charge sociale (bourse, cantine gratuite, kit). */
  @Prop({ default: false })
  priseEnChargeSociale: boolean;

  @Prop({ type: String, default: null })
  observations: string | null;

  @Prop({ type: Date, default: null })
  miseAJour: Date | null;
}

@Schema({ _id: false })
class ConsentementImage {
  @Prop({ required: true })
  accord: boolean;

  @Prop()
  dateSignature?: Date;

  @Prop()
  fichierSigneUrl?: string;

  @Prop({ type: Date, default: null })
  dateRetrait: Date | null;
}

@Schema({
  timestamps: true,
  collection: 'eleves',
})
export class Eleve {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  prenom: string;

  @Prop({ required: true, trim: true })
  nom: string;

  @Prop({ required: true })
  dateNaissance: Date;

  @Prop({ required: true, enum: ['Garçon', 'Fille'] })
  genre: 'Garçon' | 'Fille';

  @Prop({ type: Types.ObjectId })
  sectionId?: Types.ObjectId;

  // Chemin objet MinIO — URL signée générée à la volée, jamais stockée
  @Prop({ type: String, default: null })
  photoMinioPath: string | null;

  @Prop({ default: true })
  actif: boolean;

  @Prop({ default: false })
  inscritCantine: boolean;

  // Requis par la campagne STATMEN (effectifs par nationalité)
  @Prop({ type: String, default: 'CI' })
  nationalite: string;

  // IDs des parents/tuteurs liés à cet élève (pour filtre RBAC PARENT)
  @Prop({ type: [Types.ObjectId], default: [] })
  parentIds: Types.ObjectId[];

  @Prop({ type: [ResponsableLegalSubdoc], default: [] })
  responsablesLegaux: ResponsableLegalSubdoc[];

  @Prop({ type: [PersonneAutoriseeRetrait], default: [] })
  personnesAutorisees: PersonneAutoriseeRetrait[];

  @Prop({ type: SanteSubdoc, default: null })
  sante: SanteSubdoc | null;

  @Prop({ type: SanteDemandeParentSubdoc, default: null })
  santeDemandeParent: SanteDemandeParentSubdoc | null;

  @Prop({ type: VulnerabiliteSubdoc, default: null })
  vulnerabilite: VulnerabiliteSubdoc | null;

  @Prop({ type: ConsentementImage, default: null })
  consentementImage: ConsentementImage | null;
}

export const EleveSchema = SchemaFactory.createForClass(Eleve);

// Index composites pour performance + isolation multi-tenant
EleveSchema.index({ ecoleId: 1, actif: 1 });
EleveSchema.index({ actif: 1, ecoleId: 1 });
EleveSchema.index({ ecoleId: 1, sectionId: 1 });
