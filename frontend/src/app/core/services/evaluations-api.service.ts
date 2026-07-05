import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export type Trimestre = 'T1' | 'T2' | 'T3';

export type TypeEvaluation =
  | 'interrogation'
  | 'devoir'
  | 'composition'
  | 'participation'
  | 'examen_blanc';

export interface Evaluation {
  _id: string;
  ecoleId: string;
  eleveId: string;
  sectionId: string;
  matiere: string;
  type: TypeEvaluation;
  note: number;
  bareme: number;
  coefficient: number;
  trimestre: Trimestre;
  anneeScol: string;
  dateEval: string;
  commentaire: string | null;
  saisiPar: string;
}

export interface CreateEvaluationDto {
  eleveId: string;
  sectionId: string;
  matiere: string;
  type: TypeEvaluation;
  note: number;
  bareme?: number;
  coefficient?: number;
  trimestre: Trimestre;
  anneeScol: string;
  dateEval?: string;
  commentaire?: string;
}

export interface UpdateEvaluationDto {
  matiere?: string;
  type?: TypeEvaluation;
  note?: number;
  bareme?: number;
  coefficient?: number;
  commentaire?: string;
}

export interface MoyenneMatiere {
  matiere: string;
  moyenne: number;
  coefficient: number;
  notes: number;
}

export interface BulletinTrimestriel {
  format: 'notes';
  cycle: 'college' | 'lycee';
  niveau: string;
  eleveId: string;
  trimestre: Trimestre;
  anneeScol: string;
  parMatiere: MoyenneMatiere[];
  moyenneGenerale: number;
  rang: number | null;
  effectifClasse: number | null;
}

export type NiveauMaitriseBulletin = 'non_evalue' | 'en_cours' | 'acquis';

export interface LigneAcquisBulletin {
  code: string;
  domaine: string;
  competence: string;
  niveau: NiveauMaitriseBulletin;
  commentaire: string | null;
}

export interface DomaineAcquisBulletin {
  domaine: string;
  items: LigneAcquisBulletin[];
  acquis: number;
  enCours: number;
  nonEvalue: number;
  total: number;
}

export interface BulletinCompetences {
  format: 'competences';
  cycle: 'primaire';
  niveau: 'CP1' | 'CP2' | 'CE1' | 'CE2' | 'CM1' | 'CM2';
  eleveId: string;
  trimestre: Trimestre;
  anneeScol: string;
  periode: string;
  parDomaine: DomaineAcquisBulletin[];
  synthese: {
    acquis: number;
    enCours: number;
    nonEvalue: number;
    evalues: number;
    total: number;
    pourcentageAcquis: number;
  };
  sourceReferentiel: {
    organisme: 'MENA-DPFC';
    version: string;
    niveau: string;
    url: string;
    consulteLe: string;
  };
}

export type BulletinScolaire = BulletinTrimestriel | BulletinCompetences;

export interface ClassementRow {
  eleveId: string;
  moyenne: number;
  /** Nombre d'évaluations agrégées : 0 = élève non encore noté. */
  nbNotes: number;
  rang: number;
}

export const TRIMESTRE_LABELS: Record<Trimestre, string> = {
  T1: '1er Trimestre',
  T2: '2e Trimestre',
  T3: '3e Trimestre',
};

export const TYPE_EVAL_LABELS: Record<TypeEvaluation, string> = {
  interrogation: 'Interrogation',
  devoir: 'Devoir',
  composition: 'Composition',
  participation: 'Participation',
  examen_blanc: 'Examen blanc',
};

/** Mention pédagogique CI selon la moyenne /20. */
export function mention(moyenne: number): string {
  if (moyenne >= 16) return 'Très bien';
  if (moyenne >= 14) return 'Bien';
  if (moyenne >= 12) return 'Assez bien';
  if (moyenne >= 10) return 'Passable';
  if (moyenne >= 8) return 'Insuffisant';
  return 'Très insuffisant';
}

@Injectable({ providedIn: 'root' })
export class EvaluationsApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/evaluations`;

  create(dto: CreateEvaluationDto) {
    return this.http.post<Evaluation>(this.base, dto);
  }

  update(id: string, dto: UpdateEvaluationDto) {
    return this.http.put<Evaluation>(`${this.base}/${id}`, dto);
  }

  remove(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/${id}`);
  }

  findByEleve(eleveId: string, anneeScol: string, trimestre?: Trimestre) {
    let params = new HttpParams().set('anneeScol', anneeScol);
    if (trimestre) params = params.set('trimestre', trimestre);
    return this.http.get<Evaluation[]>(`${this.base}/eleve/${eleveId}`, { params });
  }

  getBulletin(eleveId: string, anneeScol: string, trimestre: Trimestre) {
    const params = new HttpParams().set('anneeScol', anneeScol).set('trimestre', trimestre);
    return this.http.get<BulletinScolaire>(`${this.base}/bulletin/${eleveId}`, { params });
  }

  classement(sectionId: string, anneeScol: string, trimestre: Trimestre) {
    const params = new HttpParams().set('anneeScol', anneeScol).set('trimestre', trimestre);
    return this.http.get<ClassementRow[]>(`${this.base}/classement/${sectionId}`, { params });
  }

  /** Télécharge le bulletin trimestriel au format PDF institutionnel. */
  getBulletinPdf(eleveId: string, anneeScol: string, trimestre: Trimestre) {
    const params = new HttpParams().set('anneeScol', anneeScol).set('trimestre', trimestre);
    return this.http.get(`${this.base}/bulletin/${eleveId}/pdf`, {
      params,
      responseType: 'blob',
    });
  }
}
