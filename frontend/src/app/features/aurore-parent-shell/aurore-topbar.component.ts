import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ParentChildSelectionService } from '../../core/services/parent-child-selection.service';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { PwaBrandingService } from '../../core/services/pwa-branding.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { NotificationsApiService } from '../../core/services/notifications-api.service';
import { PreferencesService } from '../../core/services/preferences.service';
import { TranslationService } from '../../core/services/translation.service';
import { AuroreProfileSheetComponent } from './aurore-profile-sheet.component';

@Component({
  selector: 'app-aurore-topbar',
  standalone: true,
  imports: [CommonModule, RouterLink, AuroreProfileSheetComponent],
  templateUrl: './aurore-topbar.component.html',
  styleUrl: './aurore-topbar.component.scss',
})
export class AuroreTopbarComponent {
  private auth = inject(AuthService);
  private elevesApi = inject(ElevesApiService);
  private pwaBranding = inject(PwaBrandingService);
  readonly branding = this.pwaBranding.currentBranding;
  readonly schoolLogoUrl = this.pwaBranding.schoolLogoUrl;
  readonly notifApi = inject(NotificationsApiService);
  readonly preferences = inject(PreferencesService);
  readonly ts = inject(TranslationService);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  readonly enfants = signal<Eleve[]>([]);
  private readonly selection = inject(ParentChildSelectionService);
  private readonly destroyRef = inject(DestroyRef);
  readonly selectedChildId = computed(() => this.selection.resolve(this.enfants()));
  readonly profileOpen = signal(false);

  onSchoolLogoError(event: Event): void {
    this.pwaBranding.markLogoLoadFailed(
      (event.target as HTMLImageElement | null)?.currentSrc || this.schoolLogoUrl(),
    );
  }

  openProfile(): void {
    this.profileOpen.set(true);
    if (this.enfants().length) return;
    if (!this.ecoleId) return;
    this.elevesApi
      .getEleves(this.ecoleId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (enfants) => this.enfants.set(enfants),
        error: () => this.enfants.set([]),
      });
  }

  get selectedChild(): Eleve | undefined {
    return this.enfants().find((e) => e._id === this.selectedChildId());
  }

  toggleTheme(): void {
    this.preferences.toggleTheme();
  }

  closeProfile(): void {
    this.profileOpen.set(false);
  }
}
