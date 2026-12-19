import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export type NiveauMaitrise = 'non_evalue' | 'en_cours' | 'acquis';

/** Une compétence évaluée (registre préscolaire). */
export interface CarnetCompetence {
  libelle: string;
  niveau: NiveauMaitrise | string;
}

export interface CarnetDomaine {
  domaine: string;
  competences: CarnetCompetence[];
}

export interface CarnetPeriodeCompetences {
  periode: string;
  domaines: CarnetDomaine[];
}

/** Registre A — compétences (maternelle / préscolaire). */
export interface RegistreCompetences {
  periodes: CarnetPeriodeCompetences[];
}

/** Une ligne de bulletin trimestriel (registre primaire→terminale). */
export interface CarnetBulletin {
  details?: Array<{
    matiere: string;
    type: string;
    note: number;
    bareme: number;
    coefficient: number;
    dateEval: string;
  }>;
  anneeScol: string;
  trimestre: string;
  moyenneGenerale: number;
  rang: number | null;
  effectifClasse: number | null;
}

/** Registre B — notes (primaire → terminale). */
export interface RegistreNotes {
  bulletins: CarnetBulletin[];
}

export interface CarnetObservation {
  id: string;
  eleveId: string;
  auteurId: string;
  auteurNom: string | null;
  cycle: string;
  periode: string;
  texte: string;
  visibleParent: boolean;
  valideePar: string | null;
  valideeAt: string | null;
}

export interface CarnetParcours {
  anneeScol: string | null;
  niveau: string | null;
  cycle: string | null;
  sectionId: string | null;
}

/** Dossier longitudinal unifié renvoyé par GET /eleve/:id/dossier (V2-22-02). */
export interface DossierCarnet {
  eleve: { id: string; prenom: string; nom: string; cycleActuel: string | null };
  parcours: CarnetParcours[];
  registreCompetences: RegistreCompetences;
  registreNotes: RegistreNotes;
  observations: CarnetObservation[];
  generatedAt: string;
}

@Injectable({ providedIn: 'root' })
export class CarnetApiService {
  private http = inject(HttpClient);
  // Le carnet numérique est une fonctionnalité v2-only (cf. docs/API_VERSIONING.md) :
  // aucun équivalent v1, on cible donc explicitement api/v2.
  private base = `${environment.apiUrl.replace('/api/v1', '/api/v2')}/carnet-numerique`;

  /** Dossier longitudinal d'un élève (accès asserté côté serveur : école/parent/section). */
  getDossier(eleveId: string) {
    return this.http.get<DossierCarnet>(`${this.base}/eleve/${eleveId}/dossier`);
  }

  /** Carnet officiel PDF (n'expose que les observations validées). */
  getDossierPdf(eleveId: string) {
    return this.http.get(`${this.base}/eleve/${eleveId}/dossier/pdf`, { responseType: 'blob' });
  }
}
