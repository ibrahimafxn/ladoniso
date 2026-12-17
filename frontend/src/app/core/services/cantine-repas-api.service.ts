import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export type EtatRepas = 'mange' | 'partiel' | 'non_mange' | 'absent';

export interface MealJournal {
  events: { at: string; actor: string; closed: boolean }[];
  changes: {
    at: string;
    actor: string;
    student: string;
    before: EtatRepas | null;
    after: EtatRepas;
    noteBefore: string | null;
    noteAfter: string | null;
  }[];
}

export interface CantineRepasEntry {
  revision: number;
  eleveId: string;
  prenom: string;
  nom: string;
  genre: string;
  photoMinioPath: string | null;
  etat: EtatRepas | null;
  notes: string | null;
}

export interface CantineRepasHistoriqueEntry {
  _id: string;
  eleveId: string;
  prenom: string;
  nom: string;
  genre: string;
  date: string;
  etat: EtatRepas;
  notes: string | null;
}

@Injectable({ providedIn: 'root' })
export class CantineRepasApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/cantine/repas`;

  status(date: string) {
    return this.http.get<{ closed: boolean }>(this.base + '/journee', { params: { date } });
  }
  changeDay(date: string, closed: boolean) {
    return this.http.patch<{ closed: boolean }>(this.base + '/journee', { date, closed });
  }
  journal(date: string) {
    return this.http.get<MealJournal>(this.base + '/journal', { params: { date } });
  }
  states(date: string) {
    return this.http.get<Pick<CantineRepasEntry, 'eleveId' | 'etat' | 'revision'>[]>(
      this.base + '/etats',
      { params: { date } },
    );
  }

  getBySection(sectionId: string | null, date: string) {
    let params = new HttpParams().set('date', date);
    if (sectionId) params = params.set('sectionId', sectionId);
    return this.http.get<CantineRepasEntry[]>(this.base, { params });
  }

  saisir(eleveId: string, date: string, etat: EtatRepas, notes?: string | null, revision?: number) {
    return this.http.patch<{ revision: number }>(
      `${this.base}/${eleveId}`,
      { etat, notes, revision },
      {
        params: new HttpParams().set('date', date),
      },
    );
  }

  marquerSectionMange(sectionId: string, date: string) {
    return this.http.patch<{ marques: number }>(`${this.base}/marquer-section-mange`, {
      sectionId,
      date,
    });
  }

  getHistorique(dateDebut: string, dateFin: string, sectionId?: string) {
    let params = new HttpParams().set('dateDebut', dateDebut).set('dateFin', dateFin);
    if (sectionId) params = params.set('sectionId', sectionId);
    return this.http.get<CantineRepasHistoriqueEntry[]>(`${this.base}/historique`, { params });
  }
}
