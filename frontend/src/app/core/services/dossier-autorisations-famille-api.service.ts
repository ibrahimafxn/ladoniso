import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';

export interface AutorisationsFamille {
  vaccinationsAJour: boolean | null;
  autorisationDoliprane: boolean | null;
  droitImage: boolean | null;
  activitesSorties: boolean | null;
  retraitParPersonnesAutorisees: boolean | null;
  initiationIslamique: boolean | null;
  reglementInterieurAccepte: boolean | null;
}

export type AutorisationFamilleCle = keyof AutorisationsFamille;

export type MajAutorisationsFamille = Partial<
  Record<AutorisationFamilleCle, boolean>
>;

export interface AutorisationsFamilleVue {
  modifiable: boolean;
  autorisations: AutorisationsFamille;
}

@Injectable({ providedIn: 'root' })
export class DossierAutorisationsFamilleApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/portail-famille/dossiers`;

  lire(dossierId: string) {
    return this.http.get<AutorisationsFamilleVue>(
      `${this.base}/${encodeURIComponent(dossierId)}/autorisations`,
    );
  }

  mettreAJour(dossierId: string, patch: MajAutorisationsFamille) {
    return this.http.patch<AutorisationsFamilleVue>(
      `${this.base}/${encodeURIComponent(dossierId)}/autorisations`,
      patch,
    );
  }
}
