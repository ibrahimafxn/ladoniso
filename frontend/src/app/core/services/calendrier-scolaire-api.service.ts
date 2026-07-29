import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export type TypeFermeture =
  | 'VACANCES'
  | 'JOUR_FERIE'
  | 'PONT'
  | 'FERMETURE_EXCEPTIONNELLE';

export const TYPE_FERMETURE_LABELS: Record<TypeFermeture, string> = {
  VACANCES: 'Vacances',
  JOUR_FERIE: 'Jour férié',
  PONT: 'Pont',
  FERMETURE_EXCEPTIONNELLE: 'Fermeture exceptionnelle',
};

export const TYPE_FERMETURE_EMOJIS: Record<TypeFermeture, string> = {
  VACANCES: '🏖️',
  JOUR_FERIE: '🎌',
  PONT: '🌉',
  FERMETURE_EXCEPTIONNELLE: '⚠️',
};

export interface PeriodeFermeture {
  _id: string;
  ecoleId: string;
  anneeScolaireCode: string;
  libelle: string;
  type: TypeFermeture;
  dateDebut: string;
  dateFin: string;
  recurrenceAnnuelle: boolean;
  excluPresences: boolean;
  visibleAgenda: boolean;
  origine: 'SAISIE_DIRECTION' | 'CALENDRIER_NATIONAL';
  evenementId: string | null;
  creePar: string;
}

export interface CreatePeriodeFermetureDto {
  anneeScolaireCode: string;
  libelle: string;
  type: TypeFermeture;
  dateDebut: string;
  dateFin: string;
  recurrenceAnnuelle?: boolean;
  excluPresences?: boolean;
  visibleAgenda?: boolean;
}

@Injectable({ providedIn: 'root' })
export class CalendrierScolaireApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/calendrier-scolaire`;

  getByEcole(anneeScolaireCode?: string) {
    let params = new HttpParams();
    if (anneeScolaireCode) params = params.set('anneeScolaireCode', anneeScolaireCode);
    return this.http.get<PeriodeFermeture[]>(this.base, { params });
  }

  create(dto: CreatePeriodeFermetureDto) {
    return this.http.post<PeriodeFermeture>(this.base, dto);
  }

  update(id: string, dto: Partial<CreatePeriodeFermetureDto>) {
    return this.http.put<PeriodeFermeture>(`${this.base}/${id}`, dto);
  }

  remove(id: string) {
    return this.http.delete(`${this.base}/${id}`);
  }
}
