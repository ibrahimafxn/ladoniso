import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export type TypeResponsable = 'pere' | 'mere' | 'tuteur';

export interface ResponsableLegal {
  emailConnexion?: string | null;
  versionCompte?: string;
  id?: string | null;
  type: TypeResponsable;
  prenom: string;
  nom: string;
  telephone?: string | null;
  email?: string | null;
  adresse?: string | null;
  situationFamiliale?: string | null;
  autoriteParentale: boolean;
  userId?: string | null;
}

/** Profil courant réutilisable d'un compte famille. */
export interface ParentProfile {
  schemaVersion: 1;
  userId: string;
  prenom: string | null;
  nom: string | null;
  email: string;
  telephone: string | null;
  qualite: TypeResponsable | null;
  adresse: string | null;
  situationFamiliale: string | null;
  autoriteParentale: boolean | null;
}

export interface ParentCompte {
  _id: string;
  email: string;
  nom: string | null;
  prenom: string | null;
  roles: string[];
  createdAt: string;
  responsableType?: TypeResponsable | null;
}

export interface CreateParentDto {
  prenom?: string;
  nom?: string;
  email: string;
  password?: string;
  responsableId: string;
}

@Injectable({ providedIn: 'root' })
export class FamilleApiService {
  private http = inject(HttpClient);
  private base = (eleveId: string) => `${environment.apiUrl}/eleves/${eleveId}/famille`;

  getResponsables(eleveId: string) {
    return this.http.get<ResponsableLegal[]>(this.base(eleveId));
  }

  updateResponsables(eleveId: string, responsablesLegaux: ResponsableLegal[]) {
    return this.http.put<ResponsableLegal[]>(this.base(eleveId), {
      responsablesLegaux: responsablesLegaux.map(({ emailConnexion: _connexion, ...r }) => r),
    });
  }

  getParents(eleveId: string) {
    return this.http.get<ParentCompte[]>(`${this.base(eleveId)}/parents`);
  }

  createParent(eleveId: string, dto: CreateParentDto) {
    return this.http.post<{ userId: string; email: string; linked: boolean }>(
      `${this.base(eleveId)}/parents`,
      dto,
    );
  }

  unlinkParent(eleveId: string, userId: string) {
    return this.http.delete(`${this.base(eleveId)}/parents/${userId}`);
  }

  listAllParents() {
    return this.http.get<ParentCompte[]>(`${environment.apiUrl}/parents`);
  }

  listUsers(role?: string) {
    const url = `${environment.apiUrl}/users${role ? '?role=' + role : ''}`;
    return this.http.get<ParentCompte[]>(url);
  }

  /** Source de préremplissage des nouvelles inscriptions. */
  getMyParentProfile() {
    return this.http.get<ParentProfile>(`${environment.apiUrl}/parent-profile/me`);
  }

  updateMyParentProfile(
    patch: Partial<
      Pick<
        ParentProfile,
        'telephone' | 'qualite' | 'adresse' | 'situationFamiliale' | 'autoriteParentale'
      >
    >,
  ) {
    return this.http.patch<ParentProfile>(`${environment.apiUrl}/parent-profile/me`, patch);
  }
}
