import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { SKIP_GLOBAL_LOADING } from '../interceptors/loading.interceptor';

export type TypeDemande = 'INSCRIPTION' | 'REINSCRIPTION';
export type CategorieScolarite = 'CRECHE' | 'MATERNELLE' | 'ELEMENTAIRE' | 'COLLEGE' | 'LYCEE';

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

/**
 * Résumé d'un dossier — projection serveur volontairement dépourvue des
 * champs chiffrés : la liste ne doit jamais déchiffrer quoi que ce soit.
 */
export interface DossierSummary {
  _id: string;
  numeroDossier: string;
  anneeScol: string;
  typeDemande: TypeDemande;
  categorie: CategorieScolarite;
  /** Classe demandée par la famille, rectifiable à l'inscription. */
  niveauDemande: string;
  formuleHoraire: string;
  enfant: {
    prenom: string;
    nom: string;
    dateNaissance: string;
    genre: 'Fille' | 'Garçon';
    villeNaissance: string | null;
    paysNaissance: string | null;
    nationalite: string | null;
  };
  statut: StatutDossier;
  eleveId: string | null;
  sectionAffecteeId: string | null;
  preuveEnAttente?: boolean;
  versementConfirme?: boolean;
  synchronisationAdmissionRequise?: boolean;
  motifDecision: string | null;
  decideLe: string | null;
  decidePar: string | null;
  createdAt: string;
}

export interface DossiersListe {
  total: number;
  compteurs: Partial<Record<StatutDossier, number>>;
  items: DossierSummary[];
}

export interface DossierTransition {
  de: string;
  vers: string;
  par: string;
  motif: string | null;
  le: string;
}

/**
 * Ce que la famille a été informée, et quand.
 *
 * Distinct de l'historique, qui retrace les décisions : une décision prise et
 * une décision transmise sont deux faits différents, et c'est l'écart entre
 * les deux que la direction doit voir avant de décrocher son téléphone.
 */
export interface NotificationFamille {
  moment: 'RECU' | 'PIECES_MANQUANTES' | 'ACCEPTE' | 'REFUSE' | 'INSCRIT';
  canal: string;
  destinataire: string | null;
  succes: boolean;
  erreur: string | null;
  le: string;
}

/**
 * Ce que la direction recueille pendant l'entretien de présentation.
 *
 * La fiche en ligne ne collecte plus ni consentements ni engagement : ce sont
 * des données qui se valident ensemble, en présence de la famille. Chaque
 * case est un booléen EXPLICITE — « non coché » veut dire refusé, pas oublié.
 */
/**
 * Réponse à trois états : accordée, refusée, ou pas encore posée.
 *
 * `null` n'est pas un refus. Un refus est une décision opposable ; une
 * absence de réponse est une question qui doit rester dans « À faire ».
 */
export type ReponseEntretien = boolean | null;

export interface EntretienPayload {
  droitImage: ReponseEntretien;
  initiationIslamique: ReponseEntretien;
  activitesSorties: ReponseEntretien;
  retraitParPersonnesAutorisees: ReponseEntretien;
  reglementInterieurAccepte: ReponseEntretien;
  vaccinationsAJour: ReponseEntretien;
  autorisationDoliprane: ReponseEntretien;
  modePaiement: 'mensuel' | 'trimestriel' | 'annuel' | null;
  engagementAccepte: ReponseEntretien;
  /** `true` atteste l'entretien et ouvre l'inscription ; sinon brouillon. */
  valide?: boolean;
  signataireNom?: string;
}

/** Trace de l'entretien : qui l'a mené, quand, et devant qui. */
export interface Entretien {
  faitLe: string;
  faitPar: string;
  signataireNom: string | null;
}

/** Dossier complet, déchiffré côté serveur pour instruction. */
/** Preuve de paiement déposée par la famille, vue de la direction. */
export interface JustificatifVersement {
  motifRefus?: string | null;
  mimeType: string;
  nomOriginal: string | null;
  deposeParFamille: boolean;
  deposeLe: string;
}

