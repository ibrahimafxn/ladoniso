import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { SKIP_GLOBAL_LOADING } from '../interceptors/loading.interceptor';

/**
 * Tous les niveaux servis par l'école. Il n'y a plus de « parcours » : une
 * seule fiche couvre de la crèche au CM2, et c'est le niveau choisi qui la
 * fait varier.
 */
export type InscriptionNiveau =
  | 'NIDO'
  | 'NIDO_PLUS'
  | 'TPS'
  | 'PS'
  | 'MS'
  | 'GS'
  | 'CP'
  | 'CE1'
  | 'CE2'
  | 'CM1'
  | 'CM2';

/** Identité saisie en deux champs — plus de « Prénom Nom » à redécouper. */
export interface InscriptionIdentite {
  prenom: string;
  nom: string;
  telephone?: string;
  email?: string;
}

/**
 * Contact joignable en plus des parents. Remplace l'ancien couple
 * « urgences » / « personnes autorisées », qui faisait remplir deux listes
 * pour les mêmes personnes.
 */
export interface InscriptionContactUrgence {
  nomComplet: string;
  lien?: string;
  telephone?: string;
  email?: string;
}

export type TypeDemande = 'INSCRIPTION' | 'REINSCRIPTION';

export interface CampagnePublique {
  slug: string;
  anneeScol: string;
  typesDemandeOuverts: TypeDemande[];
  niveauxOuverts: string[];
  dateFermeture: string | null;
}

export interface DepotDossierReponse {
  id: string;
  numeroDossier: string;
  anneeScol: string;
  typeDemande: TypeDemande;
  statut: string;
  message: string;
}

export interface DepotFratrieReponse {
  groupeFratrieId: string;
  dossiers: DepotDossierReponse[];
}

export interface DepotFratriePayload {
  idempotencyKey: string;
  dossiers: CreateInscriptionPayload[];
}

/** Une pièce telle que la famille la voit : libellés et avancement, rien d'autre. */
export interface PieceSuivi {
  id: string;
  /** Code du référentiel — permet de viser une pièce sans lire son libellé. */
  code: string;
  libelle: string;
  obligatoire: boolean;
  statut: 'ATTENDUE' | 'DEPOSEE' | 'VALIDEE' | 'REPORTEE';
  motifRefus: string | null;
  deposes: number;
  attendus: number;
}

export interface SuiviDossierReponse {
  numeroDossier: string;
  statut: string;
  motifDecision: string | null;
  pieces?: PieceSuivi[];
}

/**
 * Ce que la famille envoie réellement.
 *
 * Une seule fiche couvre tous les niveaux : `niveauDemande` est le premier
 * choix du parent, et c'est lui qui commande le reste — bloc crèche, formules
 * horaires, pièces attendues, tarif. Il n'y a donc plus de `parcours`, ni de
 * `typeDemande` : le portail ne dépose que des premières inscriptions.
 *
 * Pas de fiche médicale non plus — la santé se constate sur pièce et se tient
 * à jour sur la fiche élève.
 *
 * Depuis le 2026-08-18, la fiche ne collecte plus NI consentements NI
 * engagement financier (décision direction) : ils sont recueillis hors ligne,
 * au guichet. Le formulaire se termine par les personnes autorisées au
 * retrait : ce bloc est facultatif et n'empêche jamais le dépôt du dossier.
 */
