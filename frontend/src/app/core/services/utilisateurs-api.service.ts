import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export type RoleStaff = 'ENSEIGNANT' | 'ATSEM' | 'SURVEILLANT' | 'DIRECTEUR' | 'ADMIN';

export interface UtilisateurStaff {
  _id: string;
  email: string;
  nom: string | null;
  prenom: string | null;
  roles: string[];
  createdAt: string;
  photoUrl: string | null;
}

export interface CreateUtilisateurDto {
  email: string;
  password: string;
  nom?: string;
  prenom?: string;
  roles: RoleStaff[];
  ecoleId: string;
}

@Injectable({ providedIn: 'root' })
export class UtilisateursApiService {
  private http = inject(HttpClient);

  list(role?: string) {
    const url = `${environment.apiUrl}/users${role ? '?role=' + role : ''}`;
    return this.http.get<UtilisateurStaff[]>(url);
  }

  listEnseignants() {
    return this.http.get<UtilisateurStaff[]>(`${environment.apiUrl}/users/enseignants`);
  }

  create(dto: CreateUtilisateurDto) {
    return this.http.post<{ userId: string; email: string; roles: string[] }>(
      `${environment.apiUrl}/auth/register`,
      dto,
    );
  }

  resetPassword(userId: string, password: string) {
    return this.http.patch(`${environment.apiUrl}/users/${userId}/reset-password`, { password });
  }

  update(userId: string, dto: { nom?: string; prenom?: string; email?: string; roles?: string[] }) {
    return this.http.patch<UtilisateurStaff>(`${environment.apiUrl}/users/${userId}`, dto);
  }

  delete(userId: string) {
    return this.http.delete(`${environment.apiUrl}/users/${userId}`);
  }

  /** Téléverse une photo de profil pour un membre du personnel (DIRECTEUR/ADMIN). */
  uploadPhoto(userId: string, photo: File) {
    const formData = new FormData();
    formData.append('photo', photo);
    return this.http.post<{ photoUrl: string }>(
      `${environment.apiUrl}/users/${userId}/photo`,
      formData,
    );
  }
}
