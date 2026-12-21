import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, computed, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { finalize, Subscription } from 'rxjs';
import {
  NotificationsApiService,
  AppNotification,
} from '../../core/services/notifications-api.service';
import { NotificationsRealtimeService } from '../../core/services/notifications-realtime.service';
import { AuthService } from '../../core/auth/auth.service';
import { PreferencesService } from '../../core/services/preferences.service';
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
  VALIDATION_REQUISE: '📋',
};

const PRIORITY_LABELS: Record<string, string> = {
  NORMALE: 'Normale',
  IMPORTANTE: 'Importante',
  URGENTE: 'Urgente',
};

/**
 * Route de destination au clic sur une notification, par type. Reflète
 * `deepLinkFor()` côté backend (push.service.ts) pour un comportement
 * cohérent entre le tap d'une notif OS et le clic dans la liste in-app.
 */
export function routeFor(
  n: AppNotification,
): { path: string; queryParams?: Record<string, string> } | null {
  switch (n.type) {
    case 'NOUVEAU_MESSAGE':
      return { path: '/messages' };
    case 'PRESENCE_ENREGISTREE':
    case 'NOUVEAU_ACQUIS':
    case 'ABSENCE_ENREGISTREE':
    case 'RETARD_ENREGISTRE':
    case 'SORTIE_ENREGISTREE':
    case 'JUSTIFICATION_DEMANDEE':
      return { path: '/parent/dashboard' };
    case 'PHOTO_AJOUTEE':
      return { path: '/journal-de-vie' };
    case 'PHOTO_GALERIE_AJOUTEE':
      return { path: '/galerie' };
    case 'EVENEMENT_AJOUTE':
      return { path: '/agenda' };
    case 'DEVOIR_AJOUTE':
      return { path: '/parent/aide-maison' };
    case 'BULLETIN_PUBLIE':
      return { path: '/bulletins' };
    case 'PAIEMENT_ECHEANCE':
    case 'PAIEMENT_CONFIRME':
      return { path: '/mes-paiements' };
    case 'APPEL_NON_FAIT':
      return { path: '/presences' };
    case 'VALIDATION_REQUISE':
      return n.ressourceId
        ? { path: '/sante', queryParams: { eleve: n.ressourceId } }
        : { path: '/sante' };
    case 'DOSSIER_DEPOSE':
    case 'DOSSIER_MODIFIE_FAMILLE':
      return {
        path: n.ressourceId
          ? `/inscriptions/${encodeURIComponent(n.ressourceId)}`
          : '/inscriptions',
      };
    case 'DOSSIER_INSCRIT':
      return { path: '/parent/dashboard' };
    case 'CONSENTEMENT_EXPIRE':
      return { path: '/consentements' };
    case 'EXPORT_DISPONIBLE':
      return { path: '/profil' };
    case 'ALERTE_DECROCHAGE':
      return { path: '/alerte-decrochage' };
    case 'SIGE_SYNC_ECHEC':
      return { path: '/connecteur-sige' };
    case 'RAPPORT_DISPONIBLE':
      return { path: '/pilotage-national' };
    case 'INCIDENT_SECURITE':
    case 'INCIDENT_TECHNIQUE':
    case 'ECOLE_SILENCIEUSE':
    case 'ACCES_SENSIBLE':
    case 'ALERTE_ACCES':
      return { path: '/notifications' };
    default:
      return { path: '/notifications' };
  }
}

@Component({
  selector: 'app-notifications',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule, RouterLink],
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
  private preferences = inject(PreferencesService);
  private router = inject(Router);
  /** Mise en page Aurore (topbar/nav déjà affichés par la coque, cf. app.ts) */
  readonly auroreActive = computed(
    () => this.preferences.preferences().palette === 'aurore' && this.auth.hasRole('PARENT'),
  );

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

  open(n: AppNotification): void {
    this.markRead(n);
    const route = routeFor(n);
    if (!route) return;
    void this.router.navigate([route.path], {
      queryParams: route.queryParams,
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
