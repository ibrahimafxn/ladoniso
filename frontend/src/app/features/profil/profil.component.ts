import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { UtilisateursApiService } from '../../core/services/utilisateurs-api.service';
import { ProfilePhotoService } from '../../core/services/profile-photo.service';
import { MfaApiService, MfaStatus } from '../../core/services/mfa-api.service';
import { environment } from '../../../environments/environment';
import { TranslationService } from '../../core/services/translation.service';
import { placeholderTelephonePourCompte } from '../../shared/utils/indicatifs-pays';

@Component({
  selector: 'app-profil',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule, FormsModule, RouterLink],
  templateUrl: './profil.component.html',
  styleUrl: './profil.component.scss',
})
export class ProfilComponent implements OnInit {
  readonly ts = inject(TranslationService);
  private http = inject(HttpClient);
  private toast = inject(ToastService);
  private auth = inject(AuthService);
  private utilisateursApi = inject(UtilisateursApiService);
  private profilePhoto = inject(ProfilePhotoService);
  private mfaApi = inject(MfaApiService);
  private router = inject(Router);

  readonly user = this.auth.currentUser;
  readonly photoUrl = this.profilePhoto.photoUrl;

  telephone = signal('');
  smsOptIn = signal(false);
  whatsappOptIn = signal(false);
  contactReady = signal(false);
  contactError = signal(false);
  saving = signal(false);
  readonly placeholderTelephone = () => placeholderTelephonePourCompte(this.user());

  uploadingPhoto = signal(false);

  /**
   * Un compte transversal sans école (SUPERVISEUR_*, MINISTRE, DRH…) ne peut
   * pas téléverser de photo : TenantGuard rejette /users/:id/photo faute
   * d'ecoleId, sauf pour SUPER_ADMIN qui le traverse librement.
   */
  get canManageOwnPhoto(): boolean {
    return !!this.user()?.ecoleId || this.auth.hasRole('SUPER_ADMIN');
  }

  // ── Double authentification ────────────────────────────────────────────
  mfa = signal<MfaStatus | null>(null);
  mfaLoading = signal(false);
  /** Panneau de confirmation ouvert : la désactivation exige un code TOTP. */
  mfaDesactivationOuverte = signal(false);
  mfaCode = signal('');
  mfaBusy = signal(false);
  mfaError = signal<string | null>(null);

  ngOnInit() {
    this.loadContact();
    // this.photoUrl (ProfilePhotoService) se charge et se synchronise seul.
    this.chargerStatutMfa();
  }

  private chargerStatutMfa(): void {
    this.mfaLoading.set(true);
    this.mfaApi
      .status()
      .pipe(finalize(() => this.mfaLoading.set(false)))
      .subscribe({
        next: (s) => this.mfa.set(s),
        // Silencieux : l'indisponibilité du statut ne doit pas polluer un
        // écran dont ce n'est pas l'objet principal. La ligne reste masquée.
        error: () => this.mfa.set(null),
      });
  }

  /**
   * Bascule de la case. L'activation ne peut pas se faire ici : elle suppose
   * de scanner un QR code, donc on redirige vers le parcours d'enrôlement.
   * La désactivation ouvre le panneau de saisie du code.
   */
  basculerMfa(): void {
    const s = this.mfa();
    if (!s || !s.canChoose || this.mfaBusy()) return;

    if (!s.enabled) {
      void this.router.navigate(['/securite/mfa'], {
        queryParams: { returnUrl: '/profil' },
      });
      return;
    }
    this.mfaError.set(null);
    this.mfaCode.set('');
    this.mfaDesactivationOuverte.set(true);
  }

  annulerDesactivationMfa(): void {
    this.mfaDesactivationOuverte.set(false);
    this.mfaCode.set('');
    this.mfaError.set(null);
  }

  confirmerDesactivationMfa(): void {
    if (this.mfaBusy()) return;
    const code = this.mfaCode().trim();
    if (!/^\d{6}$/.test(code)) {
      this.mfaError.set(this.ts.t('securiteMfa.erreurFormatCode'));
      return;
    }
    this.mfaBusy.set(true);
    this.mfaError.set(null);
    this.mfaApi
      .disable(code)
      .pipe(finalize(() => this.mfaBusy.set(false)))
      .subscribe({
        next: () => {
          this.mfaDesactivationOuverte.set(false);
          this.mfaCode.set('');
          this.toast.show(this.ts.t('securiteMfa.toastDesactivee'), 'success');
          // Les sessions sont révoquées après un changement du second facteur.
          this.auth.logout();
        },
        error: (err) =>
          this.mfaError.set(err?.error?.message ?? this.ts.t('securiteMfa.erreurCodeInvalide')),
      });
  }

  /** Ouvre le sélecteur de fichier OS pour choisir sa propre photo de profil. */
  triggerPhotoUpload(): void {
    const userId = this.user()?.userId;
    if (!userId || !this.canManageOwnPhoto || this.uploadingPhoto()) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp';
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) this.uploadPhoto(userId, file);
    };
    input.click();
  }

  private uploadPhoto(userId: string, file: File): void {
    if (file.size > 5 * 1024 * 1024) {
      this.toast.show(this.ts.t('annuaire.photoTropGrande'), 'error');
      return;
    }
    this.uploadingPhoto.set(true);
    this.utilisateursApi.uploadPhoto(userId, file).subscribe({
      next: ({ photoUrl }) => {
        this.profilePhoto.set(photoUrl);
        this.uploadingPhoto.set(false);
      },
      error: () => {
        this.uploadingPhoto.set(false);
        this.toast.show(this.ts.t('annuaire.photoErreur'), 'error');
      },
    });
  }

  loadContact() {
    this.contactError.set(false);
    this.contactReady.set(false);
    this.http.get<{telephone: string | null; smsOptIn: boolean; whatsappOptIn: boolean}>(`${environment.apiUrl}/auth/me/contact`)
      .subscribe({
        next: contact => {
          this.telephone.set(contact.telephone ?? '');
          this.smsOptIn.set(contact.smsOptIn === true);
          this.whatsappOptIn.set(contact.whatsappOptIn === true);
          this.contactReady.set(true);
        },
        error: () => this.contactError.set(true),
      });
  }

  save() {
    if (this.saving() || !this.contactReady()) return;
    this.saving.set(true);
    this.http
      .patch(`${environment.apiUrl}/auth/me`, {
        telephone: this.telephone() || null,
        smsOptIn: this.smsOptIn(),
        whatsappOptIn: this.whatsappOptIn(),
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.toast.show(this.ts.t('profil.toastMaj'), 'success');
        },
        error: () => {
          this.saving.set(false);
          this.toast.show(this.ts.t('profil.toastErreur'), 'error');
        },
      });
  }

  initiales(): string {
    const u = this.user();
    if (!u) return '?';
    const p = u.prenom?.[0] ?? '';
    const n = u.nom?.[0] ?? u.email?.[0] ?? '';
    return (p + n).toUpperCase() || u.email[0].toUpperCase();
  }

  roleLabel(roles: string[]): string {
    return roles
      .map((r) => {
        const key = `profil.roles.${r}`;
        const label = this.ts.t(key);
        return label === key ? r : label;
      })
      .join(', ');
  }
}
