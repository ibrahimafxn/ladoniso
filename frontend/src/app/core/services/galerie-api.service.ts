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
}
