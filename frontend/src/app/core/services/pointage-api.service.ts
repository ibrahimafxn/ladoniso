import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export interface PointageEntry {
  eleveId: string;
  prenom: string;
  nom: string;
  genre: string;
  photoMinioPath: string | null;
  heureArrivee: string | null;
  heureDepart: string | null;
}

export interface PointageHistoriqueEntry {
  _id: string;
  eleveId: string;
  prenom: string;
  nom: string;
  genre: string;
  date: string;
  heureArrivee: string | null;
  heureDepart: string | null;
}

@Injectable({ providedIn: 'root' })
export class PointageApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/pointage`;

  getBySection(sectionId: string | null, date: string) {
    let params = new HttpParams().set('date', date);
    if (sectionId) params = params.set('sectionId', sectionId);
    return this.http.get<PointageEntry[]>(this.base, { params });
  }

  pointerArrivee(eleveId: string, date: string) {
    return this.http.patch(`${this.base}/${eleveId}/arrivee`, null, {
      params: new HttpParams().set('date', date),
    });
  }

  pointerDepart(eleveId: string, date: string) {
    return this.http.patch(`${this.base}/${eleveId}/depart`, null, {
      params: new HttpParams().set('date', date),
    });
  }

  reset(eleveId: string, date: string) {
    return this.http.delete(`${this.base}/${eleveId}`, {
      params: new HttpParams().set('date', date),
    });
  }

  getHistorique(dateDebut: string, dateFin: string, sectionId?: string) {
    let params = new HttpParams().set('dateDebut', dateDebut).set('dateFin', dateFin);
    if (sectionId) params = params.set('sectionId', sectionId);
    return this.http.get<PointageHistoriqueEntry[]>(`${this.base}/historique`, { params });
  }
}
