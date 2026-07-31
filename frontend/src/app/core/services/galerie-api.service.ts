import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export interface GaleriePhoto {
  _id: string;
  ecoleId: string;
  sectionId: string | null;
  eleveId: string | null;
  album: string;
  url: string;
  thumbnailUrl: string | null;
  type: 'photo' | 'video';
  mimeType: string | null;
  legende: string | null;
  uploadedBy: string;
  createdAt: string;
}

@Injectable({ providedIn: 'root' })
export class GalerieApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/galerie`;

  getByEcole(ecoleId: string, sectionId?: string, eleveId?: string) {
    let params = new HttpParams().set('ecoleId', ecoleId);
    if (sectionId) params = params.set('sectionId', sectionId);
    if (eleveId) params = params.set('eleveId', eleveId);
    return this.http.get<GaleriePhoto[]>(this.base, { params });
  }

  addPhoto(formData: FormData) {
    return this.http.post<GaleriePhoto>(this.base, formData);
  }

  delete(id: string) {
    return this.http.delete(`${this.base}/${id}`);
  }

  deleteAlbum(album: string) {
    return this.http.delete<{ deleted: boolean; count: number }>(`${this.base}/albums`, {
      body: { album },
    });
  }

  createPartageToken(ecoleId: string, album: string) {
    return this.http.post<{ token: string; expiresAt: string }>(`${this.base}/partage`, {
      ecoleId,
      album,
    });
  }

  getAlbumPartage(token: string) {
    const base = `${environment.apiUrl}/galerie-partage`;
    return this.http.get<GaleriePhoto[]>(`${base}/${token}`);
  }

  // ── Favoris ────────────────────────────────────────────────────────────

  listFavoris() {
    return this.http.get<string[]>(`${this.base}/favoris`);
  }

  addFavori(id: string) {
    return this.http.post<{ ok: true }>(`${this.base}/${id}/favoris`, {});
  }

  removeFavori(id: string) {
    return this.http.delete<{ ok: true }>(`${this.base}/${id}/favoris`);
  }

  // ── Badge nouveauté ────────────────────────────────────────────────────

  getDerniereVisite() {
    return this.http.get<{ lastVisitAt: string | null }>(`${this.base}/derniere-visite`);
  }

  marquerVisite() {
    return this.http.post<{ lastVisitAt: string }>(`${this.base}/derniere-visite`, {});
  }

  // ── Téléchargement ────────────────────────────────────────────────────

  downloadPhoto(id: string) {
    return this.http.get(`${this.base}/${id}/download`, {
      responseType: 'blob',
      observe: 'response',
    });
  }

  downloadAlbum(album: string) {
    return this.http.get(`${this.base}/albums/${encodeURIComponent(album)}/download`, {
      responseType: 'blob',
      observe: 'response',
    });
  }
}
