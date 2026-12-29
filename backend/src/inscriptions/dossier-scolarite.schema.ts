import { CATEGORIES_SCOLARITE, type CategorieScolarite as CategorieCommune } from '../common/niveaux-scolaires';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type DossierScolariteDocument = HydratedDocument<DossierScolarite>;

/**
 * Première inscription ou réinscription. Le module ne connaissait que la
 * seconde, alors que les deux n'attendent ni les mêmes pièces ni les mêmes
 * droits d'entrée (+20 000 FCFA en première inscription, à tous les
 * niveaux). Cf. ADR-018.
 */
export type TypeDemande = 'INSCRIPTION' | 'REINSCRIPTION';

/** Catégorie tarifaire et calendaire, dérivée du niveau demandé. */
export type CategorieScolarite = CategorieCommune;

export type FormuleHoraire =
  | 'journee_complete_cantine'
  | 'demi_journee_sans_cantine'
  | 'journee_complete_sans_cantine_bebe';

/**
 * Cycle de vie d'un dossier.
 *
 * Trois états portent l'essentiel du travail opérationnel :
 *  - `PIECES_MANQUANTES` alimente la liste de relance de la direction ;
 *  - `ACCEPTE_SOUS_RESERVE_PAIEMENT` matérialise le moment où la place est
 *    promise mais pas encore acquise — l'ancien `validee` affectait
 *    immédiatement une place en classe ;
 *  - `LISTE_ATTENTE` évite le refus sec quand une section est complète, là
 *    où le contrôle de capacité se contentait d'un message d'erreur.
 */
export type StatutDossier =
  | 'BROUILLON'
  | 'SOUMIS'
  | 'EN_INSTRUCTION'
  | 'PIECES_MANQUANTES'
  | 'ACCEPTE_SOUS_RESERVE_PAIEMENT'
  | 'INSCRIT'
  | 'LISTE_ATTENTE'
  | 'REFUSE'
  | 'ANNULE';

export const STATUTS_DOSSIER: StatutDossier[] = [
  'BROUILLON',
  'SOUMIS',
  'EN_INSTRUCTION',
  'PIECES_MANQUANTES',
  'ACCEPTE_SOUS_RESERVE_PAIEMENT',
  'INSCRIT',
  'LISTE_ATTENTE',
  'REFUSE',
  'ANNULE',
];

/**
 * Transitions autorisées, déclarées en table plutôt que dispersées dans le
 * service : c'est la seule façon de garantir qu'un état terminal le reste
 * et de tester exhaustivement les passages interdits.
 */
export const TRANSITIONS_AUTORISEES: Record<StatutDossier, StatutDossier[]> = {
  BROUILLON: ['SOUMIS', 'ANNULE'],
  SOUMIS: ['EN_INSTRUCTION', 'PIECES_MANQUANTES', 'ANNULE'],
  EN_INSTRUCTION: [
    'PIECES_MANQUANTES',
    'ACCEPTE_SOUS_RESERVE_PAIEMENT',
    'LISTE_ATTENTE',
    'REFUSE',
    'ANNULE',
  ],
  PIECES_MANQUANTES: ['EN_INSTRUCTION', 'REFUSE', 'ANNULE'],
  ACCEPTE_SOUS_RESERVE_PAIEMENT: ['INSCRIT', 'LISTE_ATTENTE', 'ANNULE'],
  LISTE_ATTENTE: ['ACCEPTE_SOUS_RESERVE_PAIEMENT', 'REFUSE', 'ANNULE'],
  // États terminaux : un dossier inscrit ne peut plus qu'être annulé,
  // un dossier refusé ou annulé ne bouge plus du tout.
  INSCRIT: ['ANNULE'],
  REFUSE: [],
  ANNULE: [],
};

export function transitionAutorisee(
  de: StatutDossier,
  vers: StatutDossier,
): boolean {
  return TRANSITIONS_AUTORISEES[de]?.includes(vers) ?? false;
}

