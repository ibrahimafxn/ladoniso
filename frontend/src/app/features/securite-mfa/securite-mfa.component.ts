import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, OnInit, DestroyRef, inject, signal } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { MfaApiService } from '../../core/services/mfa-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';
import { sanitizeReturnUrl } from '../../core/auth/return-url';
import { toQrDataUrl } from '../../shared/utils/qrcode';

/**
 * Page d'enrôlement MFA — SEC-08.
 * Affiche un QR code (otpauth URL, rendu localement dans le navigateur — voir
 * `qrDataUrl`). Le secret n'est activé qu'après validation d'un premier code TOTP.
 */
@Component({
  selector: 'app-securite-mfa',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule, FormsModule, ActionButtonDirective],
  templateUrl: './securite-mfa.component.html',
  styleUrls: ['./securite-mfa.component.scss'],
})
export class SecuriteMfaComponent implements OnInit {
  private destroyRef = inject(DestroyRef);
  private api = inject(MfaApiService);
  private auth = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private location = inject(Location);
  readonly ts = inject(TranslationService);

  goBack(): void {
    this.location.back();
  }

  step = signal<
    'loading' | 'load-error' | 'idle' | 'enroll' | 'activate' | 'verify' | 'manage' | 'done'
  >('loading');
  recoveryMode = signal(false);
  recoveryCodes = signal<string[]>([]);
  recoverySaved = signal(false);
  accountEmail = this.auth.currentUser()?.email ?? '';

  ngOnInit(): void {
    this.loadStatus();
  }

  loadStatus(): void {
    this.error.set(null);
    this.step.set('loading');
    this.api
      .status()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (status) => {
          if (status.enabled)
            this.step.set(this.auth.currentUser()?.mfaVerified ? 'manage' : 'verify');
          else this.demarrer();
        },
        error: () => {
          this.error.set('Impossible de vérifier l’état MFA. Réessayez avant de saisir un code.');
          this.step.set('load-error');
        },
      });
  }
  otpauthUrl = signal<string | null>(null);
  manualKey = signal<string | null>(null);
  code = signal('');
  loading = signal(false);
  error = signal<string | null>(null);
  verificationDone = signal(false);

  /**
   * Data URL (PNG base64) du QR code, généré localement dans le navigateur.
   * L'URI otpauth contient le secret TOTP en clair : l'envoyer à un service
   * tiers de rendu QR (ex. api.qrserver.com) exfiltrerait ce secret — n'importe
   * qui capturant cette requête (logs du tiers, MITM) pourrait ensuite générer
   * des codes 2FA valides indéfiniment pour ce compte.
   */
  qrDataUrl = signal<string | null>(null);

  demarrer(): void {
    if (this.loading()) return;
    this.code.set('');
    this.qrDataUrl.set(null);
    this.step.set('enroll');
    this.loading.set(true);
    this.error.set(null);
    this.api
      .enroll()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (r) => {
          this.otpauthUrl.set(r.otpauthUrl);
          this.manualKey.set(r.manualKey);
          this.step.set('activate');
          toQrDataUrl(r.otpauthUrl, { width: 280, margin: 4 })
            .then((dataUrl) => this.qrDataUrl.set(dataUrl))
            .catch(() => this.qrDataUrl.set(null));
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? this.ts.t('securiteMfa.erreurEnrolement'));
          this.step.set('idle');
        },
      });
  }

  verifier(): void {
    const c = this.code().trim();
    if (
      !(this.recoveryMode() ? /^[A-Fa-f0-9]{5}(?:-[A-Fa-f0-9]{5}){3}$/.test(c) : /^\d{6}$/.test(c))
    ) {
      this.error.set(
        this.recoveryMode()
          ? 'Saisissez un code de récupération au format XXXXX-XXXXX-XXXXX-XXXXX.'
          : this.ts.t('securiteMfa.erreurFormatCode'),
      );
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    this.auth
      .completeMfa(c, this.recoveryMode())
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: () => {
          this.verificationDone.set(true);
          this.step.set('done');
          setTimeout(() => {
            void this.router.navigateByUrl(this.returnUrl(), { replaceUrl: true });
          }, 600);
        },
        error: (err) =>
          this.error.set(err?.error?.message ?? this.ts.t('securiteMfa.erreurCodeInvalide')),
      });
  }

  valider(): void {
    const c = this.code().trim();
    if (!/^\d{6}$/.test(c)) {
      this.error.set(this.ts.t('securiteMfa.erreurFormatCode'));
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    this.api
      .activate(c)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (result) => {
          this.recoveryCodes.set(result.recoveryCodes);
          this.recoverySaved.set(false);
          this.clearEnrollment();
          this.verificationDone.set(false);
          this.step.set('done');
          // Laisser le temps de sauvegarder les codes avant la reconnexion.
        },
        error: (err) =>
          this.error.set(err?.error?.message ?? this.ts.t('securiteMfa.erreurCodeInvalide')),
      });
  }

  toggleRecovery(): void {
    this.recoveryMode.update((value) => !value);
    this.code.set('');
    this.error.set(null);
  }

  regenerateRecoveryCodes(): void {
    const code = this.code().trim();
    if (!/^\d{6}$/.test(code) || this.loading()) return;
    this.loading.set(true);
    this.error.set(null);
    this.api
      .regenerateRecoveryCodes(code)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (result) => {
          this.recoveryCodes.set(result.recoveryCodes);
          this.recoverySaved.set(false);
          this.verificationDone.set(false);
          this.step.set('done');
          this.code.set('');
        },
        error: (err) => this.error.set(err?.error?.message ?? 'Code TOTP invalide'),
      });
  }

  finishEnrollment(): void {
    if (!this.recoverySaved()) return;
    this.recoveryCodes.set([]);
    this.auth.logout();
  }

  private clearEnrollment(): void {
    this.manualKey.set(null);
    this.otpauthUrl.set(null);
    this.qrDataUrl.set(null);
    this.code.set('');
  }

  private returnUrl(): string {
    return (
      sanitizeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl')) ??
      (this.auth.currentUser()?.roles.includes('SUPER_ADMIN') ? '/supervision' : '/')
    );
  }
}
