import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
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
import {
  PushNotificationsService,
  type PushDeviceStatus,
} from '../../core/services/push-notifications.service';
import { TranslationService } from '../../core/services/translation.service';

interface PreferenceItem {
  key: NotificationSettingKey;
  icon: string;
  color: string;
  roles?: readonly string[];
  upcoming?: boolean;
}

const FAMILY = ['PARENT'];
const MANAGEMENT = ['DIRECTEUR', 'ADMIN'];
const ITEMS: PreferenceItem[] = [
  { key: 'presence', icon: '✓', color: 'green', roles: FAMILY },
  { key: 'absence', icon: '!', color: 'red', roles: FAMILY },
  { key: 'photo', icon: '◧', color: 'pink', roles: FAMILY },
  { key: 'message', icon: '✉', color: 'blue' },
  { key: 'evenement', icon: '◐', color: 'orange', roles: FAMILY },
  { key: 'acquis', icon: '★', color: 'indigo', roles: FAMILY },
  { key: 'paiement', icon: '₣', color: 'teal', roles: FAMILY },
  {
    key: 'administratif',
    icon: '⌂',
    color: 'gray',
    roles: [...FAMILY, ...MANAGEMENT, 'ENSEIGNANT', 'ATSEM'],
  },
  { key: 'devoir', icon: '✎', color: 'purple', roles: FAMILY },
  { key: 'bulletin', icon: '▣', color: 'indigo', roles: FAMILY },
  { key: 'securite', icon: '!', color: 'red', upcoming: true },
  {
    key: 'institutionnel',
    icon: '◆',
    color: 'yellow',
    roles: [...MANAGEMENT, 'ENSEIGNANT'],
    upcoming: true,
  },
];

@Component({
  selector: 'app-notification-settings',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule],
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

  private readonly roles: readonly string[] = this.auth.currentUser()?.roles ?? [];
  private readonly available = ITEMS.filter(
    (item) => !item.roles || item.roles.some((role) => this.roles.includes(role)),
  );
  readonly groups = [false, true].map((upcoming) => ({
    upcoming,
    items: this.available.filter((item) => !!item.upcoming === upcoming),
  }));
  private readonly userId = this.auth.currentUser()?.userId ?? '';
  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';

  settings = signal<NotificationSettings | null>(null);
  loading = signal(true);
  savingKey = signal<NotificationSettingKey | null>(null);
  pushLoading = signal(false);
  pushMessage = signal('');
  pushPermission = signal<PushDeviceStatus>('unsupported');
  error = signal('');
  private settingsSub?: Subscription;

  ngOnInit(): void {
    void this.refreshPushPermission();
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
    this.settings.set(null);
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
    if (!previous || this.savingKey()) return;
    this.settings.set({ ...previous, [key]: checked });
    this.savingKey.set(key);
    this.error.set('');

    this.notifApi
      .updateSettings(this.ecoleId, { [key]: checked })
      .pipe(finalize(() => this.savingKey.set(null)))
      .subscribe({
        next: (settings) => this.settings.set(settings),
        error: () => {
          this.settings.update((current) =>
            current ? { ...current, [key]: previous[key] } : previous,
          );
          this.error.set(this.ts.t('notificationSettings.errModif'));
        },
      });
  }

  async activatePush(): Promise<void> {
    this.pushLoading.set(true);
    this.pushMessage.set('');
    this.error.set('');
    try {
      const result = await this.push.activateWebPush(this.userId);
      if (!result.ok) this.error.set(this.ts.t('notificationSettings.activationFailed'));
    } catch {
      this.error.set(this.ts.t('notificationSettings.activationFailed'));
    } finally {
      await this.refreshPushPermission();
      this.pushLoading.set(false);
    }
  }

  async deactivatePush(): Promise<void> {
    this.pushLoading.set(true);
    this.pushMessage.set('');
    this.error.set('');
    try {
      await this.push.deactivateWebPush(this.userId);
      this.pushMessage.set(this.ts.t('notificationSettings.pushDesactivees'));
    } catch {
      this.error.set(this.ts.t('notificationSettings.errDesactivation'));
    } finally {
      await this.refreshPushPermission();
      this.pushLoading.set(false);
    }
  }

  pushStatusLabel(): string {
    return this.ts.t('notificationSettings.pushStatuts.' + this.pushPermission());
  }

  private async refreshPushPermission(): Promise<void> {
    this.pushPermission.set(await this.push.deviceStatus(this.userId));
  }
}