/**
 * Identité de l'enfant.
 *
 * Prénom et nom sont saisis SÉPARÉMENT. Le champ unique `nomComplet` obligeait
 * à redécouper la chaîne pour créer la fiche élève, avec une heuristique
 * « dernier mot = nom de famille » que les noms composés maliens mettent
 * régulièrement en défaut.
 */
@Schema({ _id: false })
export class DossierEnfant {
  @Prop({ required: true, trim: true })
  prenom: string;

  @Prop({ required: true, trim: true })
  nom: string;

  /** Conservée telle que déclarée (AAAA-MM-JJ) : le dossier est un archivage. */
  @Prop({ required: true })
  dateNaissance: string;

  @Prop({ required: true, enum: ['Fille', 'Garçon'] })
  genre: 'Fille' | 'Garçon';

  /**
   * Ville et pays de naissance, séparés — l'acte de naissance les distingue,
   * et un « lieu » libre mélangeait les deux au point de rendre le pays
   * inexploitable pour l'extraction SIGE.
   */
  @Prop({ type: String, default: null })
  villeNaissance: string | null;

  @Prop({ type: String, default: null })
  paysNaissance: string | null;

  @Prop({ type: String, default: null })
  nationalite: string | null;
}

/**
 * Tiers du dossier (contact d'urgence, personne habilitée au retrait).
 * Les coordonnées sont chiffrées : ce sont des données personnelles de
 * personnes qui ne sont pas usagères du service. La copie opérationnelle,
 * lisible dans l'urgence, vit sur la fiche élève.
 */
@Schema({ _id: false })
export class DossierPersonne {
  @Prop({ required: true, trim: true })
  nomComplet: string;

  @Prop({ type: String, default: null })
  lien: string | null;

  @Prop({ type: String, default: null })
  telephone: string | null; // chiffré AES-256

  @Prop({ type: String, default: null })
  email: string | null; // chiffré AES-256
}

@Schema({ _id: false })
export class DossierResponsable {
  /** Compte identifié par le dépôt connecté, jamais par un identifiant client. */
  @Prop({ type: Types.ObjectId, default: null })
  userId: Types.ObjectId | null;

  @Prop({ required: true, enum: ['pere', 'mere', 'tuteur'] })
  type: 'pere' | 'mere' | 'tuteur';

  @Prop({ required: true, trim: true })
  prenom: string;

  @Prop({ required: true, trim: true })
  nom: string;

  @Prop({ type: String, default: null })
  telephone: string | null; // chiffré AES-256

  @Prop({ type: String, default: null })
  email: string | null; // chiffré AES-256

  @Prop({ type: String, default: null })
  adresse: string | null; // chiffré AES-256

  @Prop({ type: String, default: null })
  situationFamiliale: string | null; // chiffré AES-256

  @Prop({ default: true })
  autoriteParentale: boolean;
}

/**
 * Engagements signés par le responsable légal.
 *
 * Le dossier ne porte plus de fiche médicale : poids, taille, allergies,
 * antécédents et coordonnées du médecin étaient déclarés chaque année par la
 * famille, puis vérifiés par l'école. Ces informations vivent désormais là où
 * elles sont exactes — sur la fiche santé de l'élève, tenue par l'équipe, et
 * sur les pièces justificatives (carnet de santé, carnet de vaccination).
 *
 * Deux cases y restent, parce qu'elles ne relèvent pas du constat médical
 * mais du consentement, et qu'elles alimentent le registre ARTCI :
 * `vaccinationsAJour` (déclaration du responsable) et `autorisationDoliprane`
 * (soins d'urgence). Le seuil de température est stocké AVEC l'autorisation,
 * et non en constante de code, pour rester opposable s'il évolue.
 */
@Schema({ _id: false })
export class DossierAutorisations {
  @Prop({ type: Boolean, default: null })
  initiationIslamique: boolean | null;

