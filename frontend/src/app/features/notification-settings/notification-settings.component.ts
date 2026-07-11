import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { finalize, Subscription } from 'rxjs';
import {
  NotificationSettingKey,
  NotificationSettings,
  NotificationsApiService,
} from '../../core/services/notifications-api.service';
import { NotificationsRealtimeService } from '../../core/services/notifications-realtime.service';
import { AuthService } from '../../core/auth/auth.service';
import { PushNotificationsService } from '../../core/services/push-notifications.service';
import { TranslationService } from '../../core/services/translation.service';

interface PreferenceItem {
  key: NotificationSettingKey;
  icon: string;
  color:
    | 'blue'
    | 'green'
    | 'orange'
    | 'red'
    | 'purple'
    | 'gray'
    | 'teal'
    | 'pink'
    | 'indigo'
    | 'yellow';
}

const ITEMS: PreferenceItem[] = [
  {
    key: 'presence',
    icon: '✓',
    color: 'green',
  },
  {
    key: 'absence',
    icon: '!',
    color: 'red',
  },
  {
    key: 'photo',
    icon: '◧',
    color: 'pink',
  },
  {
    key: 'message',
    icon: '✉',
    color: 'blue',
  },
  {
    key: 'evenement',
    icon: '◐',
    color: 'orange',
  },
  {
    key: 'devoir',
    icon: '✎',
    color: 'purple',
  },
  {
    key: 'bulletin',
    icon: '▣',
    color: 'indigo',
  },
  {
    key: 'paiement',
    icon: '₣',
    color: 'teal',
  },
  {
    key: 'securite',
    icon: '!',
    color: 'red',
  },
  {
    key: 'administratif',
    icon: '⌂',
    color: 'gray',
  },
  {
    key: 'institutionnel',
    icon: '◆',
    color: 'yellow',
  },
];

const DEFAULT_SETTINGS: NotificationSettings = {
  presence: true,
  absence: true,
  photo: true,
  message: true,
  evenement: true,
  devoir: true,
  bulletin: true,
  paiement: true,
  securite: true,
  administratif: true,
  institutionnel: true,
};

@Component({
  selector: 'app-notification-settings',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './notification-settings.component.html',
  styleUrl: './notification-settings.component.scss',
})
export class NotificationSettingsComponent implements OnInit, OnDestroy {
  readonly ts = inject(TranslationService);

  itemLabel(key: string): string {
    return this.ts.t(`notificationSettings.items.${key}.label`);
  }

  itemDetail(key: string): string {
    return this.ts.t(`notificationSettings.items.${key}.detail`);
  }
  private notifApi = inject(NotificationsApiService);
  private realtime = inject(NotificationsRealtimeService);
  private auth = inject(AuthService);
  private location = inject(Location);
  private push = inject(PushNotificationsService);

  goBack(): void {
    this.location.back();
  }

  readonly items = ITEMS;
  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';

  settings = signal<NotificationSettings>(DEFAULT_SETTINGS);
  loading = signal(true);
  savingKey = signal<NotificationSettingKey | null>(null);
  pushLoading = signal(false);
  pushMessage = signal('');
  pushPermission = signal<NotificationPermission | 'unsupported'>('unsupported');
  error = signal('');
  private settingsSub?: Subscription;

  ngOnInit(): void {
    this.refreshPushPermission();
    this.load();
    this.settingsSub = this.realtime.settingsUpdated$.subscribe((settings) => {
      this.settings.set(settings);
    });
  }

  ngOnDestroy(): void {
    this.settingsSub?.unsubscribe();
  }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    this.notifApi
      .getSettings(this.ecoleId)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (settings) => this.settings.set(settings),
        error: () => this.error.set(this.ts.t('notificationSettings.errPrefs')),
      });
  }

  toggle(key: NotificationSettingKey, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    const previous = this.settings();
    this.settings.set({ ...previous, [key]: checked });
    this.savingKey.set(key);
    this.error.set('');

    this.notifApi
      .updateSettings(this.ecoleId, { [key]: checked })
      .pipe(finalize(() => this.savingKey.set(null)))
      .subscribe({
        next: (settings) => this.settings.set(settings),
        error: () => {
          this.settings.set(previous);
          this.error.set(this.ts.t('notificationSettings.errModif'));
        },
      });
  }

  activatePush(): void {
    this.pushLoading.set(true);
    this.pushMessage.set('');
    this.error.set('');
    this.push
      .activateWebPush()
      .then((result) => {
        this.pushMessage.set(result.message);
        if (!result.ok) this.error.set(result.message);
        this.refreshPushPermission();
      })
      .catch((error: unknown) => {
        this.error.set(this.describePushError(error));
        this.refreshPushPermission();
      })
      .finally(() => this.pushLoading.set(false));
  }

  deactivatePush(): void {
    this.pushLoading.set(true);
    this.pushMessage.set('');
    this.push
      .deactivateWebPush()
      .then(() => {
        this.pushMessage.set(this.ts.t('notificationSettings.pushDesactivees'));
        this.refreshPushPermission();
      })
      .catch(() => this.error.set(this.ts.t('notificationSettings.errDesactivation')))
      .finally(() => this.pushLoading.set(false));
  }

  pushStatusLabel(): string {
    const permission = this.pushPermission();
    if (permission === 'granted') return this.ts.t('notificationSettings.pushStatuts.granted');
    if (permission === 'denied') return this.ts.t('notificationSettings.pushStatuts.denied');
    if (permission === 'default') return this.ts.t('notificationSettings.pushStatuts.default');
    return this.ts.t('notificationSettings.pushStatuts.unsupported');
  }

  canActivatePush(): boolean {
    const permission = this.pushPermission();
    return permission === 'default' || permission === 'granted';
  }

  private refreshPushPermission(): void {
    this.pushPermission.set(this.push.webPushPermission());
  }

  private describePushError(error: unknown): string {
    if (error instanceof Error && error.message) return error.message;
    return 'Activation des notifications impossible pour le moment.';
  }
}
