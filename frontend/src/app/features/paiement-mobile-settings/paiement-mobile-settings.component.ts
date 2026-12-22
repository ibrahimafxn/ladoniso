import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  PaiementsMobileApiService,
  PaiementMobileSettings,
  PaiementMobileProvider,
} from '../../core/services/paiements-mobile-api.service';
import { ToastService } from '../../core/services/toast.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

@Component({
  selector: 'app-paiement-mobile-settings',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule, FormsModule, ActionButtonDirective],
  templateUrl: './paiement-mobile-settings.component.html',
  styleUrl: './paiement-mobile-settings.component.scss',
})
export class PaiementMobileSettingsComponent implements OnInit {
  private api = inject(PaiementsMobileApiService);
  private toast = inject(ToastService);
  readonly ts = inject(TranslationService);
  private location = inject(Location);

  settings = signal<PaiementMobileSettings | null>(null);
  loading = signal(true);
  saving = signal(false);
  errorMsg = signal<string | null>(null);

  /** Champs de secrets — jamais pré-remplis avec la valeur existante. */
  provider: PaiementMobileProvider = 'paystack';
  cinetpaySiteId = '';
  cinetpayApiKey = '';
  cinetpaySecretKey = '';

  paystackSecretKey = '';
  paystackPublicKey = '';

  paydunyaSandboxMasterKey = '';
  paydunyaSandboxPrivateKey = '';
  paydunyaSandboxToken = '';
  paydunyaProductionMasterKey = '';
  paydunyaProductionPrivateKey = '';
  paydunyaProductionToken = '';

  tauxCommission = 1.5;

  goBack(): void {
    this.location.back();
  }

  ngOnInit() {
    this.load();
  }

  load() {
    this.loading.set(true);
    this.api.getSettings().subscribe({
      next: (s) => {
        this.settings.set(s);
        this.provider = s.provider;
        this.cinetpaySiteId = s.cinetpaySiteId ?? '';
        this.tauxCommission = this.tauxCommissionPour(s.provider, s);
        this.loading.set(false);
      },
      error: () => {
        this.errorMsg.set(this.ts.t('paiementMobileSettings.erreurChargement'));
        this.loading.set(false);
      },
    });
  }

  toggleActif() {
    const s = this.settings();
    if (!s) return;
    this.settings.set({ ...s, actif: !s.actif });
  }

  setMode(mode: 'sandbox' | 'production') {
    const s = this.settings();
    if (!s) return;
    this.settings.set({ ...s, mode });
  }

  setProvider(p: PaiementMobileProvider) {
    this.provider = p;
    if (this.settings()) {
      this.tauxCommission = this.tauxCommissionPour(p, this.settings()!);
    }
  }

  private tauxCommissionPour(
    provider: PaiementMobileProvider,
    s: Pick<
      PaiementMobileSettings,
      'tauxCommissionCinetpay' | 'tauxCommissionPaystack' | 'tauxCommissionPaydunya'
    >,
  ): number {
    if (provider === 'paystack') return s.tauxCommissionPaystack;
    if (provider === 'paydunya') return s.tauxCommissionPaydunya;
    return s.tauxCommissionCinetpay;
  }

  setFraisSupportesParParents(value: boolean) {
    const s = this.settings();
    if (!s) return;
    this.settings.set({ ...s, fraisSupportesParParents: value });
  }

  private paydunyaModePret(mode: 'sandbox' | 'production', s: PaiementMobileSettings): boolean {
    if (mode === 'sandbox') {
      return (
        s.paydunyaSandboxConfigure ||
        !!(
          this.paydunyaSandboxMasterKey.trim() &&
          this.paydunyaSandboxPrivateKey.trim() &&
          this.paydunyaSandboxToken.trim()
        )
      );
    }

    return (
      s.paydunyaProductionConfigure ||
      !!(
        this.paydunyaProductionMasterKey.trim() &&
        this.paydunyaProductionPrivateKey.trim() &&
        this.paydunyaProductionToken.trim()
      )
    );
  }