  @Prop({ type: Boolean, default: null })
  activitesSorties: boolean | null;

  @Prop({ type: Boolean, default: null })
  droitImage: boolean | null;

  @Prop({ type: Boolean, default: null })
  retraitParPersonnesAutorisees: boolean | null;

  @Prop({ type: Boolean, default: null })
  reglementInterieurAccepte: boolean | null;

  @Prop({ type: Boolean, default: null })
  vaccinationsAJour: boolean | null;

  @Prop({ type: Boolean, default: null })
  autorisationDoliprane: boolean | null;

  @Prop({ type: Number, default: null })
  seuilTemperatureDoliprane: number | null;
}

/** Moyens d'encaissement effectivement pratiqués par les écoles. */
export type MoyenVersement = 'especes' | 'mobile_money' | 'virement' | 'cheque';

export const MOYENS_VERSEMENT: MoyenVersement[] = [
  'especes',
  'mobile_money',
  'virement',
  'cheque',
];

/**
 * Premier versement des frais d'inscription.
 *
 * Il vit sur le DOSSIER et non dans la collection `frais`, qui exige un
 * `eleveId` : avant l'admission, l'élève n'existe pas. C'est la trace de
 * l'encaissement pendant l'instruction ; le rattachement à l'échéancier de
 * l'année se fera à la création de la fiche élève.
 */
@Schema({ _id: false })
export class PremierVersement {
  @Prop({ required: true, min: 1 })
  montant: number;

  @Prop({ type: Date, default: Date.now })
  recuLe: Date;

  @Prop({
    type: String,
    required: true,
    enum: ['especes', 'mobile_money', 'virement', 'cheque'],
  })
  moyen: MoyenVersement;

  /** Référence Mobile Money, numéro de chèque, ou numéro de reçu papier. */
  @Prop({ type: String, default: null })
  reference: string | null;

  /** Membre de la direction qui a encaissé — jamais la famille. */
  @Prop({ required: true })
  encaissePar: string;

  /** Index du justificatif contrôlé. Les dépôts sont conservés dans leur ordre d’arrivée. */
  @Prop({ type: Number, min: 0 })
  justificatifIndex?: number;
}

/**
 * Justificatif de versement déposé par la famille (photo de reçu, virement,
 * PDF). Stocké dans MinIO ; les chemins ne sont jamais exposés au portail
 * famille — seule la direction y accède pour vérification.
 *
 * Le champ `deposeParFamille` distingue un dépôt parent d'un dépôt
 * éventuel par la direction (scan au guichet).
 */
@Schema({ _id: false })
export class JustificatifVersement {
  /** Chemin objet MinIO, ex. justificatifs-versement/<dossierId>/1234567890.pdf */
  @Prop({ required: true })
  cheminObjet: string;

  @Prop({ required: true })
  mimeType: string;

  @Prop({ type: String, default: null })
  nomOriginal: string | null;

  /** `true` = déposé par la famille ; `false` = ajouté par la direction. */
  @Prop({ required: true, default: true })
  deposeParFamille: boolean;

  @Prop({ type: Date, default: Date.now })
  deposeLe: Date;

  @Prop({ type: String })
  motifRefus?: string;
}

@Schema({ _id: false })
export class DossierFinancier {
  @Prop({
    type: String,
    enum: ['mensuel', 'trimestriel', 'annuel'],
    default: null,
  })
  modePaiement: 'mensuel' | 'trimestriel' | 'annuel' | null;

  /**
   * Trois états, comme les consentements : accordé, refusé, ou pas encore
   * répondu. Un défaut à `false` faisait passer « personne n'a posé la
   * question » pour « la famille a refusé de s'engager ».
   */
  @Prop({ type: Boolean, default: null })
  engagementAccepte: boolean | null;

