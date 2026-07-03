import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export type ZoneDonnees = 'CI' | 'CEDEAO' | 'HORS_ZONE' | 'INCONNU';

export interface ComposantResidence {
  id: string;
  nom: string;
  categorie: 'stockage' | 'sous_traitant';
  donnees: string;
  endpoint: string;
  zone: ZoneDonnees;
  zoneDeclaree: boolean;
  chiffrement: string;
  conforme: boolean;
}

export interface TableauResidence {
  meta: { format: string; generatedAt: string; cadre: string; note: string };
  synthese: {
    nbComposants: number;
    nbConformes: number;
    nbNonConformes: number;
    nbNonDeclares: number;
    conforme: boolean;
  };
  composants: ComposantResidence[];
}

@Injectable({ providedIn: 'root' })
export class DataResidencyApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/data-residency`;

  /** Tableau de bord de résidence des données (US-SEC-06). */
  getTableauBord() {
    return this.http.get<TableauResidence>(this.base);
  }

  /** Attestation de résidence datée (exportable). */
  getAttestation() {
    return this.http.get<Record<string, unknown>>(`${this.base}/attestation`);
  }
}