export interface CreateInscriptionPayload {
  /** Premier champ du formulaire — rien d'autre n'a de sens sans lui. */
  niveauDemande: InscriptionNiveau;
  /** Anti-double-soumission : stable pour un même remplissage du formulaire. */
  idempotencyKey?: string;
  formuleHoraire:
    | 'journee_complete_cantine'
    | 'demi_journee_sans_cantine'
    | 'journee_complete_sans_cantine_bebe';
  enfant: {
    prenom: string;
    nom: string;
    dateNaissance: string;
    genre: 'Fille' | 'Garçon';
    villeNaissance: string;
    paysNaissance: string;
    nationalite: string;
  };
  parents: {
    pere: InscriptionIdentite;
    mere: InscriptionIdentite;
  };
  /**
   * Absence du père déclarée, et non subie. Les deux parents sont exigés ;
   * cette case ouvre la porte aux familles dont le père est inconnu, décédé
   * ou injoignable, et la déclaration est consignée dans le dossier.
   */
  pereNonRenseigne?: boolean;
  /**
   * Même règle d'évitement côté UX lorsque le père connecté dépose son propre
   * bloc et que le bloc mère est vide.
   */
  mereNonRenseignee?: boolean;
  /** Personnes autorisées au retrait, facultatives. */
  contactsUrgence: InscriptionContactUrgence[];
  creche?: {
    nombreBiberons?: string;
    quantiteEauMl?: string;
    regimesParticuliers?: string;
    couches?: 'journee' | 'sieste' | 'non';
    toilettes?: 'seul' | 'accompagne' | 'sollicite';
  };
}

@Injectable({ providedIn: 'root' })
export class InscriptionsPubliquesApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/dossiers-public`;

  /**
   * Campagne en cours : année scolaire et périmètre d'ouverture.
   *
   * Elle vient avant toute saisie : c'est elle qui dit quels niveaux sont
   * ouverts, et l'année dont dépend l'âge attendu à chacun d'eux.
   */
  campagne(slug: string) {
    return this.http.get<CampagnePublique>(`${this.base}/${encodeURIComponent(slug)}/campagne`);
  }

  submit(slug: string, payload: CreateInscriptionPayload) {
    return this.http.post<DepotDossierReponse>(`${this.base}/${encodeURIComponent(slug)}`, payload);
  }

  /**
   * Dépôt depuis une session parent.
   *
   * Même corps que la route publique, à une différence près : le dossier est
   * rattaché au compte d'emblée. Sans cela, un parent connecté déposait un
   * dossier anonyme qu'il devait ensuite rattacher à la main — avec un numéro
   * qu'il n'avait pas encore reçu.
   */
  submitConnecte(slug: string, payload: CreateInscriptionPayload) {
    return this.http.post<DepotDossierReponse>(
      `${environment.apiUrl}/portail-famille/dossiers/${encodeURIComponent(slug)}`,
      payload,
    );
  }

  submitFratrieConnecte(slug: string, payload: DepotFratriePayload) {
    return this.http.post<DepotFratrieReponse>(
      `${environment.apiUrl}/portail-famille/dossiers/${encodeURIComponent(slug)}/fratrie`,
      payload,
    );
  }

  /** Suivi d'un dossier par la famille : numéro + date de naissance. */
  suivi(slug: string, numeroDossier: string, dateNaissance: string) {
    return this.http.get<SuiviDossierReponse>(`${this.base}/${encodeURIComponent(slug)}/suivi`, {
      params: { numeroDossier, dateNaissance },
      context: new HttpContext().set(SKIP_GLOBAL_LOADING, true),
    });
  }

  /**
   * Dépôt d'une pièce par la famille, sans compte.
   *
   * Le couple numéro + date de naissance accompagne le fichier : c'est la
   * seule autorisation, et le serveur revérifie que la pièce appartient bien
   * à ce dossier.
   */
  deposerPiece(
    slug: string,
    pieceId: string,
    identifiants: { numeroDossier: string; dateNaissance: string },
    fichier: File,
  ) {
    const corps = new FormData();
    corps.append('fichier', fichier);
    corps.append('numeroDossier', identifiants.numeroDossier);
    corps.append('dateNaissance', identifiants.dateNaissance);
    // Aucun Content-Type explicite : le navigateur doit poser lui-même la
    // frontière multipart, la forcer casserait l'envoi.
    return this.http.post<{ message: string; piece: { statut: string } }>(
      `${this.base}/${encodeURIComponent(slug)}/pieces/${encodeURIComponent(pieceId)}`,
      corps,
      { context: new HttpContext().set(SKIP_GLOBAL_LOADING, true) },
    );
  }
}
