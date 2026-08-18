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
  /**
   * Constats et décisions qui n'appartiennent qu'à la direction. Ils vivaient
   * déjà en base — alimentés par l'entretien d'inscription — mais aucun écran
   * ne les rendait ni ne permettait de les corriger.
   */
  asthme?: boolean | null;
  eczema?: boolean | null;
  vaccinationsAJour?: boolean | null;
  autorisationDoliprane?: boolean | null;
  seuilTemperatureDoliprane?: number | null;
  numeroAssuranceMaladie?: string | null;
  poids?: string | null;
  taille?: string | null;
  dateMesures?: string | null;
  updatedAt?: string | null;
  demandeParent?: SanteDemandeParentDto | null;
}

/**
 * Ce que la direction a le droit d'écrire.
 *
 * Volontairement distinct de `SanteDto` : le serveur refuse toute clé hors
 * périmètre (`forbidNonWhitelisted`), et renvoyer tel quel l'objet reçu en
 * lecture — `updatedAt` et `demandeParent` compris — se solderait par un 400.
 */
export type SanteDirectionPayload = Partial<
  Pick<
    SanteDto,
    | 'allergies'
    | 'pathologies'
    | 'traitements'
    | 'medecinContact'
    | 'asthme'
    | 'eczema'
    | 'vaccinationsAJour'
    | 'autorisationDoliprane'
    | 'seuilTemperatureDoliprane'
    | 'numeroAssuranceMaladie'
    | 'poids'
    | 'taille'
  >
>;

@Injectable({ providedIn: 'root' })
export class SanteApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/eleves`;

  getSante(eleveId: string) {
    return this.http.get<SanteDto | null>(`${this.base}/${eleveId}/sante`);
  }

  updateSante(eleveId: string, dto: SanteDirectionPayload) {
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
