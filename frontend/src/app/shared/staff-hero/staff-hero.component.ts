import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../core/auth/auth.service';
import { SchoolsApiService } from '../../core/services/schools-api.service';
import { ProfilePhotoService } from '../../core/services/profile-photo.service';
import { TranslationService } from '../../core/services/translation.service';
import { PwaBrandingService } from '../../core/services/pwa-branding.service';
import type { Role } from '../../core/auth/auth.models';

const MINISTRY_ROLES: Role[] = [
  'MINISTRE',
  'DGPE',
  'DPS',
  'DISI',
  'DRH',
  'DAFP',
  'DESPS',
  'DPFC',
  'DECO',
  'DELC',
  'DOB',
  'DMOSS',
  'DVS',
  'DTSI',
  'SUPERVISEUR_MENA',
];

@Component({
  selector: 'app-staff-hero',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './staff-hero.component.html',
  styleUrl: './staff-hero.component.scss',
})
export class StaffHeroComponent {
  readonly auth = inject(AuthService);
  private readonly schoolsApi = inject(SchoolsApiService);
  private readonly profilePhoto = inject(ProfilePhotoService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly pwaBranding = inject(PwaBrandingService);
  readonly ts = inject(TranslationService);
  readonly schoolLogoUrl = this.pwaBranding.schoolLogoUrl;
  readonly schoolLoginVisualUrl = this.pwaBranding.schoolLoginVisualUrl;
  readonly schoolName = signal<string>('');
  readonly directeurNom = signal<string>('');
  readonly photoUrl = this.profilePhoto.photoUrl;
  readonly displaySchoolName = computed(() => {
    const fromSchool = this.schoolName().trim();
    if (fromSchool) return fromSchool;

    const branding = this.pwaBranding.currentBranding();
    const fromBranding = branding?.nom?.trim();
    if (fromBranding) return fromBranding;

    return 'DONISO';
  });
  readonly isCoccinelleSchool = computed(() => /coccinelle/i.test(this.displaySchoolName()));

  constructor() {
    // La photo de profil (this.photoUrl) est tenue à jour par
    // ProfilePhotoService lui-même, qui réagit aux changements d'identité
    // (login/logout/incarnation) — rien à déclencher ici.
    if (!this.auth.isAuthenticated() || this.auth.hasRole('PARENT')) return;

    // GET /mon-ecole est réservé à DIRECTEUR/ADMIN côté backend (RolesGuard) ;
    // les autres rôles se contentent du branding public déjà chargé au login.
    if (!this.isAdmin) return;
    this.schoolsApi
      .getMonEcole()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (school) => {
          this.schoolName.set(school?.nom ?? '');
          this.directeurNom.set(school?.directeurNom ?? '');
        },
        error: () => {
          this.schoolName.set('');
          this.directeurNom.set('');
        },
      });
  }

  get visible(): boolean {
    return this.auth.isAuthenticated() && !this.auth.hasRole('PARENT');
  }

  get isAdmin(): boolean {
    return this.auth.hasRole('ADMIN') || this.auth.hasRole('DIRECTEUR');
  }

  get isSchoolAdmin(): boolean {
    return this.isAdmin && !this.isMinistry;
  }

  get isMinistry(): boolean {
    return MINISTRY_ROLES.some((role) => this.auth.hasRole(role));
  }

  get isTeacherLike(): boolean {
    return !this.isSchoolAdmin && !this.isMinistry;
  }

  onSchoolLogoError(event: Event): void {
    this.pwaBranding.markLogoLoadFailed(
      (event.target as HTMLImageElement | null)?.currentSrc || this.schoolLogoUrl(),
    );
  }

  onSchoolLoginVisualError(event: Event): void {
    this.pwaBranding.markLoginVisualLoadFailed(
      (event.target as HTMLImageElement | null)?.currentSrc || this.schoolLoginVisualUrl(),
    );
  }

  get nomAffiche(): string {
    const u = this.auth.currentUser();
    return u?.prenom?.trim() || u?.nom?.trim() || (this.isMinistry ? 'cabinet' : u?.email?.split('@')[0]) || '';
  }

  get tag(): string {
    if (this.isMinistry) return 'Cabinet ministériel MENA-CI';
    if (this.auth.hasRole('ADMIN')) return this.ts.t('hero.espaceAdmin');
    if (this.auth.hasRole('DIRECTEUR')) return this.ts.t('hero.espaceDirection');
    if (this.auth.hasRole('ENSEIGNANT')) return this.ts.t('hero.espacePedagogique');
    if (this.auth.hasRole('ATSEM')) return this.ts.t('hero.espaceAtsem');
    return this.ts.t('hero.espaceEquipe');
  }

  get subtitle(): string {
    if (this.isMinistry) {
      return "Pilotage national, coordination des DRENA et suivi des priorités de l'année scolaire";
    }

    const isPilotage = this.auth.hasRole('ADMIN') || this.auth.hasRole('DIRECTEUR');
    const key = isPilotage ? 'hero.soustitrePilotage' : 'hero.soustritreEnseignant';

    const cible = this.displaySchoolName();
    return `${this.ts.t(key)} <strong>${cible}</strong>`;
  }

  get mascotLeft(): string {
    if (this.auth.hasRole('ADMIN')) return '🦄';
    if (this.auth.hasRole('DIRECTEUR')) return '🌈';
    if (this.auth.hasRole('ENSEIGNANT')) return '🌻';
    return '🐝';
  }

  get mascotRight(): string {
    if (this.auth.hasRole('ADMIN')) return '⭐';
    if (this.auth.hasRole('DIRECTEUR')) return '🎉';
    if (this.auth.hasRole('ENSEIGNANT')) return '🦋';
    return '🌸';
  }
}
