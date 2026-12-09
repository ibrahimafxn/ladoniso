import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { PwaBrandingService } from '../../core/services/pwa-branding.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { NotificationsApiService } from '../../core/services/notifications-api.service';
import { PreferencesService } from '../../core/services/preferences.service';
import { TranslationService } from '../../core/services/translation.service';
import { ChildSwitcherComponent } from '../parent-dashboard/child-switcher.component';
import { AuroreProfileSheetComponent } from './aurore-profile-sheet.component';

@Component({
  selector: 'app-aurore-topbar',
  standalone: true,
  imports: [CommonModule, RouterLink, ChildSwitcherComponent, AuroreProfileSheetComponent],
  templateUrl: './aurore-topbar.component.html',
  styleUrl: './aurore-topbar.component.scss',
})
export class AuroreTopbarComponent implements OnInit {
  private auth = inject(AuthService);
  private elevesApi = inject(ElevesApiService);
  private router = inject(Router);
  private pwaBranding = inject(PwaBrandingService);
  readonly branding = this.pwaBranding.currentBranding;
  readonly schoolLogoUrl = this.pwaBranding.schoolLogoUrl;
  readonly notifApi = inject(NotificationsApiService);
  readonly preferences = inject(PreferencesService);
  readonly ts = inject(TranslationService);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  readonly enfants = signal<Eleve[]>([]);
  readonly selectedChildId = signal<string | null>(null);
  readonly profileOpen = signal(false);

  onSchoolLogoError(event: Event): void {
    this.pwaBranding.markLogoLoadFailed(
      (event.target as HTMLImageElement | null)?.currentSrc || this.schoolLogoUrl(),
    );
  }

  ngOnInit(): void {
    if (!this.ecoleId) return;
    this.elevesApi.getEleves(this.ecoleId).subscribe({
      next: (enfants) => {
        this.enfants.set(enfants);
        if (enfants.length === 0) return;
        const stored = this.readStoredChildId(enfants);
        this.selectedChildId.set(stored ?? enfants[0]._id);
      },
    });
  }

  get selectedChild(): Eleve | undefined {
    return this.enfants().find((e) => e._id === this.selectedChildId());
  }

  onChildChange(id: string): void {
    this.selectedChildId.set(id);
    this.saveSelectedChildId(id);
    const [path] = this.router.url.split('?');
    void this.router.navigate([path], {
      queryParams: { eleveId: id },
      queryParamsHandling: 'merge',
    });
  }

  toggleTheme(): void {
    this.preferences.toggleTheme();
  }

  openProfile(): void {
    this.profileOpen.set(true);
  }

  closeProfile(): void {
    this.profileOpen.set(false);
  }

  private storageKey(): string {
    const u = this.auth.currentUser();
    return `parent-selected-child:${u?.ecoleId ?? 'no-school'}:${u?.userId ?? 'anonymous'}`;
  }

  private readStoredChildId(enfants: Eleve[]): string | null {
    try {
      const stored = localStorage.getItem(this.storageKey());
      return stored && enfants.some((e) => e._id === stored) ? stored : null;
    } catch {
      return null;
    }
  }

  private saveSelectedChildId(id: string): void {
    try {
      localStorage.setItem(this.storageKey(), id);
    } catch {
      // préférence non critique : l'app reste utilisable si le stockage échoue.
    }
  }
}
