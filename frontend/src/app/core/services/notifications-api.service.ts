import type { Subscription } from 'rxjs';
import { sharedRead } from '../interceptors/shared-read.interceptor';
import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { NotificationsRealtimeService } from './notifications-realtime.service';

export interface AppNotification {
  _id: string;
  type: string;
  priorite?: 'NORMALE' | 'IMPORTANTE' | 'URGENTE';
  titre: string;
  corps: string;
  lue: boolean;
  createdAt: string;
  ressourceId?: string | null;
}

export interface NotifPage {
  items: AppNotification[];
  total: number;
  page: number;
  limit: number;
}

export type NotificationSettingKey =
  | 'presence'
  | 'absence'
  | 'photo'
  | 'message'
  | 'evenement'
  | 'devoir'
  | 'acquis'
  | 'bulletin'
  | 'paiement'
  | 'securite'
  | 'administratif'
  | 'institutionnel';

export type NotificationSettings = Record<NotificationSettingKey, boolean>;

@Injectable({ providedIn: 'root' })
export class NotificationsApiService {
  private http = inject(HttpClient);
  private realtime = inject(NotificationsRealtimeService);
  private base = `${environment.apiUrl}/notifications`;

  readonly unreadCount = signal(0);

  constructor() {
    this.realtime.notification$.subscribe((notification) => {
      if (!notification.lue) this.unreadCount.update((count) => count + 1);
    });
  }

  getAll(ecoleId: string, page = 1, limit = 20) {
    const params = new HttpParams().set('ecoleId', ecoleId).set('page', page).set('limit', limit);
    return this.http.get<NotifPage>(this.base, { params });
  }

  countUnread(ecoleId: string) {
    const params = new HttpParams().set('ecoleId', ecoleId);
    return this.http.get<{ nonLues: number }>(`${this.base}/non-lues`, {
      params,
      context: sharedRead(true),
    });
  }

  markAsRead(id: string) {
    return this.http.patch<AppNotification>(`${this.base}/${id}/lue`, {});
  }

  markResourceAsRead(id: string) {
    return this.http.patch<{ updated: number }>(`${this.base}/ressource/${id}/lue`, {});
  }

  markResourcesAsRead(ids: string[]) {
    return this.http.patch<{ updated: number }>(`${this.base}/ressources/lue`, { ids });
  }

  markAllAsRead(ecoleId: string) {
    const params = new HttpParams().set('ecoleId', ecoleId);
    return this.http.patch<{ updated: number }>(`${this.base}/lue-tout`, {}, { params });
  }

  getSettings(ecoleId: string) {
    const params = new HttpParams().set('ecoleId', ecoleId);
    return this.http.get<NotificationSettings>(`${this.base}/settings`, { params });
  }

  updateSettings(ecoleId: string, patch: Partial<NotificationSettings>) {
    const params = new HttpParams().set('ecoleId', ecoleId);
    return this.http.patch<NotificationSettings>(`${this.base}/settings`, patch, { params });
  }

  private pendingCount?: Subscription;

  refresh(ecoleId: string): void {
    this.pendingCount?.unsubscribe();
    if (!ecoleId) {
      this.unreadCount.set(0);
      return;
    }
    this.pendingCount = this.countUnread(ecoleId).subscribe({
      next: (r) => this.unreadCount.set(r.nonLues),
      error: () => {},
    });
  }
}
