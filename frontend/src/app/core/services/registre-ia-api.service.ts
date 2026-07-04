import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export interface FicheTraitementIa {
  id: string;
  nom: string;
  finalite: string;
  baseLegale: string;
  donneesUtilisees: string[];
  logique: string;
  explicabilite: string;
  humainDansLaBoucle: boolean;
  decisionAutomatisee: boolean;
  optOut: { disponible: boolean; modalite: string };
  hebergement: string;
  version: string;
  derniereRevue: string;
}

export interface RegistreIa {
  meta: {
    format: string;
    generatedAt: string;
    nbTraitements: number;
    principe: string;
    cadre: string;
  };
  traitements: FicheTraitementIa[];
}

@Injectable({ providedIn: 'root' })
export class RegistreIaApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/registre-ia`;

  /** Registre complet des traitements IA (US-SEC-05). */
  getRegistre() {
    return this.http.get<RegistreIa>(this.base);
  }

  /** Notice de transparence d'un traitement (vue utilisateur). */
  getFiche(id: string) {
    return this.http.get<FicheTraitementIa>(`${this.base}/${id}`);
  }
}
