import { Component, inject, signal } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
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
  imports: [CommonModule, FormsModule, ActionButtonDirective],
  templateUrl: './securite-mfa.component.html',
  styleUrls: ['./securite-mfa.component.scss'],
})
export class SecuriteMfaComponent {
  private api = inject(MfaApiService);
  private auth = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private location = inject(Location);
  readonly ts = inject(TranslationService);

  goBack(): void {
    this.location.back();
  }

  step = signal<'idle' | 'enroll' | 'activate' | 'verify' | 'done'>(this.initialStep());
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
    this.step.set('enroll');
    this.loading.set(true);
    this.error.set(null);
    this.api
      .enroll()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (r) => {
          this.otpauthUrl.set(r.otpauthUrl);
          this.manualKey.set(r.manualKey);
          this.step.set('activate');
          toQrDataUrl(r.otpauthUrl, { width: 240, margin: 1 })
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
    if (!/^\d{6}$/.test(c)) {
      this.error.set(this.ts.t('securiteMfa.erreurFormatCode'));
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    this.auth
      .completeMfa(c)
      .pipe(finalize(() => this.loading.set(false)))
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
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: () => {
          this.verificationDone.set(false);
          this.step.set('done');
          // Forcer un re-login pour rafraîchir le payload JWT (mfa_setup_required → false).
          setTimeout(() => {
            this.auth.logout();
          }, 2500);
        },
        error: (err) =>
          this.error.set(err?.error?.message ?? this.ts.t('securiteMfa.erreurCodeInvalide')),
      });
  }

  private initialStep(): 'idle' | 'verify' {
    const user = this.auth.currentUser();
    return user && !user.mfaVerified && user.mfaSetupRequired !== true ? 'verify' : 'idle';
  }

  private returnUrl(): string {
    return (
      sanitizeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl')) ??
      (this.auth.currentUser()?.roles.includes('SUPER_ADMIN') ? '/supervision' : '/')
    );
  }
}
