import type { Section } from './sections-api.service';
import type { Eleve } from './eleves-api.service';
export interface Affectation {
  sectionId: string;
  libelle: string;
  coefficient: number;
  enseignants: string[];
}
export interface ProgrammeCours {
  sections: Section[];
  eleves: Eleve[];
  enseignants: { _id: string; nom: string; prenom: string }[];
  suggestions: Record<string, string[]>;
  cours: (Omit<Affectation, 'enseignants'> & { _id: string; enseignants?: string[] })[];
}
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export type Trimestre = 'T1' | 'T2' | 'T3';

export type TypeEvaluation =
  | 'interrogation'
  | 'devoir'
  | 'composition'
  | 'participation'
  | 'exercice'
  | 'examen'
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
  eleveId: string;
  trimestre: Trimestre;
  anneeScol: string;
  parMatiere: MoyenneMatiere[];
  moyenneGenerale: number;
  rang: number | null;
  effectifClasse: number | null;
}

export interface BulletinCompetences {
  format: 'competences';
  cycle: 'maternelle' | 'primaire';
  anneeScol: string;
  trimestre: Trimestre;
  eleveId: string;
  parDomaine: Array<{
    domaine: string;
    items: Array<{
      code: string;
      competence: string;
      niveau: 'acquis' | 'en_cours' | 'non_evalue';
      commentaire: string | null;
    }>;
  }>;
  synthese: { acquis: number; enCours: number; nonEvalue: number; total: number };
}

export type BulletinScolaire = BulletinCompetences | (BulletinTrimestriel & { format: 'notes' });

export interface StatutPeriode {
  anneeScol: string;
  trimestre: Trimestre;
  cloturee: boolean;
}

export interface ClassementRow {
  eleveId: string;
  moyenne: number;
  /** Nombre d'évaluations agrégées : 0 = élève non encore noté. */
  nbNotes: number;
  rang: number | null;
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
  exercice: 'Exercice',
  examen: 'Examen',
  examen_blanc: 'Examen blanc',
};

/**
 * Mention pédagogique CI selon la moyenne /20.
 * Retourne un slug i18n (`mentions20.*`), traduit au point d'affichage.
 */
export function mentionKey(moyenne: number): string {
  if (moyenne >= 16) return 'tresBien';
  if (moyenne >= 14) return 'bien';
  if (moyenne >= 12) return 'assezBien';
  if (moyenne >= 10) return 'passable';
  if (moyenne >= 8) return 'insuffisant';
  return 'tresInsuffisant';
}

@Injectable({ providedIn: 'root' })
export class EvaluationsApiService {
  private http = inject(HttpClient);
  programme(anneeScol: string) {
    return this.http.get<ProgrammeCours>(this.base + '/cours', { params: { anneeScol } });
  }

  affecter(dto: Affectation & { anneeScol: string }) {
    return this.http.put(this.base + '/cours', dto);
  }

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

  /** Télécharge le bulletin trimestriel au format PDF officiel (style DECO). */
  getBulletinPdf(eleveId: string, anneeScol: string, trimestre: Trimestre) {
    const params = new HttpParams().set('anneeScol', anneeScol).set('trimestre', trimestre);
    return this.http.get(`${this.base}/bulletin/${eleveId}/pdf`, {
      params,
      responseType: 'blob',
    });
  }

  /** Le trimestre est-il clôturé (verrouillé par le directeur) ? */
  statutPeriode(anneeScol: string, trimestre: Trimestre) {
    const params = new HttpParams().set('anneeScol', anneeScol).set('trimestre', trimestre);
    return this.http.get<StatutPeriode>(`${this.base}/periode/statut`, { params });
  }

  /** Clôture le trimestre : plus aucune note ne pourra être créée/corrigée. Réservé DIRECTEUR/ADMIN. */
  cloturerPeriode(anneeScol: string, trimestre: Trimestre) {
    return this.http.post<{ _id: string }>(`${this.base}/periode/cloture`, {
      anneeScol,
      trimestre,
    });
  }

  /** Rouvre un trimestre clôturé. Réservé DIRECTEUR/ADMIN. */
  rouvrirPeriode(anneeScol: string, trimestre: Trimestre) {
    const params = new HttpParams().set('anneeScol', anneeScol).set('trimestre', trimestre);
    return this.http.delete<{ rouvert: boolean }>(`${this.base}/periode/cloture`, { params });
  }
}
