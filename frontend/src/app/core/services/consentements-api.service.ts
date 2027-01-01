import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export interface Consentement {
  accord: boolean;
  dateSignature: string | null;
  fichierSigneUrl?: string | null;
  dateRetrait: string | null;
}

export interface CreateConsentementDto {
  eleveId: string;
  accord: boolean;
  fichierSigneUrl?: string;
}

/** Les sept consentements du dossier papier (US-INS-10). */
export type TypeConsentement =
  | 'DROIT_IMAGE'
  | 'INITIATION_RELIGIEUSE'
  | 'ACTIVITES_SORTIES'
  | 'RETRAIT_PAR_TIERS'
  | 'SOINS_URGENCE'
  | 'ADMINISTRATION_DOLIPRANE'
  | 'REGLEMENT_INTERIEUR';

/**
 * `NON_RENSEIGNE` n'est PAS un refus : l'absence de réponse et le refus
 * explicite n'ont pas les mêmes conséquences, et les afficher pareil
 * prêterait au parent une décision qu'il n'a pas prise.
 */
export type StatutConsentement = 'ACCORDE' | 'REFUSE' | 'RETIRE' | 'NON_RENSEIGNE';

export interface EvenementConsentement {
  action: 'ACCORD' | 'REFUS' | 'RETRAIT';
  le: string;
  par: string | null;
  documentVersion: string | null;
  motif: string | null;
}

export interface ConsentementDetaille {
  type: TypeConsentement;
  libelle: string;
  statut: StatutConsentement;
  actif: boolean;
  documentVersion: string | null;
  dateSignature: string | null;
  dateRetrait: string | null;
  motifRetrait: string | null;
  signataireNom: string | null;
  parametres: Record<string, unknown> | null;
  historique: EvenementConsentement[];
}

export type CodeDocumentEcole =
  | 'REGLEMENT_INTERIEUR'
  | 'DOSSIER_INFORMATION'
  | 'GRILLE_TARIFAIRE'
  | 'LISTE_TROUSSEAU';

export interface DocumentEcole {
  code: CodeDocumentEcole;
  libelle: string;
  version: string;
  dateMAJ: string | null;
  actif: boolean;
}

@Injectable({ providedIn: 'root' })
export class ConsentsApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/consentements`;
  private registre = `${environment.apiUrl}/registre-consentements`;

  /** Les sept consentements d'un élève, y compris ceux jamais renseignés. */
  registreParEleve(eleveId: string) {
    return this.http.get<ConsentementDetaille[]>(`${this.registre}/${encodeURIComponent(eleveId)}`);
  }

  enregistrer(payload: {
    eleveId: string;
    type: TypeConsentement;
    accord: boolean;
    signataireNom?: string;
    motif?: string;
    seuilTemperature?: number;
  }) {
    return this.http.post<ConsentementDetaille & {message?: string}>(this.registre, payload);
  }

  retirer(eleveId: string, type: TypeConsentement, motif?: string) {
    return this.http.delete<{ message: string }>(
      `${this.registre}/${encodeURIComponent(eleveId)}/${encodeURIComponent(type)}`,
      { body: { motif } },
    );
  }

  documents() {
    return this.http.get<DocumentEcole[]>(`${this.registre}/documents`);
  }

  definirDocument(code: CodeDocumentEcole, version: string) {
    return this.http.post<DocumentEcole>(`${this.registre}/documents`, {
      code,
      version,
    });
  }

  getByEleve(eleveId: string) {
    return this.http.get<Consentement | null>(`${this.base}/${eleveId}`);
  }

  create(dto: CreateConsentementDto) {
    return this.http.post<Consentement>(this.base, dto);
  }

  revoke(eleveId: string) {
    return this.http.delete<{ message: string }>(`${this.base}/${eleveId}`);
  }
}
