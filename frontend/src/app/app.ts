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
import { NgClass, NgStyle } from '@angular/common';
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
import { ImmersiveViewService } from './core/services/immersive-view.service';
import { PreferencesService } from './core/services/preferences.service';
import { TenantThemeService } from './core/services/tenant-theme.service';
import { NativeUiService } from './core/services/native-ui.service';
import { AuroreTopbarComponent } from './features/aurore-parent-shell/aurore-topbar.component';
import { AuroreNavComponent } from './features/aurore-parent-shell/aurore-nav.component';
import { isNativePlatform } from './shared/utils/capacitor-platform';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    NgClass,
    NgStyle,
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
    AuroreTopbarComponent,
    AuroreNavComponent,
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
  private tenantTheme = inject(TenantThemeService);
  private nativeUi = inject(NativeUiService);
  private preferences = inject(PreferencesService);
  readonly tenantId = computed(
    () => this.auth.currentUser()?.ecoleId ?? this.pwaBranding.currentBranding()?._id ?? '',
  );
  readonly isLadonisoSchool = computed(() =>
    this.pwaBranding.isLadonisoSchool(this.pwaBranding.currentBranding()),
  );
  readonly isPremiumBlackGoldTheme = computed(
    () => this.tenantTheme.presetId(this.pwaBranding.currentBranding()) === 'premium-noir-or',
  );
  readonly tenantThemeStyles = computed(() =>
    this.tenantTheme.cssVariables(
      this.pwaBranding.currentBranding(),
      this.preferences.effectiveTheme(),
    ),
  );
  readonly viewport = inject(ViewportService);
  readonly roleUi = inject(RoleUiService);
  readonly immersiveView = inject(ImmersiveViewService);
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
    () => this.auth.isAuthenticated() && !this.isLoginRoute() && !this.immersiveView.active(),
  );
  /**
   * Coque « Espace Parent » alternative (mise en page inspirée de la
   * maquette Aurore) : remplace app-nav/app-bottom-nav par une topbar +
   * une nav responsive à 5 onglets, uniquement pour les parents ayant
   * choisi la palette Aurore en préférences.
   */
  readonly showAuroreParentShell = computed(
    () =>
      this.showAuthenticatedChrome() &&
      this.roleUi.isParent() &&
      this.preferences.preferences().palette === 'aurore',
  );

  constructor() {
    effect(() => {
      const user = this.auth.currentUser();
      const schoolId = user?.ecoleId ?? '';
      if (!schoolId || schoolId === this.manifestSchoolId) return;
      const optimisticBranding = this.pwaBranding.brandingFromSchoolContext(
        schoolId,
        user?.ecoleSlug,
      );
      if (optimisticBranding) {
        this.pwaBranding.applySchoolBranding(schoolId, optimisticBranding);
      }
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

    effect(() => {
      const branding = this.pwaBranding.currentBranding();
      const color = this.tenantTheme.chromeColor(branding);
      const content = this.tenantTheme.statusBarContent(branding);
      queueMicrotask(() => void this.nativeUi.setStatusBarColor(color, content));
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
    const nativePlatform = isNativePlatform();
    const isInstalledApp = this.pwaBranding.isStandaloneApp() || nativePlatform;
    if (this.auth.isAuthenticated() || !isInstalledApp) return;
    const path = url.split('?')[0].split('#')[0];
    if (!['/', '/login', '/login/ministere'].includes(path)) return;
    const nativeSchoolSlug = environment.nativeSchoolSlug?.trim();
    if (nativePlatform && nativeSchoolSlug) {
      void this.router.navigate(['/login', nativeSchoolSlug], {
        queryParams: { audience: 'family' },
        replaceUrl: true,
      });
      return;
    }
    const schoolId = this.pwaBranding.preferredSchoolId();
    if (!schoolId) return;
    void this.router.navigate(['/login/ecole', schoolId], {
      queryParams: { audience: 'family' },
      replaceUrl: true,
    });
  }
}
