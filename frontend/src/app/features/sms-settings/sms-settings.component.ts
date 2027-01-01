import { ListSort, SortHeader } from '../../shared/sort/list-sort';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SmsApiService, SmsSettings, SmsLog } from '../../core/services/sms-api.service';
import { ToastService } from '../../core/services/toast.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

interface TriggerRow {
  key: keyof SmsSettings;
  /** Slug sous smsSettings.triggers.* pour label + description. */
  i18n: string;
}

@Component({
  selector: 'app-sms-settings',
  standalone: true,
  imports: [ListSort, SortHeader, ModuleBarComponent, CommonModule, FormsModule, ActionButtonDirective],
  templateUrl: './sms-settings.component.html',
  styleUrl: './sms-settings.component.scss',
})
export class SmsSettingsComponent implements OnInit {
  private smsApi = inject(SmsApiService);
  private toast = inject(ToastService);
  readonly ts = inject(TranslationService);

  /** Traduit `key`, ou retourne `fallback` si la clé est absente du bundle. */
  private tOr(key: string, fallback: string): string {
    const label = this.ts.t(key);
    return label === key ? fallback : label;
  }

  /** Valeurs issues du backend : on retombe sur la valeur brute si non traduite. */
  triggerLabel(trigger: string): string {
    const names: Record<string, string> = {
      ABSENCE: 'absence', MESSAGE: 'message', BULLETIN: 'bulletin',
      PAIEMENT_CONFIRME: 'paiementConfirme', PAIEMENT_RETARD: 'paiementRetard',
      COMPTE_CREE: 'compteCree', AGENDA_J1: 'agendaJ1',
    };
    return this.tOr(`smsSettings.triggers.${names[trigger] ?? trigger}.label`, trigger);
  }

  statusLabel(status: string): string {
    return this.tOr(`smsSettings.statuts.${status}`, status);
  }

  settings = signal<SmsSettings | null>(null);
  logs = signal<SmsLog[]>([]);
  loading = signal(true);
  saving = signal(false);
  errorMsg = signal<string | null>(null);
  activeTab = signal<'settings' | 'logs'>('settings');

  readonly triggers: TriggerRow[] = [
    { key: 'absenceEnabled', i18n: 'absence' },
    { key: 'paiementConfirmeEnabled', i18n: 'paiementConfirme' },
    { key: 'paiementRetardEnabled', i18n: 'paiementRetard' },
  ];

  logStatusClass = computed(() => (status: string) => {
    const map: Record<string, string> = {
      sent: 'sent',
      delivered: 'delivered',
      failed: 'failed',
      queued: 'queued',
    };
    return map[status] ?? '';
  });

  ngOnInit() {
    this.load();
  }

  load() {
    this.loading.set(true);
    this.smsApi.getSettings().subscribe({
      next: (s) => {
        this.settings.set(s);
        this.loading.set(false);
      },
      error: () => {
        this.errorMsg.set(this.ts.t('smsSettings.erreurChargement'));
        this.loading.set(false);
      },
    });
    this.smsApi.getLogs(50).subscribe({
      next: (l) => this.logs.set(l),
      error: () => {},
    });
  }

  toggle(key: keyof SmsSettings) {
    const s = this.settings();
    if (!s) return;
    this.settings.set({ ...s, [key]: !s[key] });
  }

  save() {
    const s = this.settings();
    if (!s || this.saving()) return;
    this.saving.set(true);
    this.smsApi.updateSettings(s).subscribe({
      next: (updated) => {
        this.settings.set(updated);
        this.saving.set(false);
        this.toast.show(this.ts.t('smsSettings.toastEnregistre'), 'success');
      },
      error: () => {
        this.saving.set(false);
        this.toast.show(this.ts.t('smsSettings.toastErreur'), 'error');
      },
    });
  }

  setTab(t: 'settings' | 'logs') {
    this.activeTab.set(t);
  }
}
