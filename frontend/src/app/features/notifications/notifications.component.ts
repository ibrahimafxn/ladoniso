import { Component, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { RouterLink } from '@angular/router';
import { finalize, Subscription } from 'rxjs';
import {
  NotificationsApiService,
  AppNotification,
} from '../../core/services/notifications-api.service';
import { NotificationsRealtimeService } from '../../core/services/notifications-realtime.service';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import { ToastService } from '../../core/services/toast.service';

const TYPE_ICONS: Record<string, string> = {
  NOUVEAU_MESSAGE: '✉️',
  PRESENCE_ENREGISTREE: '✅',
  ABSENCE_ENREGISTREE: '📅',
  PHOTO_AJOUTEE: '📷',
  EVENEMENT_AJOUTE: '🗓️',
  DEVOIR_AJOUTE: '📝',
  NOUVEAU_ACQUIS: '🎯',
  CONSENTEMENT_EXPIRE: '🔐',
  EXPORT_DISPONIBLE: '📄',
  ALERTE_ACCES: '⚠️',
};

const PRIORITY_LABELS: Record<string, string> = {
  NORMALE: 'Normale',
  IMPORTANTE: 'Importante',
  URGENTE: 'Urgente',
};

@Component({
  selector: 'app-notifications',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './notifications.component.html',
  styleUrl: './notifications.component.scss',
})
export class NotificationsComponent implements OnInit, OnDestroy {
  private notifApi = inject(NotificationsApiService);
  private realtime = inject(NotificationsRealtimeService);
  private auth = inject(AuthService);
  readonly ts = inject(TranslationService);
  private location = inject(Location);
  private toast = inject(ToastService);

  goBack(): void {
    this.location.back();
  }

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  readonly Math = Math;

  notifications = signal<AppNotification[]>([]);
  loading = signal(true);
  marking = signal(false);
  total = signal(0);
  page = signal(1);
  readonly LIMIT = 20;
  private realtimeSub?: Subscription;

  ngOnInit(): void {
    this.load();
    this.realtimeSub = this.realtime.notification$.subscribe((notification) => {
      if (this.page() === 1) {
        this.notifications.update((list) => {
          if (list.some((item) => item._id === notification._id)) return list;
          return [notification, ...list].slice(0, this.LIMIT);
        });
      }
      this.total.update((total) => total + 1);
    });
  }

  ngOnDestroy(): void {
    this.realtimeSub?.unsubscribe();
  }

  load(): void {
    this.loading.set(true);
    this.notifApi
      .getAll(this.ecoleId, this.page(), this.LIMIT)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (res) => {
          this.notifications.set(res.items);
          this.total.set(res.total);
        },
        error: () => {},
      });
  }

  markRead(n: AppNotification): void {
    if (n.lue) return;
    this.notifications.update((list) =>
      list.map((x) => (x._id === n._id ? { ...x, lue: true } : x)),
    );
    this.notifApi.unreadCount.update((count) => Math.max(0, count - 1));
    this.notifApi.markAsRead(n._id).subscribe({
      next: (updated) => {
        this.notifications.update((list) => list.map((x) => (x._id === updated._id ? updated : x)));
      },
      error: () => {
        this.notifApi.refresh(this.ecoleId);
        this.load();
        this.toast.error(this.ts.t('notifications.erreurMarquage'));
      },
    });
  }

  markAll(): void {
    this.marking.set(true);
    this.notifApi
      .markAllAsRead(this.ecoleId)
      .pipe(finalize(() => this.marking.set(false)))
      .subscribe({
        next: () => {
          this.notifications.update((list) => list.map((n) => ({ ...n, lue: true })));
          this.notifApi.unreadCount.set(0);
        },
        error: () => {
          this.toast.error(this.ts.t('notifications.erreurMarquage'));
        },
      });
  }

  prev(): void {
    if (this.page() > 1) {
      this.page.update((p) => p - 1);
      this.load();
    }
  }
  next(): void {
    if (this.page() * this.LIMIT < this.total()) {
      this.page.update((p) => p + 1);
      this.load();
    }
  }

  icon(type: string): string {
    return TYPE_ICONS[type] ?? '🔔';
  }

  priorityLabel(priority?: string): string {
    return priority ? (PRIORITY_LABELS[priority] ?? priority) : PRIORITY_LABELS['NORMALE'];
  }

  formatDate(d: string): string {
    return new Date(d).toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'long',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
}
