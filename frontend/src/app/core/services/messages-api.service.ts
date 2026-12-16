import { sharedRead } from '../interceptors/shared-read.interceptor';
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { map } from 'rxjs';
import { environment } from '../../../environments/environment';

interface PagedMessages {
  items: Message[];
  total: number;
  page: number;
  limit: number;
}

export interface MessagesPage {
  items: Message[];
  total: number;
}

export interface Message {
  _id: string;
  expediteurId: string;
  expediteurEmail?: string;
  expediteurRole?: string;
  destinataireId: string;
  destinataireEmail?: string;
  destinataireRole?: string;
  sujet: string;
  corps: string;
  type?: 'texte' | 'vocal';
  audioUrl?: string | null;
  audioMimeType?: string | null;
  audioDurationSeconds?: number | null;
  audioSizeBytes?: number | null;
  lu: boolean;
  createdAt: string;
}

export interface SendMessageDto {
  ecoleId: string;
  destinataireId?: string;
  destinataireIds?: string[];
  sujet: string;
  corps: string;
}

export interface MessageRecipient {
  _id: string;
  email: string;
  nom: string | null;
  prenom: string | null;
  roles: string[];
  reason: string;
  channel: 'enseignant' | 'direction' | 'vie_scolaire' | 'general' | string;
}

@Injectable({ providedIn: 'root' })
export class MessagesApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/messages`;

  getInbox(ecoleId: string, page = 1, limit = 20) {
    const params = new HttpParams().set('ecoleId', ecoleId).set('page', page).set('limit', limit);
    return this.http
      .get<PagedMessages>(`${this.base}/inbox`, { params })
      .pipe(map((r): MessagesPage => ({ items: r.items, total: r.total })));
  }

  getSent(ecoleId: string, page = 1, limit = 20) {
    const params = new HttpParams().set('ecoleId', ecoleId).set('page', page).set('limit', limit);
    return this.http
      .get<PagedMessages>(`${this.base}/envoyes`, { params })
      .pipe(map((r): MessagesPage => ({ items: r.items, total: r.total })));
  }

  countUnread(ecoleId: string) {
    const params = new HttpParams().set('ecoleId', ecoleId);
    return this.http.get<{ nonLus: number; nonLusVocaux: number }>(`${this.base}/non-lus`, {
      params,
      context: sharedRead(true),
    });
  }

  getAllowedRecipients() {
    return this.http.get<MessageRecipient[]>(`${this.base}/destinataires`);
  }

  send(dto: SendMessageDto) {
    return this.http.post<Message>(this.base, dto);
  }

  sendVoice(dto: SendMessageDto & { audioDurationSeconds?: number }, audio: Blob) {
    const form = new FormData();
    form.append('ecoleId', dto.ecoleId);
    if (dto.destinataireIds?.length) {
      form.append('destinataireIds', dto.destinataireIds.join(','));
    }
    if (dto.destinataireId) form.append('destinataireId', dto.destinataireId);
    form.append('sujet', dto.sujet);
    form.append('corps', dto.corps || 'Message vocal DONISO');
    if (dto.audioDurationSeconds) {
      form.append('audioDurationSeconds', String(dto.audioDurationSeconds));
    }
    form.append('audio', audio, `message-vocal-${Date.now()}.webm`);
    return this.http.post<Message>(`${this.base}/vocal`, form);
  }

  markAsRead(id: string) {
    return this.http.patch<Message>(`${this.base}/${id}/lu`, {});
  }

  deleteMessage(id: string) {
    return this.http.delete(`${this.base}/${id}`);
  }
}
