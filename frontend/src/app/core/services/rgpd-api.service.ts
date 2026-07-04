import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export interface RectificationDto {
  eleveId: string;
  champ: string;
  valeurSouhaitee: string;
  motif: string;
}

export interface RectificationReponse {
  message: string;
  statut: string;
  echeanceLegale: string;
}

@Injectable({ providedIn: 'root' })
export class RgpdApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/rgpd`;

  exportPortabilite(eleveId: string) {
    return this.http.get<Record<string, unknown>>(`${this.base}/export/${eleveId}`);
  }

  exportPortabilitePdf(eleveId: string) {
    return this.http.get(`${this.base}/export/${eleveId}/pdf`, { responseType: 'blob' });
  }

  /** Art.16 — demande de rectification (entre en file de traitement < 30 j). */
  rectification(dto: RectificationDto) {
    return this.http.post<RectificationReponse>(`${this.base}/rectification`, dto);
  }

  /** Art.21 — droit d'opposition sur un module. */
  opposition(eleveId: string, module: string, motif: string) {
    return this.http.post<{ message: string }>(`${this.base}/opposition`, {
      eleveId,
      module,
      motif,
    });
  }
}
