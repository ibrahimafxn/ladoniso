import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export interface Echeance {
  code: string;
  montant: number | null;
  dateLimite: string;
}
export interface Formule {
  formule: string;
  juinInscription: boolean;
  echeances: Echeance[];
}
export interface TarifNiveau {
  niveau: string;
  inscription: number | null;
  reinscription: number | null;
  formules: Formule[];
}
export type Plan = 'MENSUEL' | 'TRIMESTRIEL' | 'ANNUEL';
export interface ConfigurationGrille {
  anneeScol: string;
  versionBase: number;
  niveaux: TarifNiveau[];
  remiseFratrie: { active: boolean; seuilEnfants: number; montantParPlan: Record<Plan, number> };
  penaliteRetard: {
    active: boolean;
    montant: number;
    heureLimite: string;
    toleranceMinutes: number;
  };
}
export interface VersionGrille {
  version: number;
  statut: 'BROUILLON' | 'PUBLIEE' | 'ARCHIVEE';
  createdAt?: string;
}
export interface EditionGrille extends ConfigurationGrille {
  niveauxProposes?: string[];
  version: number;
  historique: VersionGrille[];
  modele: TarifNiveau[];
}

@Injectable({ providedIn: 'root' })
export class GrillesTarifairesApiService {
  private http = inject(HttpClient);
  private url = environment.apiUrl + '/frais/grilles';

  edition(anneeScol: string, version?: number) {
    return this.http.get<EditionGrille>(this.url + '/edition', {
      params: version ? { anneeScol, version } : { anneeScol },
    });
  }

  enregistrer(
    { anneeScol, versionBase, niveaux, remiseFratrie, penaliteRetard }: ConfigurationGrille,
    publier: boolean,
  ) {
    return this.http.post<VersionGrille>(this.url, {
      anneeScol,
      versionBase,
      niveaux,
      remiseFratrie,
      penaliteRetard,
      publier,
    });
  }
}
