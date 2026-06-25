import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export interface LigneSige {
  CODE_ETAB: string;
  NOM_ETAB: string;
  VILLE: string;
  REGION_DRENA: string;
  TYPE_GESTION: string;
  TYPE_ETAB: string;
  CODE_IEPP: string;
  NUMERO_AGREMENT: string;
  STATUT: string;
  CYCLES_COUVERTS: string;
  NB_ELEVES_TOTAL: number;
  NB_ELEVES_G: number;
  NB_ELEVES_F: number;
  TAUX_FILLES_PCT: number;
  NB_ENSEIGNANTS: number;
  RATIO_E_M: number | null;
  MOYENNE_GENERALE: number | null;
  TAUX_RECOUVREMENT_PCT: number | null;
}

export interface ApercuSige {
  meta: {
    format: string;
    anneeScol: string;
    dateGeneration: string;
    nbEtablissements: number;
    nbEleves: number;
    nbEnseignants: number;
    emetteur: string;
    cible: string;
  };
  etablissements: LigneSige[];
}

/** Score qualité d'un établissement (US-SIGE-08). */
export interface QualiteEtablissement {
  codeEtab: string;
  nom: string;
  region: string | null;
  completude: number;
  fraicheur: number;
  coherence: number;
  scoreGlobal: number;
  bloquant: boolean;
  champsManquants: string[];
  anomalies: string[];
  joursDepuisMaj: number | null;
}

export interface QualiteRegion {
  region: string;
  nbEcoles: number;
  completude: number;
  fraicheur: number;
  coherence: number;
  scoreGlobal: number;
  nbBloquants: number;
}

export interface QualiteSige {
  meta: {
    format: string;
    anneeScol: string;
    region: string | null;
    generatedAt: string;
    nbEtablissements: number;
    seuilBloquantCoherence: number;
  };
  global: {
    completude: number;
    fraicheur: number;
    coherence: number;
    scoreGlobal: number;
    nbBloquants: number;
  };
  parRegion: QualiteRegion[];
  etablissements: QualiteEtablissement[];
}

@Injectable({ providedIn: 'root' })
export class ConnecteurSigeApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/connecteur-sige`;

  getApercu(anneeScol: string) {
    const params = new HttpParams().set('anneeScol', anneeScol);
    return this.http.get<ApercuSige>(`${this.base}/apercu`, { params });
  }

  /** Indice de qualité de la donnée remontée au SIGE (US-SIGE-08). */
  getQualite(anneeScol: string, region?: string) {
    let params = new HttpParams().set('anneeScol', anneeScol);
    if (region) params = params.set('region', region);
    return this.http.get<QualiteSige>(`${this.base}/qualite`, { params });
  }

  getSchema() {
    return this.http.get<Record<string, unknown>>(`${this.base}/schema`);
  }

  getDelta(since?: string) {
    let params = new HttpParams();
    if (since) params = params.set('since', since);
    return this.http.get<Record<string, unknown>>(`${this.base}/delta`, { params });
  }

  /** Renvoie l'URL absolue d'export, à pointer dans une balise <a download>. */
  exportUrl(anneeScol: string, format: 'csv' | 'xml' | 'json'): string {
    return `${this.base}/export?anneeScol=${encodeURIComponent(anneeScol)}&format=${format}`;
  }

  /**
   * Télécharge le fichier en respectant le token JWT (le navigateur ne
   * peut pas l'attacher via un simple href). On passe par fetch + Blob.
   */
  async telecharger(
    anneeScol: string,
    format: 'csv' | 'xml' | 'json',
    token: string,
  ): Promise<void> {
    const res = await fetch(this.exportUrl(anneeScol, format), {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error(`Export refusé : ${res.status}`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `export-sige-${anneeScol.replace('/', '-')}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }
}
