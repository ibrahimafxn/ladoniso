import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type EleveDocument = Eleve & Document;

@Schema({ _id: false })
export class SanteSubdoc {
  @Prop({ type: String, default: null })
  allergies: string | null; // chiffré AES-256

  /**
   * Antécédents et pathologies en texte libre — chiffré AES-256.
   *
   * Historiquement, `buildSante()` y concaténait asthme, eczéma, autres
   * problèmes et antécédents dans une seule chaîne, ce qui rendait ces
   * informations non requêtables et non modifiables séparément. Les deux
   * indicateurs catégoriels sont désormais portés par `asthme`/`eczema` ;
   * ce champ ne reçoit plus que le texte libre réellement saisi.
   */
  @Prop({ type: String, default: null })
  pathologies: string | null; // chiffré AES-256

  @Prop({ type: String, default: null })
  traitements: string | null; // chiffré AES-256

  @Prop({ type: String, default: null })
  medecinContact: string | null; // chiffré AES-256

  /**
   * Indicateurs catégoriels — volontairement NON chiffrés, même
   * raisonnement que `VulnerabiliteSubdoc` : ils doivent rester
   * requêtables pour que l'équipe puisse lister les enfants concernés,
   * et seuls des comptages agrégés en sortent.
   */
  @Prop({ type: Boolean, default: null })
  asthme: boolean | null;

  @Prop({ type: Boolean, default: null })
  eczema: boolean | null;

  /**
   * Vaccinations obligatoires déclarées à jour par le responsable légal.
   * `null` = non renseigné, à distinguer d'un `false` déclaré.
   */
  @Prop({ type: Boolean, default: null })
  vaccinationsAJour: boolean | null;

  /**
   * Autorisation d'administrer du Doliprane au-delà d'un seuil de
   * température, après avoir contacté le responsable légal. Le seuil est
   * stocké AVEC l'autorisation (et non en constante de code) car il figure
   * sur le document signé : il doit rester opposable si l'école le fait
   * évoluer.
   */
  @Prop({ type: Boolean, default: null })
  autorisationDoliprane: boolean | null;

  @Prop({ type: Number, default: null })
  seuilTemperatureDoliprane: number | null;

  /** Numéro d'assurance maladie de l'enfant — chiffré AES-256. */
  @Prop({ type: String, default: null })
  numeroAssuranceMaladie: string | null;

  /** Mesures relevées à l'inscription (texte libre : unités variables). */
  @Prop({ type: String, default: null })
  poids: string | null;

  @Prop({ type: String, default: null })
  taille: string | null;

  @Prop({ type: Date, default: null })
  dateMesures: Date | null;

  @Prop({ type: Date, default: null })
  updatedAt: Date | null;
}

/**
 * Contact à joindre en cas d'urgence, distinct des responsables légaux et
 * des personnes autorisées à récupérer l'enfant. Le dossier papier en
 * prévoit deux. Ces coordonnées doivent rester lisibles sans déchiffrer
 * un dossier d'inscription : elles servent dans l'urgence.
 */
@Schema({ _id: true })
export class ContactUrgence {
  @Prop({ required: true, trim: true })
  nomComplet: string;

  @Prop({ type: String, default: null })
  telephone: string | null;

  @Prop({ type: String, default: null })
  email: string | null;

  @Prop({ type: String, default: null })
  lien: string | null;
}

/**
 * Les cinq autorisations du bloc « Autorisations diverses » du dossier.
 * `null` = non renseigné, volontairement distinct d'un refus explicite
 * (`false`) : un parent qui refuse l'initiation religieuse n'est pas dans
 * la même situation qu'un parent qui n'a pas répondu.
 *
 * Ce sous-document est une étape intermédiaire : US-INS-10 les migrera
 * vers la collection `consentements`, versionnée et révocable.
 */
@Schema({ _id: false })
export class AutorisationsSubdoc {
  @Prop({ type: Boolean, default: null })
  initiationIslamique: boolean | null;

  @Prop({ type: Boolean, default: null })
  activitesSorties: boolean | null;

  @Prop({ type: Boolean, default: null })
  retraitParPersonnesAutorisees: boolean | null;

  @Prop({ type: Boolean, default: null })
  reglementInterieurAccepte: boolean | null;

  @Prop({ type: Date, default: null })
  dateSignature: Date | null;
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
  // Auto-généré par Mongoose. Déclaré ici pour la même raison que sur
  // `ResponsableLegalSubdoc` : c'est par lui que l'édition de la liste
  // retrouve la photo déjà déposée, au lieu de la perdre.
  _id?: Types.ObjectId;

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

/** Un point du dossier que la direction déclare sans objet, et qui l'atteste. */
@Schema({ _id: false })
export class RienASignaler {
  @Prop({ required: true })
  code: string;

  @Prop({ type: Date, default: Date.now })
  le: Date;

