import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  OnInit,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth/auth.service';
import { NavComponent } from './shared/nav/nav.component';
import { ConfirmModalComponent } from './shared/confirm-modal/confirm-modal.component';
import { ParentHeroComponent } from './shared/parent-hero/parent-hero.component';
import { StaffHeroComponent } from './shared/staff-hero/staff-hero.component';
import { FooterComponent } from './shared/footer/footer.component';
import { ToastComponent } from './shared/toast/toast.component';
import { BottomNavComponent } from './shared/bottom-nav/bottom-nav.component';
import { OfflineBannerComponent } from './shared/offline-banner/offline-banner.component';
import { ImpersonationBannerComponent } from './shared/impersonation-banner/impersonation-banner.component';
import { PreferencesPanelComponent } from './shared/preferences-panel/preferences-panel.component';
import { PwaInstallPromptComponent } from './shared/pwa-install-prompt/pwa-install-prompt.component';
import { GlobalLoadingComponent } from './shared/global-loading/global-loading.component';
import { environment } from '../environments/environment';
import { SchoolsApiService } from './core/services/schools-api.service';
import { PwaBrandingService } from './core/services/pwa-branding.service';
import { ViewportService } from './core/services/viewport.service';
import { RoleUiService } from './core/services/role-ui.service';
import { AppBadgeService } from './core/services/app-badge.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    NavComponent,
    ConfirmModalComponent,
    ParentHeroComponent,
    StaffHeroComponent,
    FooterComponent,
    ToastComponent,
    BottomNavComponent,
    OfflineBannerComponent,
    ImpersonationBannerComponent,
    PreferencesPanelComponent,
    PwaInstallPromptComponent,
    GlobalLoadingComponent,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App implements OnInit {
  readonly auth = inject(AuthService);
  private injector = inject(Injector);
  private router = inject(Router);
  private schoolsApi = inject(SchoolsApiService);
  private pwaBranding = inject(PwaBrandingService);
  private appBadge = inject(AppBadgeService);
  readonly schoolLogoBackground = this.pwaBranding.schoolLogoBackground;
  readonly isLadonisoSchool = computed(() =>
    this.pwaBranding.isLadonisoSchool(this.pwaBranding.currentBranding()),
  );
  readonly isJinSchool = computed(() =>
    this.pwaBranding.isJinSchool(this.pwaBranding.currentBranding()),
  );
  readonly isHillsViewSchool = computed(() =>
    this.pwaBranding.isHillsViewSchool(this.pwaBranding.currentBranding()),
  );
  readonly viewport = inject(ViewportService);
  readonly roleUi = inject(RoleUiService);
  private manifestSchoolId = '';
  // Capturé à l'injection pour pouvoir être passé à takeUntilDestroyed()
  // depuis ngOnInit (qui n'est pas un contexte d'injection — cf. NG0203).
  private destroyRef = inject(DestroyRef);
  private currentUrl = signal(this.router.url);
  readonly isLoginRoute = computed(() => {
    const url = this.currentUrl();
    return url.startsWith('/login') || url.startsWith('/super-admin/login');
  });
  readonly showAuthenticatedChrome = computed(
    () => this.auth.isAuthenticated() && !this.isLoginRoute(),
  );

  constructor() {
    effect(() => {
      const schoolId = this.auth.currentUser()?.ecoleId ?? '';
      if (!schoolId || schoolId === this.manifestSchoolId) return;
      this.manifestSchoolId = schoolId;
      this.schoolsApi.getPublicLoginBranding(schoolId).subscribe({
        next: (branding) => this.pwaBranding.applySchoolBranding(schoolId, branding),
        error: () => this.pwaBranding.applySchoolBranding(schoolId),
      });
    });

    effect(() => {
      const schoolId = this.auth.currentUser()?.ecoleId ?? '';
      queueMicrotask(() => this.appBadge.refresh(schoolId));
    });
  }

  ngOnInit(): void {
    this.redirectInstalledAppToSchoolLogin(this.router.url);
    this.router.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((event) => {
      if (event instanceof NavigationEnd) {
        this.currentUrl.set(event.urlAfterRedirects);
        this.redirectInstalledAppToSchoolLogin(event.urlAfterRedirects);
      }
    });

    if (environment.pushNotificationsEnabled) {
      void import('./core/services/push-notifications.service').then(
        ({ PushNotificationsService }) => this.injector.get(PushNotificationsService).init(),
      );
    }
  }

  private redirectInstalledAppToSchoolLogin(url: string): void {
    if (this.auth.isAuthenticated() || !this.pwaBranding.isStandaloneApp()) return;
    const path = url.split('?')[0].split('#')[0];
    if (path !== '/' && path !== '/login') return;
    const schoolId = this.pwaBranding.preferredSchoolId();
    if (!schoolId) return;
    void this.router.navigate(['/login/ecole', schoolId], {
      queryParams: { audience: 'family' },
      replaceUrl: true,
    });
  }
}
