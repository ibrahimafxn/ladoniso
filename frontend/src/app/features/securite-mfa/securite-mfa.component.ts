import { Component, inject, signal } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import * as QRCode from 'qrcode';
import { MfaApiService } from '../../core/services/mfa-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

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
  private location = inject(Location);
  readonly ts = inject(TranslationService);

  goBack(): void {
    this.location.back();
  }

  step = signal<'idle' | 'enroll' | 'activate' | 'done'>('idle');
  otpauthUrl = signal<string | null>(null);
  manualKey = signal<string | null>(null);
  code = signal('');
  loading = signal(false);
  error = signal<string | null>(null);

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
          QRCode.toDataURL(r.otpauthUrl, { width: 240, margin: 1 })
            .then((dataUrl) => this.qrDataUrl.set(dataUrl))
            .catch(() => this.qrDataUrl.set(null));
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? this.ts.t('securiteMfa.erreurEnrolement'));
          this.step.set('idle');
        },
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
          this.step.set('done');
          // Forcer un re-login pour rafraîchir le payload JWT (mfa_setup_required → false).
          setTimeout(() => {
            this.auth.logout();
            this.router.navigateByUrl('/login');
          }, 2500);
        },
        error: (err) =>
          this.error.set(err?.error?.message ?? this.ts.t('securiteMfa.erreurCodeInvalide')),
      });
  }
}
