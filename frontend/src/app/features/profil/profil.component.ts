import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { UtilisateursApiService } from '../../core/services/utilisateurs-api.service';
import { ProfilePhotoService } from '../../core/services/profile-photo.service';
import { environment } from '../../../environments/environment';
import { TranslationService } from '../../core/services/translation.service';

@Component({
  selector: 'app-profil',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './profil.component.html',
  styleUrl: './profil.component.scss',
})
export class ProfilComponent implements OnInit {
  readonly ts = inject(TranslationService);
  private http = inject(HttpClient);
  private toast = inject(ToastService);
  private auth = inject(AuthService);
  private location = inject(Location);
  private utilisateursApi = inject(UtilisateursApiService);
  private profilePhoto = inject(ProfilePhotoService);

  goBack(): void {
    this.location.back();
  }

  readonly user = this.auth.currentUser;
  readonly photoUrl = this.profilePhoto.photoUrl;

  telephone = signal('');
  smsOptIn = signal(true);
  saving = signal(false);

  uploadingPhoto = signal(false);

  /**
   * Un compte transversal sans école (SUPERVISEUR_*, MINISTRE, DRH…) ne peut
   * pas téléverser de photo : TenantGuard rejette /users/:id/photo faute
   * d'ecoleId, sauf pour SUPER_ADMIN qui le traverse librement.
   */
  get canManageOwnPhoto(): boolean {
    return !!this.user()?.ecoleId || this.auth.hasRole('SUPER_ADMIN');
  }

  ngOnInit() {
    const u = this.user();
    this.telephone.set(u?.telephone ?? '');
    this.smsOptIn.set(u?.smsOptIn !== false);
    // this.photoUrl (ProfilePhotoService) se charge et se synchronise seul.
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

  save() {
    if (this.saving()) return;
    this.saving.set(true);
    this.http
      .patch(`${environment.apiUrl}/auth/me`, {
        telephone: this.telephone() || null,
        smsOptIn: this.smsOptIn(),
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