  save() {
    const s = this.settings();
    if (!s || this.saving()) return;

    if (this.provider === 'cinetpay' && !this.cinetpaySiteId.trim()) {
      this.toast.show(this.ts.t('paiementMobileSettings.siteIdRequis'), 'error');
      return;
    }

    if (this.provider === 'paydunya' && s.actif && !this.paydunyaModePret(s.mode, s)) {
      this.toast.show(this.ts.t('paiementMobileSettings.paydunyaCredentialsRequis'), 'error');
      return;
    }

    this.saving.set(true);
    this.api
      .updateSettings({
        actif: s.actif,
        mode: s.mode,
        provider: this.provider,
        fraisSupportesParParents: s.fraisSupportesParParents,
        tauxCommissionPaystack:
          this.provider === 'paystack' ? Number(this.tauxCommission) : undefined,
        tauxCommissionCinetpay:
          this.provider === 'cinetpay' ? Number(this.tauxCommission) : undefined,
        tauxCommissionPaydunya:
          this.provider === 'paydunya' ? Number(this.tauxCommission) : undefined,
        cinetpaySiteId: this.cinetpaySiteId.trim(),
        ...(this.cinetpayApiKey.trim() ? { cinetpayApiKey: this.cinetpayApiKey.trim() } : {}),
        ...(this.cinetpaySecretKey.trim()
          ? { cinetpaySecretKey: this.cinetpaySecretKey.trim() }
          : {}),
        ...(this.paystackSecretKey.trim()
          ? { paystackSecretKey: this.paystackSecretKey.trim() }
          : {}),
        ...(this.paystackPublicKey.trim()
          ? { paystackPublicKey: this.paystackPublicKey.trim() }
          : {}),
        ...(this.paydunyaSandboxMasterKey.trim()
          ? { paydunyaSandboxMasterKey: this.paydunyaSandboxMasterKey.trim() }
          : {}),
        ...(this.paydunyaSandboxPrivateKey.trim()
          ? { paydunyaSandboxPrivateKey: this.paydunyaSandboxPrivateKey.trim() }
          : {}),
        ...(this.paydunyaSandboxToken.trim()
          ? { paydunyaSandboxToken: this.paydunyaSandboxToken.trim() }
          : {}),
        ...(this.paydunyaProductionMasterKey.trim()
          ? { paydunyaProductionMasterKey: this.paydunyaProductionMasterKey.trim() }
          : {}),
        ...(this.paydunyaProductionPrivateKey.trim()
          ? { paydunyaProductionPrivateKey: this.paydunyaProductionPrivateKey.trim() }
          : {}),
        ...(this.paydunyaProductionToken.trim()
          ? { paydunyaProductionToken: this.paydunyaProductionToken.trim() }
          : {}),
      })
      .subscribe({
        next: (updated) => {
          this.settings.set(updated);
          this.provider = updated.provider;
          this.cinetpaySiteId = updated.cinetpaySiteId ?? '';
          this.tauxCommission = this.tauxCommissionPour(updated.provider, updated);
          this.cinetpayApiKey = '';
          this.cinetpaySecretKey = '';
          this.paystackSecretKey = '';
          this.paystackPublicKey = '';
          this.paydunyaSandboxMasterKey = '';
          this.paydunyaSandboxPrivateKey = '';
          this.paydunyaSandboxToken = '';
          this.paydunyaProductionMasterKey = '';
          this.paydunyaProductionPrivateKey = '';
          this.paydunyaProductionToken = '';
          this.saving.set(false);
          this.toast.show(this.ts.t('paiementMobileSettings.toastEnregistre'), 'success');
        },
        error: (err) => {
          this.saving.set(false);
          const msg = err?.error?.message ?? this.ts.t('paiementMobileSettings.toastErreur');
          this.toast.show(msg, 'error');
        },
      });
  }
}
