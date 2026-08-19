import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import type {
  CategorieScolarite,
  TypeDemande,
} from './dossier-scolarite.schema';

export type CampagneInscriptionDocument = HydratedDocument<CampagneInscription>;

/** Une ligne de référentiel telle que la direction la configure. */
export interface PieceRequiseConfig {
  code: string;
  obligatoire?: boolean;
  quantite?: number;
}

/**
 * Période pendant laquelle une école accepte des dossiers.
 *
 * Sans elle, la route publique acceptait un dépôt en permanence : ni date
 * d'ouverture, ni niveaux ouverts, ni référentiel de pièces. La campagne
 * porte ces réglages en base plutôt qu'en dur, pour que la direction fasse
 * évoluer sa liste de pièces d'une année sur l'autre sans livraison.
 */
@Schema({ timestamps: true, collection: 'campagnes_inscription' })
export class CampagneInscription {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ required: true, index: true })
  anneeScol: string;

  @Prop({ default: false, index: true })
  ouverte: boolean;

  @Prop({ type: Date, default: null })
  dateOuverture: Date | null;

  @Prop({ type: Date, default: null })
  dateFermeture: Date | null;

  /** Types d'entrée acceptés. Une école peut n'ouvrir que la réinscription. */
  @Prop({
    type: [String],
    enum: ['INSCRIPTION', 'REINSCRIPTION'],
    default: ['INSCRIPTION', 'REINSCRIPTION'],
  })
  typesDemandeOuverts: TypeDemande[];

  /** Niveaux ouverts. Vide = tous les niveaux de l'école. */
  @Prop({ type: [String], default: [] })
  niveauxOuverts: string[];

  /**
   * Référentiel des pièces attendues, par type d'entrée puis catégorie.
   *
   * Laissé VIDE, le référentiel par défaut du code s'applique (cf.
   * `pieces-referentiel.ts`) : une école qui n'a rien configuré doit tout de
   * même voir ses dossiers réclamer l'extrait de naissance et les photos.
   * Renseigné, il remplace intégralement le défaut pour le couple concerné.
   *
   * La forme courte (`['PHOTO_IDENTITE']`) reste acceptée et vaut « une
   * pièce obligatoire en un exemplaire ».
   */
  /**
   * Frais d'inscription attendus, par type d'entrée, en francs CFA.
   *
   * Portés par la CAMPAGNE et non par l'école : un tarif change d'une rentrée
   * à l'autre, et le rattacher à l'école aurait réécrit le passé. Deux
   * montants parce qu'une première inscription comporte des droits d'entrée
   * que la réinscription n'a pas (cf. ADR-018).
   *
   * Laissés nuls, aucun montant n'est annoncé : l'écran dit alors « à voir
   * avec la direction » plutôt que d'afficher un zéro qui passerait pour la
   * gratuité.
   */
  @Prop({ type: Object, default: {} })
  fraisInscription: Partial<Record<TypeDemande, number>>;

  @Prop({ type: Object, default: {} })
  piecesRequises: Partial<
    Record<
      TypeDemande,
      Partial<Record<CategorieScolarite, Array<string | PieceRequiseConfig>>>
    >
  >;

  createdAt?: Date;
  updatedAt?: Date;
}

export const CampagneInscriptionSchema =
  SchemaFactory.createForClass(CampagneInscription);

// Une seule campagne par école et par année scolaire.
CampagneInscriptionSchema.index({ ecoleId: 1, anneeScol: 1 }, { unique: true });