  /**
   * Nul tant que rien n'est encaissé. Compte comme point BLOQUANT de
   * complétude — il pèse sur le score que la famille voit — mais n'empêche
   * jamais techniquement l'inscription en classe : c'est un levier
   * d'incitation, pas un verrou. Cf. `inscrireDepuisDossier`.
   */
  @Prop({ type: PremierVersement, default: null })
  premierVersement: PremierVersement | null;

  /** Incident post-admission: ne jamais fabriquer un faux échéancier simplifié. */
  @Prop({ default: false })
  synchronisationFinanciereRequise: boolean;
}

/**
 * Entretien de présentation de l'enfant.
 *
 * Depuis que la fiche en ligne ne collecte plus ni consentements ni
 * engagement financier, ces données se recueillent en présence de la famille,
 * lors de l'entretien avec la direction. Ce bloc atteste que l'entretien a eu
 * lieu et qui l'a mené : sans lui, `autorisations` renseignées ne prouveraient
 * pas qu'un accord a été donné devant quelqu'un.
 *
 * Sa présence conditionne l'inscription — c'est le seul moment où le registre
 * ARTCI peut être alimenté.
 */
@Schema({ _id: false })
export class DossierEntretien {
  @Prop({ type: Date, default: Date.now })
  faitLe: Date;

  /** Membre de la direction ayant mené l'entretien. */
  @Prop({ required: true })
  faitPar: string;

  /**
   * Parent présent qui a donné les accords. À défaut, le registre retombe
   * sur le premier responsable du dossier, comme pour un dépôt en ligne.
   */
  @Prop({ type: String, default: null })
  signataireNom: string | null;
}

/** Une transition d'état, horodatée et attribuée. */
@Schema({ _id: false })
export class DossierTransition {
  @Prop({ required: true })
  de: string;

  @Prop({ required: true })
  vers: string;

  @Prop({ required: true })
  par: string;

  @Prop({ type: String, default: null })
  motif: string | null;

  @Prop({ type: Date, default: Date.now })
  le: Date;
}

/** Moments du dossier dont la famille est informée. */
export type MomentNotificationFamille =
  | 'RECU'
  | 'EN_INSTRUCTION'
  | 'PIECES_MANQUANTES'
  | 'ACCEPTE'
  | 'LISTE_ATTENTE'
  | 'REFUSE'
  | 'ANNULE'
  | 'RELANCE_PAIEMENT'
  | 'INSCRIT';

/**
 * Trace d'une information adressée à la famille.
 *
 * Elle est conservée sur le dossier, et pas seulement dans les journaux, pour
 * deux raisons : la direction doit savoir si la famille a été prévenue avant
 * de la rappeler, et le règlement impose de pouvoir démontrer que la personne
 * concernée a été informée d'une décision qui la vise.
 *
 * Un échec est consigné comme un envoi : ne garder que les succès donnerait à
 * lire un silence là où il y a eu une tentative.
 */
@Schema({ _id: false })
export class NotificationFamille {
  @Prop({ required: true })
  moment: string;

  /** `email` aujourd'hui, `sms` le jour où la file d'envoi sera branchée. */
  @Prop({ required: true })
  canal: string;

  /** Adresse ou numéro réellement visé, tel qu'il figurait au dossier. */
  @Prop({ type: String, default: null })
  destinataire: string | null;

  @Prop({ required: true, default: false })
  succes: boolean;

  /** Cause de l'échec, en clair, pour que la direction sache quoi corriger. */
  @Prop({ type: String, default: null })
  erreur: string | null;

  @Prop({ type: Date, default: Date.now })
  le: Date;
}

@Schema({ timestamps: true, collection: 'dossiers_scolarite' })
export class DossierScolarite {
  /** Enfant existant, vérifié via parentIds ; distinct d’eleveId posé à l’admission. */
  @Prop({ type: Types.ObjectId, default: null })
  eleveReinscriptionId: Types.ObjectId | null;

