import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  CODES_PIECE,
  STATUTS_PIECE,
  type CodePiece,
  type RattachementPiece,
  type StatutPiece,
} from './pieces-referentiel';

export type PieceJustificativeDocument = HydratedDocument<PieceJustificative>;

/**
 * Un fichier effectivement déposé.
 *
 * Seul le CHEMIN d'objet est conservé : l'URL signée est régénérée à chaque
 * consultation, jamais stockée. Une URL signée persistée est un lien
 * partageable qui survit à la révocation des droits — c'est déjà le
 * traitement retenu pour `photoMinioPath`.
 */
@Schema({ _id: false })
export class FichierPiece {
  @Prop({ required: true })
  minioPath: string;

  @Prop({ type: String, default: null })
  nomOriginal: string | null;

  @Prop({ type: String, default: null })
  mimeType: string | null;

  @Prop({ type: Number, default: null })
  tailleOctets: number | null;

  @Prop({ type: Date, default: Date.now })
  deposeLe: Date;
}

/**
 * À qui la pièce se rapporte.
 *
 * `DOSSIER` pour l'enfant ; `RESPONSABLE` ou `PERSONNE_AUTORISEE` pour les
 * pièces d'identité démultipliées, avec le nom de la personne — sans lui, la
 * direction voit trois pièces identiques et ne sait pas qui relancer.
 */
@Schema({ _id: false })
export class RattachementSubdoc {
  @Prop({
    type: String,
    enum: ['DOSSIER', 'RESPONSABLE', 'PERSONNE_AUTORISEE'],
    default: 'DOSSIER',
  })
  type: RattachementPiece;

  @Prop({ type: Number, default: null })
  index: number | null;

  @Prop({ type: String, default: null })
  libelle: string | null;
}

/**
 * Pièce justificative attendue pour un dossier de scolarité.
 *
 * Une ligne = une EXIGENCE, pas un fichier : « 4 photos d'identité » est une
 * seule pièce de quantité 4. Modéliser l'inverse produirait quatre lignes
 * indiscernables dans l'écran de complétude, sans moyen de dire laquelle
 * manque.
 */
@Schema({ timestamps: true, collection: 'pieces_justificatives' })
export class PieceJustificative {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  dossierId: Types.ObjectId;

  /** Rattaché dès qu'il est connu : c'est lui qui porte le report d'année. */
  @Prop({ type: Types.ObjectId, default: null, index: true })
  eleveId: Types.ObjectId | null;

  @Prop({ required: true, index: true })
  anneeScol: string;

  @Prop({ type: String, required: true, enum: [...CODES_PIECE] })
  code: CodePiece;

  /** Libellé figé à la création : le référentiel peut évoluer, pas l'archive. */
  @Prop({ required: true })
  libelle: string;

  @Prop({ default: true })
  obligatoire: boolean;

  @Prop({ default: 1, min: 1 })
  quantiteAttendue: number;

  @Prop({
    type: RattachementSubdoc,
    default: () => ({ type: 'DOSSIER', index: null, libelle: null }),
  })
  rattacheA: RattachementSubdoc;

  @Prop({
    type: String,
    enum: [...STATUTS_PIECE],
    default: 'ATTENDUE',
    index: true,
  })
  statut: StatutPiece;

  @Prop({ type: [FichierPiece], default: [] })
  fichiers: FichierPiece[];

  @Prop({ type: Date, default: null })
  deposeeLe: Date | null;

  @Prop({ type: Date, default: null })
  valideeLe: Date | null;

  @Prop({ type: String, default: null })
  valideePar: string | null;

  /**
   * Motif du dernier refus, VISIBLE PAR LA FAMILLE. C'est la seule chose qui
   * transforme un rejet en action réalisable : « photo illisible » se
   * corrige, « pièce refusée » ne se corrige pas.
   */
  @Prop({ type: String, default: null })
  motifRefus: string | null;

  @Prop({ type: Date, default: null })
  refuseeLe: Date | null;

  @Prop({ default: false })
  reportableAnneeSuivante: boolean;

  /** Pièce d'origine quand celle-ci a été reportée d'une année précédente. */
  @Prop({ type: Types.ObjectId, default: null })
  reporteeDe: Types.ObjectId | null;

  createdAt?: Date;
  updatedAt?: Date;
}

export const PieceJustificativeSchema =
  SchemaFactory.createForClass(PieceJustificative);

// Écran de complétude : toutes les pièces d'un dossier, groupées par statut.
PieceJustificativeSchema.index({ ecoleId: 1, dossierId: 1, statut: 1 });

// Report d'année : retrouver la dernière pièce pérenne validée d'un élève.
PieceJustificativeSchema.index({
  ecoleId: 1,
  eleveId: 1,
  code: 1,
  statut: 1,
});

// Une exigence n'existe qu'une fois par dossier. Le code seul ne suffit pas :
// trois personnes habilitées produisent trois pièces PIECE_ID_PERSONNE_HABILITEE,
// distinguées par leur rattachement. Cet index rend la génération rejouable
// sans créer de doublons.
PieceJustificativeSchema.index(
  {
    dossierId: 1,
    code: 1,
    'rattacheA.type': 1,
    'rattacheA.index': 1,
  },
  { unique: true },
);
