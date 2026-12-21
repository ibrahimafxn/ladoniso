import { Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';
import { SpreadsheetImportApi, SpreadsheetResult } from './spreadsheet-import-api';

export interface LigneImportEnseignant {
  ligne: number;
  prenom: string;
  nom: string;
  email: string;
  telephone: string;
  motDePasse: string | null;
  motDePasseGenere: boolean;
  erreurs: string[];
  valide: boolean;
}

export type ResultatImportEnseignants = SpreadsheetResult<LigneImportEnseignant>;

@Injectable({ providedIn: 'root' })
export class EnseignantsImportApiService extends SpreadsheetImportApi<ResultatImportEnseignants> {
  protected readonly endpoint = `${environment.apiUrl}/users/enseignants/import`;
  protected readonly filename = 'modele-import-enseignants.xlsx';
}
