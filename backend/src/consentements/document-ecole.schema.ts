import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type DocumentEcoleDocument = HydratedDocument<DocumentEcole>;

/**
 * Documents que l'école oppose aux familles.
 *
 * Chaque document papier porte déjà une version au pied de page
 * (« MAJ juin 2026 ») : sans la conserver en base, un consentement au
 * règlement intérieur ne dit pas À QUOI la famille a consenti, et n'est
 * donc pas opposable.
 */
export const CODES_DOCUMENT_ECOLE = [
  'REGLEMENT_INTERIEUR',
  'DOSSIER_INFORMATION',
  'GRILLE_TARIFAIRE',
  'LISTE_TROUSSEAU',
] as const;

export type CodeDocumentEcole = (typeof CODES_DOCUMENT_ECOLE)[number];

export const LIBELLES_DOCUMENT_ECOLE: Record<CodeDocumentEcole, string> = {
  REGLEMENT_INTERIEUR: 'Règlement intérieur',
  DOSSIER_INFORMATION: "Dossier d'information",
  GRILLE_TARIFAIRE: 'Grille tarifaire',
  LISTE_TROUSSEAU: 'Liste du trousseau',
};

@Schema({ timestamps: true, collection: 'documents_ecole' })
export class DocumentEcole {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ type: String, required: true, enum: [...CODES_DOCUMENT_ECOLE] })
  code: CodeDocumentEcole;

  /** Telle qu'elle figure sur le document : « juin 2026 », « v3 »… */
  @Prop({ required: true, trim: true })
  version: string;

  @Prop({ type: Date, default: null })
  dateMAJ: Date | null;

  /** Chemin d'objet ; l'URL signée est régénérée à chaque consultation. */
  @Prop({ type: String, default: null })
  minioPath: string | null;

  /**
   * Une seule version active par code. Les versions précédentes ne sont pas
   * supprimées : un consentement passé pointe vers l'une d'elles, et la
   * retirer rendrait la preuve invérifiable.
   */
  @Prop({ default: true, index: true })
  actif: boolean;

  createdAt?: Date;
  updatedAt?: Date;
}

export const DocumentEcoleSchema = SchemaFactory.createForClass(DocumentEcole);

// Une version donnée d'un document n'existe qu'une fois par école.
DocumentEcoleSchema.index(
  { ecoleId: 1, code: 1, version: 1 },
  { unique: true },
);

// Lecture courante : « quelle est la version en vigueur de ce document ? »
DocumentEcoleSchema.index({ ecoleId: 1, code: 1, actif: 1 });
