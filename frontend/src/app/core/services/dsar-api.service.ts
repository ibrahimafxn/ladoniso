import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export type TypeDemandeDsar = 'RECTIFICATION' | 'OPPOSITION' | 'EFFACEMENT' | 'ACCES';
export type StatutDemandeDsar = 'EN_ATTENTE' | 'TRAITEE' | 'REFUSEE';

export interface DemandeDsar {
  id: string;
  type: TypeDemandeDsar;
  eleveId: string;
  objet: string;
  detail: string;
  motif: string;
  statut: StatutDemandeDsar;
  echeanceLegale: string;
  joursRestants: number;
  enRetard: boolean;
  urgent: boolean;
  traiteePar: string | null;
  traiteeLe: string | null;
  reponse: string;
}

export interface FileDsar {
  meta: { format: string; generatedAt: string; delaiLegalJours: number };
  synthese: { total: number; enAttente: number; enRetard: number; urgents: number };
  demandes: DemandeDsar[];
}

@Injectable({ providedIn: 'root' })
export class DsarApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/dsar`;

  /** File de traitement DPO de l'école (US-SEC-04). */
  getFile() {
    return this.http.get<FileDsar>(this.base);
  }

  /** Clôture / refus d'une demande. */
  traiter(id: string, statut: 'TRAITEE' | 'REFUSEE', reponse: string) {
    return this.http.patch<{ id: string; statut: string }>(`${this.base}/${id}`, {
      statut,
      reponse,
    });
  }
}
