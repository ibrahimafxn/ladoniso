import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export type NiveauMaitrise = 'non_evalue' | 'en_cours' | 'acquis';

export interface Acquis {
  _id: string;
  eleveId: string;
  competence: string;
  domaine: string | null;
  niveau: NiveauMaitrise;
  periode: string;
  commentaire?: string | null;
}

export interface SyntheseEleveRow {
  eleveId: string;
  prenom: string;
  nom: string;
  sectionId: string | null;
  acquis: number;
  enCours: number;
  nonEvalue: number;
  total: number;
  pct: number;
}

export interface SyntheseSection {
  eleves: SyntheseEleveRow[];
  totaux: { acquis: number; enCours: number; nonEvalue: number; total: number };
}

export interface UpsertAcquisDto {
  eleveId: string;
  competence: string;
  domaine?: string;
  niveau: NiveauMaitrise;
  periode: string;
  ecoleId: string;
}

export interface RadarDomaineRow {
  domaine: string;
  acquis: number;
  enCours: number;
  nonEvalue: number;
  total: number;
  pct: number;
}

export interface RadarSectionData {
  periode: string;
  nbEleves: number;
  domaines: RadarDomaineRow[];
}

export interface AssistantPedagogique {
  eleveId: string;
  periode: string;
  resume: string;
  progression: { total: number; acquis: number; enCours: number; nonEvalue: number; pct: number };
  parDomaine: Array<{
    domaine: string;
    acquis: number;
    enCours: number;
    nonEvalue: number;
    total: number;
  }>;
  priorites: Array<{
    competence: string;
    domaine: string;
    niveau: NiveauMaitrise;
    commentaire: string | null;
  }>;
  suggestions: Array<{
    competence: string;
    domaine: string;
    niveau: NiveauMaitrise;
    activites: string[];
    ressources: string[];
  }>;
}

@Injectable({ providedIn: 'root' })
export class AcquisApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/acquis`;

  getByEleve(eleveId: string, periode?: string) {
    const url = periode
      ? `${this.base}/${eleveId}?periode=${encodeURIComponent(periode)}`
      : `${this.base}/${eleveId}`;
    return this.http.get<Acquis[]>(url);
  }

  upsert(dto: UpsertAcquisDto) {
    return this.http.post<Acquis>(this.base, dto);
  }

  delete(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/${id}`);
  }

  getSyntheseSection(ecoleId: string, periode: string, sectionId?: string) {
    let url = `${this.base}/synthese-section?ecoleId=${ecoleId}&periode=${periode}`;
    if (sectionId) url += `&sectionId=${sectionId}`;
    return this.http.get<SyntheseSection>(url);
  }

  getRadarSection(periode: string, sectionId?: string) {
    let url = `${this.base}/radar-section?periode=${encodeURIComponent(periode)}`;
    if (sectionId) url += `&sectionId=${encodeURIComponent(sectionId)}`;
    return this.http.get<RadarSectionData>(url);
  }

  getAssistantPedagogique(eleveId: string, periode: string) {
    return this.http.get<AssistantPedagogique>(
      `${this.base}/${eleveId}/assistant?periode=${encodeURIComponent(periode)}`,
    );
  }
}
