import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';

/**
 * Niveau d'une compétence du référentiel.
 * Couvre tous les cycles du système éducatif ivoirien (préscolaire → terminale).
 * Aligné sur `NiveauSection` de sections-api.service.ts.
 */
export type NiveauSection =
  | 'NIDO'
  | 'NIDO+'
  | 'TPS'
  | 'PS'
  | 'MS'
  | 'GS' // Maternelle
  | 'CP'
  | 'CP1'
  | 'CP2'
  | 'CE1'
  | 'CE2'
  | 'CM1'
  | 'CM2' // Primaire
  | '6e'
  | '5e'
  | '4e'
  | '3e' // Collège
  | '2nde'
  | '1ere'
  | 'Tle'; // Lycée

export interface CompetenceRef {
  _id: string;
  ecoleId: string;
  niveau: NiveauSection;
  domaine: string | null;
  libelle: string;
  ordre: number;
  photos?: string[];
}

export interface CreateCompetenceRefPayload {
  ecoleId: string;
  niveau: NiveauSection;
  domaine?: string;
  libelle: string;
  ordre?: number;
}

export interface ApplyReferentielPayload {
  ecoleId: string;
  eleveId: string;
  niveau: NiveauSection;
  periode: string;
}

@Injectable({ providedIn: 'root' })
export class ReferentielApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/referentiel`;

  getAll(ecoleId: string, niveau?: NiveauSection) {
    let params = new HttpParams().set('ecoleId', ecoleId);
    if (niveau) params = params.set('niveau', niveau);
    return this.http.get<CompetenceRef[]>(this.base, { params });
  }

  create(payload: CreateCompetenceRefPayload) {
    return this.http.post<CompetenceRef>(this.base, payload);
  }

  update(id: string, payload: Partial<Pick<CompetenceRef, 'libelle' | 'domaine' | 'ordre'>>) {
    return this.http.put<CompetenceRef>(`${this.base}/${id}`, payload);
  }

  remove(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/${id}`);
  }

  apply(payload: ApplyReferentielPayload) {
    return this.http.post<{ inserted: number; total: number }>(`${this.base}/apply`, payload);
  }

  repairDomaines(ecoleId: string) {
    return this.http.post<{ fixed: number }>(`${this.base}/repair-domaines?ecoleId=${ecoleId}`, {});
  }

  seed(ecoleId: string) {
    return this.http.post<{ inserted: number; skipped?: boolean; count?: number }>(
      `${environment.apiUrl}/referentiel/seed?ecoleId=${ecoleId}`,
      {},
    );
  }

  resetSeedMenaCI(ecoleId: string) {
    return this.http.post<{ inserted: number; source: string; cycles: string[] }>(
      `${environment.apiUrl}/referentiel/reset-seed-mena-ci?ecoleId=${ecoleId}`,
      {},
    );
  }

  addPhoto(id: string, file: File) {
    const fd = new FormData();
    fd.append('file', file);
    return this.http.post<{ photos: string[] }>(`${this.base}/${id}/photo`, fd);
  }

  removePhoto(id: string, minioPath: string) {
    const params = new HttpParams().set('path', minioPath);
    return this.http.delete<{ photos: string[] }>(`${this.base}/${id}/photo`, { params });
  }

  getPhotoUrl(id: string, minioPath: string) {
    const params = new HttpParams().set('path', minioPath);
    return this.http.get<{ url: string }>(`${this.base}/${id}/photo-url`, { params });
  }
}
