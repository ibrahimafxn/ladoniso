import type { EtatRepas } from './cantine-repas-api.service';
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export type Repas = 'rien' | 'peu' | 'bien' | 'tout';
export type Sieste = 'aucune' | 'courte' | 'normale' | 'longue';
export type Humeur = 'triste' | 'neutre' | 'heureux' | 'excite' | 'fatigue';

export interface VieQuotidienne {
  cantineEtat?: EtatRepas;
  mealOnly?: boolean;
  _id: string;
  eleveId: string;
  ecoleId: string;
  date: string;
  repas: Repas | null;
  menuCantine: string[] | string | null;
  platPrincipal: string | null;
  accompagnement: string | null;
  dessert: string | null;
  boisson: string | null;
  sieste: Sieste | null;
  humeur: Humeur | null;
  activites: string[];
  commentaire: string | null;
  medicamentAdministre: boolean;
  noteMedicament: string | null;
  auteurId: string;
}

export interface VieQuotidienneHistoriqueItem extends VieQuotidienne {
  elevePrenom: string;
  eleveNom: string;
  sectionId: string | null;
}

export interface UpsertVqDto {
  ecoleId: string;
  eleveId: string;
  date: string;
  repas?: Repas | null;
  menuCantine?: string[];
  platPrincipal?: string | null;
  accompagnement?: string | null;
  dessert?: string | null;
  boisson?: string | null;
  sieste?: Sieste | null;
  humeur?: Humeur | null;
  activites?: string[];
  commentaire?: string | null;
  medicamentAdministre?: boolean;
  noteMedicament?: string | null;
}

@Injectable({ providedIn: 'root' })
export class VieQuotidienneApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/vie-quotidienne`;

  getByEleveDate(eleveId: string, date: string) {
    const params = new HttpParams().set('date', date);
    return this.http.get<VieQuotidienne | null>(`${this.base}/${eleveId}`, { params });
  }

  getByEleve(eleveId: string, opts?: { dateDebut?: string; dateFin?: string; limit?: number }) {
    let params = new HttpParams();
    if (opts?.dateDebut) params = params.set('dateDebut', opts.dateDebut);
    if (opts?.dateFin) params = params.set('dateFin', opts.dateFin);
    if (opts?.limit) params = params.set('limit', opts.limit);
    return this.http.get<VieQuotidienne[]>(`${this.base}/${eleveId}`, { params });
  }

  getByEcoleDate(ecoleId: string, date: string) {
    const params = new HttpParams().set('ecoleId', ecoleId).set('date', date);
    return this.http.get<VieQuotidienne[]>(`${this.base}/ecole`, { params });
  }

  getHistorique(
    ecoleId: string,
    opts?: { dateDebut?: string; dateFin?: string; sectionId?: string },
  ) {
    let params = new HttpParams().set('ecoleId', ecoleId);
    if (opts?.dateDebut) params = params.set('dateDebut', opts.dateDebut);
    if (opts?.dateFin) params = params.set('dateFin', opts.dateFin);
    if (opts?.sectionId) params = params.set('sectionId', opts.sectionId);
    return this.http.get<VieQuotidienneHistoriqueItem[]>(`${this.base}/historique`, { params });
  }

  upsert(dto: UpsertVqDto) {
    return this.http.post<VieQuotidienne>(this.base, dto);
  }
}
