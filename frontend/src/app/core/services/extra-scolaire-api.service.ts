import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import type { Eleve } from './eleves-api.service';

export type CategorieActiviteExtraScolaire =
  | 'sport'
  | 'langue'
  | 'culture'
  | 'art'
  | 'science'
  | 'religion'
  | 'autre';
export type StatutActiviteExtraScolaire = 'active' | 'suspendue' | 'archivee';
export type StatutInscriptionActivite = 'inscrit' | 'liste_attente' | 'annule';
export type StatutPresenceActivite = 'present' | 'absent' | 'justifie';

export interface CreneauActiviteExtraScolaire {
  jour: string;
  heureDebut: string;
  heureFin: string;
}

export interface ActiviteExtraScolaire {
  _id: string;
  ecoleId: string;
  nom: string;
  categorie: CategorieActiviteExtraScolaire;
  description: string | null;
  lieu: string | null;
  encadrant: string | null;
  /** Compte Role.RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE affecté par la direction. */
  responsableId: string | null;
  /** Nom dérivé de `responsableId`, présent uniquement sur la vue parent. */
  responsableNom?: string | null;
  jours: string[];
  creneaux?: CreneauActiviteExtraScolaire[];
  heureDebut: string | null;
  heureFin: string | null;
  capacite: number;
  cout: number;
  statut: StatutActiviteExtraScolaire;
  inscritsCount?: number;
  listeAttenteCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface InscriptionActiviteExtraScolaire {
  _id: string;
  activiteId: string;
  eleveId: Eleve | string;
  statut: StatutInscriptionActivite;
  notes: string | null;
  createdAt: string;
}

export interface ExtraScolaireDashboard {
  activitesCount: number;
  activeCount: number;
  inscritsCount: number;
  listeAttenteCount: number;
  tauxRemplissage: number;
}

export interface ParentActiviteExtraScolaire {
  inscription: InscriptionActiviteExtraScolaire;
  activite: ActiviteExtraScolaire;
  eleve: Pick<Eleve, '_id' | 'prenom' | 'nom'>;
}

export interface CreateActivitePayload {
  nom: string;
  categorie: CategorieActiviteExtraScolaire;
  description?: string;
  lieu?: string;
  encadrant?: string;
  responsableId?: string | null;
  jours?: string[];
  creneaux?: CreneauActiviteExtraScolaire[];
  heureDebut?: string;
  heureFin?: string;
  capacite?: number;
  cout?: number;
}

export interface ActiviteExtraScolaireDetail extends ActiviteExtraScolaire {
  inscriptions: InscriptionActiviteExtraScolaire[];
}

export interface PresenceActiviteExtraScolaire {
  _id: string;
  activiteId: string;
  eleveId: Eleve | string;
  date: string;
  statut: StatutPresenceActivite;
  note: string | null;
  saisiPar: string;
}

export interface PresenceActiviteEntry {
  eleveId: string;
  statut: StatutPresenceActivite;
  note?: string;
}

@Injectable({ providedIn: 'root' })
export class ExtraScolaireApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/extra-scolaire`;

  dashboard() {
    return this.http.get<ExtraScolaireDashboard>(`${this.base}/dashboard`);
  }

  getParentActivites() {
    return this.http.get<ParentActiviteExtraScolaire[]>(`${this.base}/parent/activites`);
  }

  getActivites(
    filters: {
      statut?: StatutActiviteExtraScolaire | '';
      categorie?: CategorieActiviteExtraScolaire | '';
      q?: string;
    } = {},
  ) {
    let params = new HttpParams();
    if (filters.statut) params = params.set('statut', filters.statut);
    if (filters.categorie) params = params.set('categorie', filters.categorie);
    if (filters.q?.trim()) params = params.set('q', filters.q.trim());
    return this.http.get<ActiviteExtraScolaire[]>(`${this.base}/activites`, { params });
  }

  createActivite(payload: CreateActivitePayload) {
    return this.http.post<ActiviteExtraScolaire>(`${this.base}/activites`, payload);
  }

  updateActivite(
    id: string,
    payload: Partial<CreateActivitePayload> & { statut?: StatutActiviteExtraScolaire },
  ) {
    return this.http.patch<ActiviteExtraScolaire>(`${this.base}/activites/${id}`, payload);
  }

  archiveActivite(id: string) {
    return this.http.delete<ActiviteExtraScolaire>(`${this.base}/activites/${id}`);
  }

  getInscriptions(activiteId: string) {
    return this.http.get<InscriptionActiviteExtraScolaire[]>(
      `${this.base}/activites/${activiteId}/inscriptions`,
    );
  }

  inscrireEleve(activiteId: string, eleveId: string, notes?: string) {
    return this.http.post<InscriptionActiviteExtraScolaire>(
      `${this.base}/activites/${activiteId}/inscriptions`,
      { eleveId, notes },
    );
  }

  retirerEleve(activiteId: string, eleveId: string) {
    return this.http.delete<{ removed: boolean }>(
      `${this.base}/activites/${activiteId}/inscriptions/${eleveId}`,
    );
  }

  /** L'activité affectée au responsable connecté (Role.RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE). */
  getMonActivite() {
    return this.http.get<ActiviteExtraScolaireDetail>(`${this.base}/activites/mon-activite`);
  }

  getPresences(activiteId: string, date?: string) {
    let params = new HttpParams();
    if (date) params = params.set('date', date);
    return this.http.get<PresenceActiviteExtraScolaire[]>(
      `${this.base}/activites/${activiteId}/presences`,
      { params },
    );
  }

  signerPresences(activiteId: string, date: string, entries: PresenceActiviteEntry[]) {
    return this.http.post<{ upserted: number; modified: number; total: number }>(
      `${this.base}/activites/${activiteId}/presences`,
      { date, entries },
    );
  }
}