export interface DossierDetail extends DossierSummary {
  anneeScolaireActive?: string;
  grillePubliee?: boolean;
  /** Droit publié du niveau ou, à défaut, montant de la campagne. */
  montantAttendu?: number | null;
  resteAPayer?: number | null;
  justificatifsVersement?: JustificatifVersement[];
  notificationsFamille: NotificationFamille[];
  /** Nul tant que l'entretien n'a pas eu lieu — l'inscription le refuse alors. */
  entretien: Entretien | null;
  responsables: Array<{
    type: string;
    prenom: string;
    nom: string;
    telephone: string | null;
    email: string | null;
    adresse?: string | null;
    situationFamiliale?: string | null;
    autoriteParentale?: boolean;
  }>;
  contactsUrgence: Array<{
    nomComplet: string;
    lien: string | null;
    telephone: string | null;
  }>;
  personnesAutorisees: Array<{
    nomComplet: string;
    lien: string | null;
    telephone: string | null;
  }>;
  /**
   * Consentements du dossier. `vaccinationsAJour` et `autorisationDoliprane`
   * y ont rejoint les autres : le dossier ne porte plus de fiche médicale,
   * la santé se lit sur la fiche élève.
   */
  autorisations: Record<string, boolean | null> | null;
  financier: Record<string, unknown> | null;
  /**
   * Habitudes de crèche, présentes uniquement sur un dossier de catégorie
   * CRECHE. La direction doit pouvoir les lire avant de valider : ce sont
   * elles qui organisent la première journée de l'enfant.
   */
  creche: Record<string, unknown> | null;
  historique: DossierTransition[];
}

/** Une personne du dossier : contact d'urgence ou personne habilitée. */
export interface DossierPersonne {
  nomComplet: string;
  lien: string | null;
  telephone: string | null;
  email?: string | null;
}

export interface DossierResponsable {
  type: 'pere' | 'mere' | 'tuteur';
  prenom: string;
  nom: string;
  telephone: string | null;
  email: string | null;
  adresse?: string | null;
  situationFamiliale?: string | null;
  autoriteParentale?: boolean;
}

/**
 * Correction d'un dossier en cours d'instruction.
 *
 * Tout est facultatif, et les listes se remplacent en entier : c'est le seul
 * moyen d'en retirer une entrée, et l'écran les envoie toujours complètes.
 */
export interface DossierPatch {
  niveauDemande?: string;
  formuleHoraire?: string;
  enfant?: {
    prenom?: string;
    nom?: string;
    dateNaissance?: string;
    genre?: 'Fille' | 'Garçon';
    villeNaissance?: string | null;
    paysNaissance?: string | null;
    nationalite?: string | null;
  };
  responsables?: DossierResponsable[];
  contactsUrgence?: DossierPersonne[];
  personnesAutorisees?: DossierPersonne[];
  creche?: Record<string, string | null>;
}

/**
 * Sort du compte d'un responsable à l'inscription.
 *
 * `motDePasseTemporaire` n'est renseigné qu'à la création, et il n'est
 * transmis qu'une seule fois : rien ne le stocke en clair, ni côté serveur ni
 * côté client. S'il est perdu, seule une réinitialisation le remplace.
 */
export interface CompteParent {
  nomComplet: string;
  email: string | null;
  statut: 'CREE' | 'RATTACHE' | 'IGNORE';
  motDePasseTemporaire?: string;
  motif?: string;
}

export interface Campagne {
  updatedAt?: string;
  _id?: string;
  anneeScol: string;
  ouverte: boolean;
  dateOuverture: string | null;
  dateFermeture: string | null;
  typesDemandeOuverts: TypeDemande[];
  niveauxOuverts: string[];
  /**
   * Frais d'inscription attendus, en francs CFA, par type d'entrée.
   *
   * Portés par la campagne : un tarif change d'une rentrée à l'autre. Absent
   * ou nul, aucun montant n'est annoncé aux familles — un zéro passerait pour
   * la gratuité.
   */
  fraisInscription?: Partial<Record<TypeDemande, number>>;
}

export type StatutPiece = 'ATTENDUE' | 'DEPOSEE' | 'VALIDEE' | 'REPORTEE';