  @Prop({ required: true })
  par: string;
}

/** Photographie du niveau de remplissage, pour lecture et agrégation. */
@Schema({ _id: false })
export class CompletudeDossier {
  @Prop({ required: true, index: true })
  score: number;

  /** Points bloquants encore manquants — ce qui empêche vraiment d'avancer. */
  @Prop({ required: true, default: 0 })
  bloquants: number;

  @Prop({ type: Date, default: Date.now })
  calculeLe: Date;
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

  /**
   * Ville de naissance déclarée au dossier (mention d'état civil).
   *
   * Le champ portait auparavant un « lieu » libre où la ville et le pays se
   * mélangeaient. L'acte de naissance les distingue, et l'extraction SIGE
   * attend le pays comme code séparé : on les sépare donc à la source.
   */
  @Prop({ type: String, default: null })
  lieuNaissance: string | null;

  /** Pays de naissance déclaré au dossier. */
  @Prop({ type: String, default: null })
  paysNaissance: string | null;

  /** Nombre de frères et sœurs déclaré au dossier. */
  @Prop({ type: Number, default: null })
  nombreFreresSoeurs: number | null;

  @Prop({ type: Types.ObjectId })
  sectionId?: Types.ObjectId;

  /** Dernière classe à la clôture, pour le passage à la rentrée suivante. */
  @Prop({ type: Types.ObjectId, select: false })
  sectionAvantCloture?: Types.ObjectId;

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

  // Une reprise automatique ne peut pas annuler une décision de la direction.
  @Prop({ type: [Types.ObjectId], default: [], select: false })
  parentIdsRevoques: Types.ObjectId[];

  @Prop({ type: [ResponsableLegalSubdoc], default: [] })
  responsablesLegaux: ResponsableLegalSubdoc[];

  @Prop({ type: [PersonneAutoriseeRetrait], default: [] })
  personnesAutorisees: PersonneAutoriseeRetrait[];

  /** Contacts d'urgence du dossier (le formulaire papier en prévoit deux). */
  @Prop({ type: [ContactUrgence], default: [] })
  contactsUrgence: ContactUrgence[];

  /**
   * Attentes et objectifs formulés par le responsable légal pour l'année.
   * Destiné à l'équipe pédagogique — c'est la raison d'être du champ dans
   * le dossier papier.
   */
  @Prop({ type: String, default: null })
  attentesObjectifs: string | null;

  @Prop({ type: AutorisationsSubdoc, default: null })
  autorisations: AutorisationsSubdoc | null;

  @Prop({ type: SanteSubdoc, default: null })
  sante: SanteSubdoc | null;

  @Prop({ type: SanteDemandeParentSubdoc, default: null })
  santeDemandeParent: SanteDemandeParentSubdoc | null;

  @Prop({ type: VulnerabiliteSubdoc, default: null })
  vulnerabilite: VulnerabiliteSubdoc | null;

  @Prop({ type: ConsentementImage, default: null })
  consentementImage: ConsentementImage | null;

  /**
   * Habitudes de crèche, vivantes (US-INS-13).
   *
   * Projetées depuis le dossier à l'inscription, puis tenues à jour par
   * l'équipe : un enfant passe des biberons au verre en cours d'année, là où
   * le dossier d'inscription est figé après décision.
   */
  @Prop({ type: Object, default: null })
  creche: Record<string, unknown> | null;

  /**
   * Points explicitement déclarés « rien à signaler ».
   *
   * Sans cette liste, `allergies: null` reste ambigu : on ne distingue pas
   * l'enfant qui n'a pas d'allergie de celui à qui personne n'a posé la
   * question. C'est elle qui rend le 100 % de complétude atteignable.
   */
  @Prop({ type: [RienASignaler], default: [] })
  riensASignaler: RienASignaler[];

  /**
   * Complétude du dossier, recalculée à chaque écriture.
   *
   * Stockée et indexée : la vue école devient une agrégation, pas un parcours
   * de toutes les pièces de tous les enfants.
   */
  @Prop({ type: CompletudeDossier, default: null })
  completude: CompletudeDossier | null;
}

export const EleveSchema = SchemaFactory.createForClass(Eleve);

// Index composites pour performance + isolation multi-tenant
// Listes familiales et classes des enfants. Seul parentIds est multivalué dans cet index.
EleveSchema.index({ ecoleId: 1, parentIds: 1, actif: 1 });
EleveSchema.index({ ecoleId: 1, actif: 1 });
EleveSchema.index({ actif: 1, ecoleId: 1 });
EleveSchema.index({ ecoleId: 1, sectionId: 1 });
EleveSchema.index({ ecoleId: 1, actif: 1, sectionId: 1 });
EleveSchema.index({ ecoleId: 1, actif: 1, createdAt: -1 });
// Vue école « quels dossiers ne sont pas tenus » : tri et seuils sur le score.
EleveSchema.index({ ecoleId: 1, 'completude.score': 1 });
