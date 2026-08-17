import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type ConsentementDocument = HydratedDocument<Consentement>;

/**
 * Les sept consentements du dossier papier.
 *
 * Le modèle précédent les écrasait en un seul booléen
 * (`Eleve.consentementImage`) : sur les cinq autorisations diverses saisies
 * par le parent, seul le droit à l'image survivait. Or ce sont des
 * consentements de nature juridique DIFFÉRENTE, révocables indépendamment —
 * le dossier papier les fait d'ailleurs signer séparément.
 */
export const TYPES_CONSENTEMENT = [
  'DROIT_IMAGE',
  'INITIATION_RELIGIEUSE',
  'ACTIVITES_SORTIES',
  'RETRAIT_PAR_TIERS',
  'SOINS_URGENCE',
  'ADMINISTRATION_DOLIPRANE',
  'REGLEMENT_INTERIEUR',
] as const;

export type TypeConsentement = (typeof TYPES_CONSENTEMENT)[number];

/** Libellés destinés aux familles — jamais les codes bruts. */
export const LIBELLES_CONSENTEMENT: Record<TypeConsentement, string> = {
  DROIT_IMAGE: "Droit à l'image",
  INITIATION_RELIGIEUSE: 'Initiation religieuse',
  ACTIVITES_SORTIES: 'Activités et sorties',
  RETRAIT_PAR_TIERS: "Retrait de l'enfant par les personnes autorisées",
  SOINS_URGENCE: "Soins d'urgence",
  ADMINISTRATION_DOLIPRANE: 'Administration de Doliprane en cas de fièvre',
  REGLEMENT_INTERIEUR: 'Acceptation du règlement intérieur',
};

/**
 * État d'un consentement du point de vue de la famille.
 *
 * `NON_RENSEIGNE` n'est PAS un refus : l'absence de réponse et le refus
 * explicite ont des conséquences juridiques différentes, et les confondre
 * reviendrait à prêter au parent une décision qu'il n'a pas prise.
 */
export type StatutConsentement =
  | 'ACCORDE'
  | 'REFUSE'
  | 'RETIRE'
  | 'NON_RENSEIGNE';

export const ACTIONS_CONSENTEMENT = ['ACCORD', 'REFUS', 'RETRAIT'] as const;
export type ActionConsentement = (typeof ACTIONS_CONSENTEMENT)[number];

/**
 * Un événement du cycle de vie, jamais écrasé.
 *
 * Un consentement accordé, retiré, puis à nouveau accordé doit laisser
 * TROIS traces : c'est ce qui rend la preuve opposable. Écraser l'état
 * précédent effacerait justement ce qu'un contrôle viendrait vérifier.
 */
@Schema({ _id: false })
export class EvenementConsentement {
  @Prop({ type: String, required: true, enum: [...ACTIONS_CONSENTEMENT] })
  action: ActionConsentement;

  @Prop({ type: Date, default: Date.now })
  le: Date;

  /** Qui a agi : e-mail d'un agent, ou « portail-public » pour la famille. */
  @Prop({ type: String, default: null })
  par: string | null;

  /** Version du document au moment de l'acte — figée, jamais recalculée. */
  @Prop({ type: String, default: null })
  documentVersion: string | null;

  @Prop({ type: String, default: null })
  motif: string | null;

  /** Référence de preuve (chemin du dossier signé, référence d'accusé…). */
  @Prop({ type: String, default: null })
  preuve: string | null;
}

/**
 * État courant d'un consentement, avec son historique complet.
 *
 * Un document par couple (élève, type) : l'état courant se lit sans
 * agrégation — les modules consommateurs (galerie, journal de vie,
 * portfolio) l'interrogent à chaque publication — et l'historique reste
 * attaché à ce qu'il documente.
 */
@Schema({ timestamps: true, collection: 'consentements' })
export class Consentement {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  eleveId: Types.ObjectId;

  /** Dossier d'origine, quand le consentement vient d'une inscription. */
  @Prop({ type: Types.ObjectId, default: null })
  dossierId: Types.ObjectId | null;

  @Prop({ type: String, required: true, enum: [...TYPES_CONSENTEMENT] })
  type: TypeConsentement;

  /** Décision explicite. `false` est un REFUS, pas une absence de réponse. */
  @Prop({ required: true })
  accord: boolean;

  @Prop({ type: String, default: null })
  documentCode: string | null;

  /**
   * Version acceptée, COPIÉE à la signature. C'est cette copie qui rend le
   * consentement non rétroactif : publier une nouvelle version du règlement
   * ne peut pas modifier ce qu'une famille a déjà accepté.
   */
  @Prop({ type: String, default: null })
  documentVersion: string | null;

  @Prop({ type: Types.ObjectId, default: null })
  signataireResponsableId: Types.ObjectId | null;

  @Prop({ type: String, default: null })
  signataireNom: string | null;

  @Prop({ type: Date, default: Date.now })
  dateSignature: Date;

  @Prop({ type: String, default: null })
  preuve: string | null;

  @Prop({ type: Date, default: null })
  dateRetrait: Date | null;

  @Prop({ type: String, default: null })
  motifRetrait: string | null;

  /**
   * Paramètres portés par le consentement lui-même.
   *
   * Le seuil de température déclenchant l'administration de Doliprane vit
   * ICI, pas en constante de code : c'est une donnée que le parent accepte,
   * elle doit pouvoir varier d'une famille à l'autre et rester attachée à
   * la décision qu'elle qualifie.
   */
  @Prop({ type: Object, default: null })
  parametres: Record<string, unknown> | null;

  @Prop({ type: [EvenementConsentement], default: [] })
  historique: EvenementConsentement[];

  createdAt?: Date;
  updatedAt?: Date;
}

export const ConsentementSchema = SchemaFactory.createForClass(Consentement);

/** Un seul état courant par élève et par type — l'historique vit dedans. */
ConsentementSchema.index({ ecoleId: 1, eleveId: 1, type: 1 }, { unique: true });

// Requête des consommateurs : « cet élève a-t-il un droit à l'image actif ? »
ConsentementSchema.index({ ecoleId: 1, type: 1, accord: 1, dateRetrait: 1 });

/**
 * Un consentement est ACTIF s'il a été accordé et jamais retiré.
 *
 * Fonction pure et unique : dupliquer ce test dans chaque module
 * consommateur ferait diverger la définition, et un seul oubli du
 * `dateRetrait` suffirait à publier la photo d'un enfant dont la famille a
 * retiré son accord.
 */
export function consentementActif(
  consentement: { accord?: boolean; dateRetrait?: Date | null } | null,
): boolean {
  return !!consentement?.accord && !consentement.dateRetrait;
}

/** État lisible : distingue le refus explicite de l'absence de réponse. */
export function statutConsentement(
  consentement: { accord?: boolean; dateRetrait?: Date | null } | null,
): StatutConsentement {
  if (!consentement) return 'NON_RENSEIGNE';
  if (consentement.dateRetrait) return 'RETIRE';
  return consentement.accord ? 'ACCORDE' : 'REFUSE';
}
