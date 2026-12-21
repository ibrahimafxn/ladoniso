import { Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';
import { SpreadsheetImportApi, SpreadsheetResult } from './spreadsheet-import-api';

export interface LigneImport {
  ligne: number;
  prenom: string;
  nom: string;
  dateNaissance: string;
  genre: string;
  classe: string;
  nationalite: string;
  erreurs: string[];
  valide: boolean;
}

export interface ResultatImport extends SpreadsheetResult<LigneImport> {
  doublons: number;
}

@Injectable({ providedIn: 'root' })
export class ElevesImportApiService extends SpreadsheetImportApi<ResultatImport> {
  protected readonly endpoint = `${environment.apiUrl}/eleves/import`;
  protected readonly filename = 'modele-import-eleves.xlsx';
}
