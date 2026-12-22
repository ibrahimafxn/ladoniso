import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { AnneeScolaireConfig } from './schools-api.service';

export interface InscrireDto {
  eleveId: string;
  sectionId: string;
  anneeScol: string;
}

export interface ChangerSectionDto {
  eleveId: string;
  nouvelleSectionId: string;
  sourceId: string;
  motif?: string;
}

export interface TransfertClasse {
  _id: string;
  date: string;
  anneeScol: string;
  source: string;
  destination: string;
  auteur: string;
  motif?: string;
}

export interface InscriptionMutationResponse {
  message: string;
  sectionId: string;
}

// ── Réinscriptions (instruction administrative) ────────────────────────────
export type ReinscriptionStatut = 'soumise' | 'validee' | 'rejetee';

/** Résumé administratif d'un dossier — sans les données chiffrées. */
export interface ReinscriptionSummary {
  _id: string;
  anneeScol: string;
  parcours: 'creche' | 'maternelle-elementaire';
  niveauDemande: string;
  enfantNomComplet: string;
  parentContactNom: string | null;
  parentContactTelephone: string | null;
  parentContactEmail: string | null;
  statut: ReinscriptionStatut;
  valideeAt: string | null;
  valideePar: string | null;
  motifRejet: string | null;
  eleveId: string | null;
  sectionAffecteeId: string | null;
  createdAt: string | null;
}

export interface ReinscriptionsListResponse {
  total: number;
  compteurs: { soumise: number; validee: number; rejetee: number };
  items: ReinscriptionSummary[];
}

/** Détail = résumé + dossier complet déchiffré (payload du formulaire public). */
export interface ReinscriptionDetail extends ReinscriptionSummary {
  dossier: Record<string, unknown> | null;
}

export interface ValiderReinscriptionDto {
  /** Élève cible explicite — utile en cas d'homonymes. */
  eleveId?: string;
  /** Classe cible explicite — utile si plusieurs classes du même niveau. */
  sectionId?: string;
}

export interface ValiderReinscriptionResponse {
  message: string;
  eleveId: string;
  sectionId: string;
  sectionNom: string;
}

/** Rapport du protocole de clôture d'année scolaire. */
export interface ClotureAnneeResponse {
  message: string;
  anneeCloturee: string;
  anneeActivee: string;
  sectionsArchivees: number;
  elevesDesaffectes: number;
  anneeScolaireActive: string;
  anneesScolaires: AnneeScolaireConfig[];
}

@Injectable({ providedIn: 'root' })
export class InscriptionsApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/inscriptions`;

  inscrire(dto: InscrireDto) {
    return this.http.post<InscriptionMutationResponse>(this.base, dto);
  }

  historiqueTransferts(eleveId: string) {
    return this.http.get<TransfertClasse[]>(`${this.base}/${eleveId}/transferts`);
  }

  changerSection(dto: ChangerSectionDto) {
    return this.http.put<InscriptionMutationResponse>(`${this.base}/${dto.eleveId}/section`, {
      sectionId: dto.nouvelleSectionId,
      sourceId: dto.sourceId,
      motif: dto.motif,
    });
  }

  /**
   * Protocole complet de clôture d'année scolaire : archive les classes,
   * désaffecte les élèves et bascule la configuration sur l'année suivante.
   * L'école est déduite du JWT côté backend (cloisonnement).
   */
  cloturerAnnee(anneeScol: string) {
    return this.http.post<ClotureAnneeResponse>(`${this.base}/cloture-annee`, {
      anneeScol,
    });
  }

  /** Dossiers de réinscription de l'école (résumés + compteurs par statut). */
  getReinscriptions(filtres: { statut?: ReinscriptionStatut; anneeScol?: string } = {}) {
    let params = new HttpParams();
    if (filtres.statut) params = params.set('statut', filtres.statut);
    if (filtres.anneeScol) params = params.set('anneeScol', filtres.anneeScol);
    return this.http.get<ReinscriptionsListResponse>(`${this.base}/reinscriptions`, {
      params,
    });
  }

  /** Dossier complet déchiffré, pour instruction par la direction. */
  getReinscriptionDetail(id: string) {
    return this.http.get<ReinscriptionDetail>(`${this.base}/reinscriptions/${id}`);
  }

  /** Valide le dossier — le backend affecte automatiquement l'élève à sa classe. */
  validerReinscription(id: string, dto: ValiderReinscriptionDto = {}) {
    return this.http.post<ValiderReinscriptionResponse>(
      `${this.base}/reinscriptions/${id}/valider`,
      dto,
    );
  }

  /** Rejette le dossier avec un motif facultatif. */
  rejeterReinscription(id: string, motif?: string) {
    return this.http.post<{ message: string }>(`${this.base}/reinscriptions/${id}/rejeter`, {
      motif,
    });
  }
}
