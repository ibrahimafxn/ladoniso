import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export type NiveauRisque = 'aucun' | 'surveille' | 'eleve';
export type CycleEleve = 'maternelle' | 'primaire' | 'college' | 'lycee' | null;

export interface FacteurRisque {
  code: string;
  libelle: string;
  contribution: number;
  detail: string;
}

export interface EvaluationRisque {
  eleveId: string;
  nom: string;
  cycle: CycleEleve;
  score: number;
  niveauRisque: NiveauRisque;
  facteurs: FacteurRisque[];
}

export interface ResumeCycle {
  cycle: CycleEleve;
  nbEleves: number;
  eleve: number;
  surveille: number;
}

export interface EwsEcole {
  meta: {
    format: string;
    ecoleId: string;
    anneeScol: string;
    generatedAt: string;
    fenetreRecenteJours: number;
    nbEleves: number;
  };
  resume: {
    eleve: number;
    surveille: number;
    aucun: number;
    parCycle: ResumeCycle[];
  };
  eleves: EvaluationRisque[];
}

@Injectable({ providedIn: 'root' })
export class EwsApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/ews`;

  /** Scores de risque de décrochage de l'école courante (US-IA-11). */
  evaluerEcole(anneeScol: string) {
    const params = new HttpParams().set('anneeScol', anneeScol);
    return this.http.get<EwsEcole>(`${this.base}/ecole`, { params });
  }

  /** Payload d'interopérabilité DOB Connect (secondaire, pseudonymisé). */
  dobConnect(anneeScol: string) {
    const params = new HttpParams().set('anneeScol', anneeScol);
    return this.http.get<Record<string, unknown>>(`${this.base}/dob-connect`, {
      params,
    });
  }
}
