import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export interface SmsSettings {
  absenceEnabled: boolean;
  messageEnabled: boolean;
  bulletinEnabled: boolean;
  paiementRetardEnabled: boolean;
  paiementConfirmeEnabled: boolean;
  compteCreéEnabled: boolean;
  agendaJ1Enabled: boolean;
  senderId: string;
}

export interface SmsLog {
  _id: string;
  telephone: string;
  message: string;
  trigger: string;
  status: 'queued' | 'sent' | 'delivered' | 'failed';
  errorMessage: string | null;
  sentAt: string;
}

@Injectable({ providedIn: 'root' })
export class SmsApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/sms`;

  getSettings() {
    return this.http.get<SmsSettings>(`${this.base}/settings`);
  }

  updateSettings(patch: Partial<SmsSettings>) {
    return this.http.patch<SmsSettings>(`${this.base}/settings`, patch);
  }

  getLogs(limit = 100) {
    return this.http.get<SmsLog[]>(`${this.base}/logs?limit=${limit}`);
  }
}