  @Prop({ type: String })
  reinscriptionKey?: string;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ required: true, index: true })
  anneeScol: string;

  @Prop({ type: Types.ObjectId, default: null, index: true })
  campagneId: Types.ObjectId | null;

  /**
   * Comptes famille autorisés à suivre et amender CE dossier.
   *
   * Volontairement distinct de `eleve.parentIds`, qui donne accès à l'ENFANT
   * (vie quotidienne, acquis, carnet, galerie) et n'est écrit qu'à
   * l'inscription, par la direction. Tant que le dossier est en instruction,
   * il n'y a pas d'élève : le parent suit un dossier, il n'est rattaché à
   * personne. Séparer les deux liens est ce qui permet d'ouvrir le suivi
   * sans ouvrir l'accès à l'enfant.
   */
  @Prop({ type: [Types.ObjectId], default: [], index: true })
  comptesFamille: Types.ObjectId[];

  /**
   * Identifiant technique commun aux dossiers déposés ensemble par un même
   * compte parent. Aucun nom de frère/sœur supplémentaire n'est collecté.
   */
  @Prop({ type: String, default: null, index: true })
  groupeFratrieId: string | null;

  /** Référence communiquée à la famille : INS-2026-00042 ou REI-2026-00042. */
  @Prop({ required: true })
  numeroDossier: string;

  @Prop({ required: true, enum: ['INSCRIPTION', 'REINSCRIPTION'], index: true })
  typeDemande: TypeDemande;

  @Prop({
    required: true,
    type: String,
    enum: CATEGORIES_SCOLARITE,
    index: true,
  })
  categorie: CategorieScolarite;

  /**
   * Déduit de la date de naissance au dépôt, jamais déclaré par la famille.
   * La direction peut le corriger au moment d'inscrire l'élève — c'est le
   * seul cas (redoublement, dérogation) où l'âge ne fait pas la classe.
   */
  @Prop({ required: true })
  niveauDemande: string;

  @Prop({ required: true })
  formuleHoraire: FormuleHoraire;

  @Prop({ type: DossierEnfant, required: true })
  enfant: DossierEnfant;

  @Prop({ type: [DossierResponsable], default: [] })
  responsables: DossierResponsable[];

  /**
   * Contacts joignables en plus des parents. La distinction « urgences » /
   * « personnes autorisées » demandait à la famille de remplir deux listes
   * qui étaient, dans les faits, les mêmes personnes : elles n'en forment
   * plus qu'une, et le `lien` dit ce que chacune est pour l'enfant.
   */
  @Prop({ type: [DossierPersonne], default: [] })
  contactsUrgence: DossierPersonne[];

  /**
   * Personnes habilitées au retrait, renseignées par la DIRECTION sur la
   * fiche élève — plus par la famille au dépôt. Conservée ici parce que le
   * référentiel de pièces y rattache une pièce d'identité par personne :
   * vide, la ligne disparaît d'elle-même.
   */
  @Prop({ type: [DossierPersonne], default: [] })
  personnesAutorisees: DossierPersonne[];

  @Prop({ type: DossierAutorisations, default: null })
  autorisations: DossierAutorisations | null;

  @Prop({ type: DossierFinancier, default: null })
  financier: DossierFinancier | null;

  /**
   * Preuves de paiement déposées par la famille avant confirmation.
   *
   * La direction les consulte pour vérifier le virement ou le reçu Mobile
   * Money avant d'enregistrer le versement. Max 5 fichiers : au-delà, la
   * famille est invitée à contacter l'école directement.
   */
  @Prop({ type: [JustificatifVersement], default: [] })
  justificatifsVersement: JustificatifVersement[];

  /**
   * Entretien de présentation. Nul tant qu'il n'a pas eu lieu — et
   * l'inscription le refuse dans ce cas.
   */
  /** Traitements annexes rejouables après l'admission atomique. */
  @Prop({ type: Boolean, default: false })
  synchronisationAdmissionRequise: boolean;

  @Prop({ type: [String], default: [] })
  etapesAdmissionFinalisees: string[];

  @Prop({ type: Date, default: null })
  finalisationVerrouilleeJusqua: Date | null;

  @Prop({ type: String, default: null, select: false })
  proprietaireFinalisation: string | null;

  @Prop({ type: DossierEntretien, default: null })
  entretien: DossierEntretien | null;

  /**
   * Bloc d'habitudes crèche, conservé tel que déclaré. Deviendra une fiche
   * vivante rattachée à l'élève en US-INS-13 ; ici, c'est l'archive de ce
   * que la famille a rempli au moment du dossier.
   */
  @Prop({ type: Object, default: null })
  creche: Record<string, unknown> | null;

  @Prop({
    type: String,
    enum: STATUTS_DOSSIER,
    default: 'SOUMIS',
    index: true,
  })
  statut: StatutDossier;

  @Prop({ type: [DossierTransition], default: [] })
  historique: DossierTransition[];

  /**
   * Ce que la famille a été informée, et quand. Distinct de `historique`, qui
   * retrace les DÉCISIONS : une décision prise et une décision transmise sont
   * deux faits différents, et c'est précisément l'écart entre les deux que la
   * direction a besoin de voir.
   */
  @Prop({ type: [NotificationFamille], default: [] })
  notificationsFamille: NotificationFamille[];

  /**
   * Élève rattaché. Toujours nul au dépôt : le jeton nominatif qui faisait ce
   * lien a été retiré, et la politique de réinscription reste à définir. Le
   * rattachement s'opère à l'inscription effective.
   */
  @Prop({ type: Types.ObjectId, default: null, index: true })
  eleveId: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, default: null })
  sectionAffecteeId: Types.ObjectId | null;

  /**
   * Clé fournie par le client. Sur un réseau mobile instable, un double
   * clic ou une reprise de connexion créait deux dossiers.
   */
  @Prop({ type: String, default: null })
  idempotencyKey: string | null;

  /**
   * Dernière relance adressée à la famille pour pièces manquantes. Sert à ne
   * pas relancer trois fois le même foyer dans la journée lors d'un envoi
   * groupé — le tri de la liste de relance s'appuie dessus.
   */
  @Prop({ type: Date, default: null })
  derniereRelanceLe: Date | null;

  @Prop({ type: Number, default: 0 })
  nombreRelances: number;

  @Prop({ type: String, default: null })
  motifDecision: string | null;

  @Prop({ type: Date, default: null })
  decideLe: Date | null;

  @Prop({ type: String, default: null })
  decidePar: string | null;

  createdAt?: Date;
  updatedAt?: Date;
}