/**
 * Une exigence documentaire, pas un fichier : « 4 photos » est UNE pièce de
 * quantité 4. Le chemin de stockage n'est jamais transmis — la consultation
 * passe par une URL signée demandée à la volée.
 */
export interface Piece {
  id: string;
  code: string;
  libelle: string;
  obligatoire: boolean;
  statut: StatutPiece;
  quantiteAttendue: number;
  fichiers: Array<{
    index: number;
    nomOriginal: string | null;
    mimeType: string | null;
    tailleOctets: number | null;
    deposeLe: string | null;
  }>;
  motifRefus: string | null;
  rattacheA: { type: string; index: number | null; libelle: string | null } | null;
  reportee: boolean;
}

export interface PiecesDossier {
  dossierId: string;
  numeroDossier: string;
  statut: StatutDossier;
  complet: boolean;
  manquantes: string[];
  totalPieces: number;
  validees: number;
  pieces: Piece[];
}

export interface LigneRelance {
  dossierId: string;
  numeroDossier: string;
  enfant: string | null;
  niveauDemande: string;
  typeDemande: TypeDemande;
  statut: StatutDossier;
  anneeScol: string;
  ancienneteJours: number;
  derniereRelanceLe: string | null;
  nombreRelances: number;
  complet: boolean;
  manquantes: string[];
  totalPieces: number;
  validees: number;
}

/** Un point du dossier qui reste à renseigner. */
export interface PointCompletude {
  code: string;
  domaine: string;
  libelle: string;
  action: string;
  poids: number;
  bloquant: boolean;
  rasPossible: boolean;
  /** Ce que combler ce point ferait gagner, en points de pourcentage. */
  gain: number;
}

export interface ScoreDomaine {
  domaine: string;
  libelle: string;
  /** `null` = sans objet pour cet enfant, et non « tout manque ». */
  score: number | null;
  acquis: number;
  total: number;
}

export interface Completude {
  score: number;
  bloquants: number;
  domaines: ScoreDomaine[];
  manquants: PointCompletude[];
  calculeLe: string;
  eleveId: string | null;
  nomComplet: string;
}

/** Moyens d'encaissement du premier versement des frais d'inscription. */
export type MoyenVersement = 'especes' | 'mobile_money' | 'virement' | 'cheque';

export interface PremierVersement {
  montant: number;
  moyen: MoyenVersement;
  reference: string | null;
  recuLe: string;
  encaissePar?: string;
  justificatifIndex?: number;
}

/** Une pièce du dossier, telle que la famille la voit. */
export interface PieceFamille {
  id: string;
  code: string;
  libelle: string;
  obligatoire: boolean;
  statut: string;
  motifRefus: string | null;
  deposes: number;
  attendus: number;
}

/** Résumé d'un dossier suivi par un compte famille. */
export interface DossierFamilleResume {
  id: string;
  numeroDossier: string;
  anneeScol: string;
  typeDemande: TypeDemande;
  niveauDemande: string;
  statut: StatutDossier;
  motifDecision: string | null;
  enfantNomComplet: string | null;
  premierVersementRecu: boolean;
  /** Vrai dès que la direction a inscrit l'enfant. */
  inscrit: boolean;
  misAJourLe: string | null;
}

/**
 * Le dossier vu par la famille. Projection en liste blanche côté serveur :
 * ni historique d'instruction, ni identité du membre de la direction qui a
 * mené l'entretien.
 */
export interface DossierFamille {
  id: string;
  numeroDossier: string;
  anneeScol: string;
  typeDemande: TypeDemande;
  niveauDemande: string;
  categorie: CategorieScolarite;
  formuleHoraire: string | null;
  statut: StatutDossier;
  motifDecision: string | null;
  enfant: DossierSummary['enfant'];
  responsables: DossierDetail['responsables'];
  contactsUrgence: DossierDetail['contactsUrgence'];
  personnesAutorisees: DossierDetail['personnesAutorisees'];
  creche: Record<string, unknown> | null;
  financier: {
    modePaiement: 'mensuel' | 'trimestriel' | 'annuel' | null;
    engagementAccepte: boolean | null;
    premierVersement: PremierVersement | null;
    justificatifs?: Array<{ deposeLe: string; motifRefus: string | null }>;
    /** Barème de la campagne ; nul quand l'école n'en a pas renseigné. */
    montantAttendu: number | null;
    resteAPayer: number | null;
  };
  entretienFaitLe: string | null;
  pieces: PieceFamille[];
  /** Faux dès que l'école a décidé : la famille ne corrige plus en ligne. */
  modifiable: boolean;
  inscrit: boolean;
  misAJourLe: string | null;
}

