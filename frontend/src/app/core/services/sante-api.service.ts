import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export interface SanteDemandeParentDto {
  allergies: string | null;
  pathologies: string | null;
  traitements: string | null;
  medecinContact: string | null;
  submittedAt?: string | null;
  statut: 'en_attente';
}

export interface SanteDto {
  allergies: string | null;
  pathologies: string | null;
  traitements: string | null;
  medecinContact: string | null;
  updatedAt?: string | null;
  demandeParent?: SanteDemandeParentDto | null;
}

@Injectable({ providedIn: 'root' })
export class SanteApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/eleves`;

  getSante(eleveId: string) {
    return this.http.get<SanteDto | null>(`${this.base}/${eleveId}/sante`);
  }

  updateSante(eleveId: string, dto: SanteDto) {
    return this.http.put<SanteDto>(`${this.base}/${eleveId}/sante`, dto);
  }

  proposerCorrectionParent(eleveId: string, dto: SanteDto) {
    return this.http.post<SanteDemandeParentDto>(
      `${this.base}/${eleveId}/sante/proposition-parent`,
      dto,
    );
  }

  accepterDemandeParent(eleveId: string) {
    return this.http.post<SanteDto>(`${this.base}/${eleveId}/sante/demande-parent/accepter`, {});
  }

  rejeterDemandeParent(eleveId: string) {
    return this.http.post<SanteDto>(`${this.base}/${eleveId}/sante/demande-parent/rejeter`, {});
  }
}