export const DossierScolariteSchema =
  SchemaFactory.createForClass(DossierScolarite);

DossierScolariteSchema.index({
  ecoleId: 1,
  anneeScol: 1,
  statut: 1,
  createdAt: -1,
});

DossierScolariteSchema.index(
  { ecoleId: 1, groupeFratrieId: 1 },
  {
    partialFilterExpression: { groupeFratrieId: { $type: 'string' } },
  },
);

// Unicité PAR ÉCOLE, jamais globale : le compteur qui génère le numéro est
// scopé par `ecoleId`, donc deux écoles émettent chacune leur INS-2026-00001.
// Un index unique global ferait échouer le dépôt de la 2e école (voir
// l'incident `numeroRecu` et migrate-numerorecu-index.ts).
DossierScolariteSchema.index(
  { ecoleId: 1, numeroDossier: 1 },
  { unique: true },
);

// Index partiel : seuls les dossiers portant une clé d'idempotence sont
// contraints, les autres (dépôts sans clé) ne se gênent pas entre eux.
DossierScolariteSchema.index(
  { ecoleId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
  },
);

DossierScolariteSchema.index(
  { reinscriptionKey: 1 },
  {
    unique: true,
    partialFilterExpression: { reinscriptionKey: { $type: 'string' } },
  },
);