@Injectable({ providedIn: 'root' })
export class DossiersApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/dossiers`;
  private readonly pieceBase = `${environment.apiUrl}/pieces`;
  private readonly portail = `${environment.apiUrl}/portail-famille`;

  lister(filtres: { statut?: StatutDossier; anneeScol?: string; typeDemande?: TypeDemande }) {
    let params = new HttpParams();
    if (filtres.statut) params = params.set('statut', filtres.statut);
    if (filtres.anneeScol) params = params.set('anneeScol', filtres.anneeScol);
    if (filtres.typeDemande) {
      params = params.set('typeDemande', filtres.typeDemande);
    }
    return this.http.get<DossiersListe>(this.base, { params });
  }

  detail(id: string) {
    return this.http.get<DossierDetail>(`${this.base}/${encodeURIComponent(id)}`);
  }

  /**
   * Correction du dossier par la direction, avant l'admission.
   *
   * Seules les clés transmises sont écrites — un téléphone rectifié n'efface
   * pas les habitudes de crèche que l'écran n'avait pas à l'affichage.
   */
  mettreAJourFiche(id: string, patch: DossierPatch) {
    return this.http.patch<DossierDetail>(`${this.base}/${encodeURIComponent(id)}/fiche`, patch);
  }

  supprimer(id: string, password: string) {
    return this.http.delete<{
      message: string;
      id: string;
      numeroDossier: string;
      piecesSupprimees: number;
      fichiersSupprimes: number;
    }>(`${this.base}/${encodeURIComponent(id)}`, { body: { password } });
  }

  changerStatut(id: string, statut: StatutDossier, motif?: string) {
    return this.http.post<{ message: string; statut: StatutDossier }>(
      `${this.base}/${encodeURIComponent(id)}/statut`,
      { statut, motif },
    );
  }

  /**
   * Enregistre l'entretien de présentation : consentements, santé et
   * engagement financier. Prérequis bloquant de l'inscription.
   */
  enregistrerEntretien(id: string, entretien: EntretienPayload) {
    return this.http.post<{ message: string; valide: boolean }>(
      `${this.base}/${encodeURIComponent(id)}/entretien`,
      entretien,
    );
  }

  /**
   * Crée ou rattache la fiche élève, l'affecte, puis passe à INSCRIT.
   *
   * `niveauDemande` rectifie le niveau déduit de la date de naissance —
   * redoublement ou dérogation. C'est le seul endroit où il peut l'être : la
   * famille ne le déclare plus.
   *
   * `forcerDossierIncomplet` n'est envoyé que sur décision explicite de la
   * direction, après un premier refus du serveur : la dérogation ne doit
   * jamais être le comportement par défaut du bouton.
   */
  inscrire(
    id: string,
    sectionId?: string,
    niveauDemande?: string,
    forcerDossierIncomplet?: boolean,
  ) {
    return this.http.post<{
      message: string;
      eleveId: string;
      sectionId: string;
      sectionNom: string;
      niveauDemande: string;
      /** Accès famille ouverts au passage — identifiants compris. */
      comptesParents: CompteParent[];
      avertissements?: string[];
      synchronisationAdmissionRequise?: boolean;
    }>(`${this.base}/${encodeURIComponent(id)}/inscrire`, {
      sectionId,
      niveauDemande,
      forcerDossierIncomplet,
    });
  }

  /**
   * Relance immédiate des dossiers acceptés impayés.
   *
   * Le cron hebdomadaire fait le travail de fond ; ce geste sert à la
   * direction qui veut agir tout de suite, ou à rejouer une passe manquée.
   */
  relancerPaiements(filtres: { anneeScol?: string; typeDemande?: TypeDemande } = {}) {
    return this.http.post<{ dossiers: number; famillesRelancees: number }>(
      `${this.base}/relances-paiement`,
      filtres,
    );
  }

  /**
   * Complétude du dossier — avant l'admission elle se lit sur le dossier,
   * après sur la fiche élève. Le serveur bascule tout seul.
   */
  completudeDossier(dossierId: string) {
    return this.http.get<Completude>(
      `${environment.apiUrl}/completude/dossier/${encodeURIComponent(dossierId)}`,
      { context: new HttpContext().set(SKIP_GLOBAL_LOADING, true) },
    );
  }

  /**
   * Envoie aux parents leurs identifiants d'accès.
   *
   * Le mot de passe provisoire n'est stocké nulle part : l'écran le renvoie
   * ici pour l'expédier, et rien n'en garde trace ensuite.
   */
  envoyerIdentifiantsParents(
    id: string,
    destinataires: Array<{ email: string; motDePasseTemporaire?: string }>,
  ) {
    return this.http.post<{
      envoyes: number;
      echecs: Array<{ email: string; motif: string }>;
    }>(`${this.base}/${encodeURIComponent(id)}/comptes-parents/identifiants`, {
      destinataires,
    });
  }

  /**
   * Encaissement du premier versement, par la direction.
   *
   * Un premier versement validé suffit, même partiel.
   */
  enregistrerVersement(
    id: string,
    versement: {
      montant: number;
      moyen: MoyenVersement;
      reference?: string;
      recuLe?: string;
      justificatifIndex?: number;
    },
  ) {
    return this.http.post<DossierDetail>(
      `${this.base}/${encodeURIComponent(id)}/versement`,
      versement,
    );
  }

  refuserJustificatif(id: string, index: number, motif: string) {
    return this.http.post<DossierDetail>(
      `${this.base}/${encodeURIComponent(id)}/justificatifs/${index}/refus`,
      { motif },
    );
  }

  /**
   * Lien de consultation d'un justificatif déposé par la famille.
   *
   * Signé et court : le chemin de stockage ne quitte jamais le serveur.
   */
  urlJustificatif(dossierId: string, index: number) {
    return this.http.get<{ url: string }>(
      `${this.base}/${encodeURIComponent(dossierId)}/justificatifs/${index}/url`,
    );
  }

  /**
   * Télécharge un justificatif en blob via le proxy backend.
   * Plus fiable que l'URL signée qui dépend de la config storage.
   */
  blobJustificatif(dossierId: string, index: number) {
    return this.http.get(`${this.base}/${encodeURIComponent(dossierId)}/justificatifs/${index}`, {
      responseType: 'blob',
    });
  }

  // ── Portail famille ────────────────────────────────────────────────

  /** Les dossiers rattachés au compte connecté. */
  mesDossiersFamille() {
    return this.http.get<DossierFamilleResume[]>(`${this.portail}/dossiers`);
  }

  detailFamille(id: string) {
    return this.http.get<DossierFamille>(`${this.portail}/dossiers/${encodeURIComponent(id)}`);
  }

  /** Le MÊME score que celui de la direction — c'est tout l'intérêt. */
  completudeFamille(id: string) {
    return this.http.get<Completude>(
      `${this.portail}/dossiers/${encodeURIComponent(id)}/completude`,
    );
  }

  /** Corrections de la famille — le serveur filtre par liste blanche. */
  majDossierFamille(id: string, patch: Record<string, unknown>) {
    return this.http.patch<DossierDetail>(
      `${this.portail}/dossiers/${encodeURIComponent(id)}`,
      patch,
    );
  }

  /**
   * La famille dépose une pièce justificative de paiement (photo de reçu,
   * capture de virement mobile, etc.) depuis son espace.
   *
   * Le fichier est transmis en multipart/form-data. Le serveur le stocke et
   * l'associe au dossier pour examen par la direction.
   */
  uploaderJustificatifVersement(dossierId: string, fichier: File) {
    const corps = new FormData();
    corps.append('fichier', fichier);
    return this.http.post<{ message: string }>(
      `${this.portail}/dossiers/${encodeURIComponent(dossierId)}/justificatif-versement`,
      corps,
    );
  }

  /** Complétude d'un élève déjà inscrit — la fiche, plus le dossier. */
  completudeEleve(eleveId: string) {
    return this.http.get<Completude>(
      `${environment.apiUrl}/completude/${encodeURIComponent(eleveId)}`,
    );
  }

  /** Le dossier d'inscription d'un élève, ou `null` s'il vient d'un import. */
  dossierDeLEleve(eleveId: string) {
    return this.http.get<{
      id: string;
      numeroDossier: string;
      statut: StatutDossier;
      anneeScol: string;
      typeDemande: TypeDemande;
    } | null>(`${this.base}/par-eleve/${encodeURIComponent(eleveId)}`);
  }

  /** « Aucune allergie connue » : une affirmation datée, pas un vide. */
  marquerRienASignaler(eleveId: string, code: string) {
    return this.http.post<Completude>(
      `${environment.apiUrl}/completude/${encodeURIComponent(eleveId)}/rien-a-signaler`,
      { code },
    );
  }

  /**
   * État réel des campagnes — y compris « aucune ». À lire AVANT d'afficher
   * quoi que ce soit : l'écran partait d'un état par défaut « fermé » que le
   * moindre enregistrement rendait vrai.
   */
  campagnes() {
    return this.http.get<Campagne[]>(`${this.base}/campagne`);
  }

  definirCampagne(campagne: Partial<Campagne> & { anneeScol: string }) {
    return this.http.post<Campagne>(`${this.base}/campagne`, campagne);
  }

  // ── Pièces justificatives ────────────────────────────────────────────

  pieces(dossierId: string) {
    return this.http.get<PiecesDossier>(
      `${this.pieceBase}/dossier/${encodeURIComponent(dossierId)}`,
      { context: new HttpContext().set(SKIP_GLOBAL_LOADING, true) },
    );
  }

  /**
   * (Re)génère le référentiel. Rattrape les dossiers antérieurs à la
   * fonctionnalité et l'ajout d'une personne habilitée après le dépôt.
   */
  regenererPieces(dossierId: string) {
    return this.http.post<{ creees: number; echecs: number; message: string }>(
      `${this.pieceBase}/dossier/${encodeURIComponent(dossierId)}/generer`,
      {},
    );
  }

  /**
   * Lien de consultation signé, valable quelques minutes. Demandé à chaque
   * ouverture : rien n'est mis en cache côté client, un lien qui traîne est
   * un lien partageable.
   */
  urlFichier(pieceId: string, index: number) {
    return this.http.get<{
      url: string;
      expireDansSecondes: number;
      nomOriginal: string | null;
    }>(`${this.pieceBase}/${encodeURIComponent(pieceId)}/fichier/${index}/url`);
  }

  /** Dépôt au guichet : la famille apporte le papier, l'école le scanne. */
  deposerFichier(pieceId: string, fichier: File) {
    const corps = new FormData();
    corps.append('fichier', fichier);
    return this.http.post<{ message: string; piece: Piece }>(
      `${this.pieceBase}/${encodeURIComponent(pieceId)}/fichier`,
      corps,
    );
  }

  validerPiece(pieceId: string) {
    return this.http.post<{ message: string; complet: boolean; manquantes: string[] }>(
      `${this.pieceBase}/${encodeURIComponent(pieceId)}/valider`,
      {},
    );
  }

  refuserPiece(pieceId: string, motif: string) {
    return this.http.post<{ message: string; complet: boolean; manquantes: string[] }>(
      `${this.pieceBase}/${encodeURIComponent(pieceId)}/refuser`,
      { motif },
    );
  }

  relances(anneeScol?: string) {
    let params = new HttpParams();
    if (anneeScol) params = params.set('anneeScol', anneeScol);
    return this.http.get<{ total: number; items: LigneRelance[] }>(`${this.pieceBase}/relances`, {
      params,
    });
  }

  marquerRelance(dossierIds: string[]) {
    return this.http.post<{ relances: number; le: string; message: string }>(
      `${this.pieceBase}/relances`,
      { dossierIds },
    );
  }
}
