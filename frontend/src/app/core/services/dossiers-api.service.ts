import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export type TypeDemande = 'INSCRIPTION' | 'REINSCRIPTION';
export type CategorieScolarite = 'CRECHE' | 'MATERNELLE' | 'ELEMENTAIRE';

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

/** Dossier complet, déchiffré côté serveur pour instruction. */
export interface DossierDetail extends DossierSummary {
  responsables: Array<{
    type: string;
    prenom: string;
    nom: string;
    telephone: string | null;
    email: string | null;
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
  historique: DossierTransition[];
}

export interface Campagne {
  _id?: string;
  anneeScol: string;
  ouverte: boolean;
  dateOuverture: string | null;
  dateFermeture: string | null;
  typesDemandeOuverts: TypeDemande[];
  niveauxOuverts: string[];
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

@Injectable({ providedIn: 'root' })
export class DossiersApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/dossiers`;
  private readonly pieceBase = `${environment.apiUrl}/pieces`;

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

  changerStatut(id: string, statut: StatutDossier, motif?: string) {
    return this.http.post<{ message: string; statut: StatutDossier }>(
      `${this.base}/${encodeURIComponent(id)}/statut`,
      { statut, motif },
    );
  }

  /**
   * Crée ou rattache la fiche élève, l'affecte, puis passe à INSCRIT.
   *
   * `niveauDemande` rectifie le niveau déduit de la date de naissance —
   * redoublement ou dérogation. C'est le seul endroit où il peut l'être : la
   * famille ne le déclare plus.
   */
  inscrire(id: string, sectionId?: string, niveauDemande?: string) {
    return this.http.post<{
      message: string;
      eleveId: string;
      sectionId: string;
      sectionNom: string;
      niveauDemande: string;
    }>(`${this.base}/${encodeURIComponent(id)}/inscrire`, {
      sectionId,
      niveauDemande,
    });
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
