import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  OnInit,
  signal,
  untracked,
} from '@angular/core';
import { NgClass, NgStyle } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { needsMfaChallenge } from './core/auth/mfa-policy';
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
    AuroreTopbarComponent,
    AuroreNavComponent,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  // Les dialogues, notifications et barres mobiles sont hors de .app-body.
  host: { '[style]': "preferences.effectiveTheme() !== 'light' ? tenantThemeStyles() : null" },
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
  protected readonly preferences = inject(PreferencesService);
  // En sombre, Aurore définit déjà sa palette complète sur <html>.
  private readonly darkAurore = computed(
    () =>
      this.preferences.effectiveTheme() === 'dark' &&
      this.preferences.effectivePalette() === 'aurore',
  );
  readonly tenantId = computed(
    () => this.auth.currentUser()?.ecoleId ?? this.pwaBranding.currentBranding()?._id ?? '',
  );
  readonly isLadonisoSchool = computed(
    () =>
      !this.darkAurore() && this.pwaBranding.isLadonisoSchool(this.pwaBranding.currentBranding()),
  );
  readonly tenantThemePreset = computed(() =>
    this.pwaBranding.brandingPending()
      ? 'pending'
      : this.darkAurore()
        ? null
        : this.tenantTheme.presetId(this.preferences.themeBranding()),
  );
  readonly isPremiumBlackGoldTheme = computed(() => this.tenantThemePreset() === 'premium-noir-or');
  readonly tenantThemeStyles = computed<Record<string, string>>(() =>
    this.darkAurore()
      ? {}
      : this.tenantTheme.cssVariables(
          this.preferences.themeBranding(),
          this.preferences.effectiveTheme(),
        ),
  );
  readonly viewport = inject(ViewportService);
  readonly roleUi = inject(RoleUiService);
  readonly immersiveView = inject(ImmersiveViewService);
  private readonly badgeSession = computed(
    () => {
      const user = this.auth.currentUser();
      return user?.ecoleId && !user.mustChangePassword && !needsMfaChallenge(user)
        ? { school: user.ecoleId, user: user.userId }
        : null;
    },
    { equal: (a, b) => a?.school === b?.school && a?.user === b?.user },
  );
  private readonly schoolId = computed(() => this.auth.currentUser()?.ecoleId ?? '');
  // Capturé à l'injection pour pouvoir être passé à takeUntilDestroyed()
  // depuis ngOnInit (qui n'est pas un contexte d'injection — cf. NG0203).
  private destroyRef = inject(DestroyRef);
  private currentUrl = signal(this.router.url);
  readonly isLoginRoute = computed(() => {
    const url = this.currentUrl();
    return url.startsWith('/login') || url.startsWith('/super-admin/login');
  });
  readonly isParentHome = computed(() =>
    this.roleUi.isParent() && /\/(?:parent\/dashboard|parent-dashboard)$/.test(this.currentUrl().split(/[?#]/)[0]),
  );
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
    effect((onCleanup) => {
      const schoolId = this.schoolId();
      if (!schoolId) return;
      const user = untracked(this.auth.currentUser);
      untracked(() => {
        if (this.pwaBranding.currentBranding()?._id === schoolId) return;
        this.pwaBranding.hydrateSchoolBranding(schoolId, user?.ecoleSlug);
      });
      const request = this.schoolsApi.getPublicLoginBranding(schoolId).subscribe({
        next: (branding) =>
          untracked(() => this.pwaBranding.applySchoolBranding(schoolId, branding)),
        error: () => {
          /* Le cache de présentation reste visible pendant une panne réseau. */
        },
      });
      onCleanup(() => request.unsubscribe());
    });

    effect((onCleanup) => {
      const session = this.badgeSession();
      if (!session) return;
      const refresh = () => untracked(() => this.appBadge.refresh(session.school));
      refresh();
      const timer = setInterval(() => {
        if (!document.hidden && navigator.onLine) refresh();
      }, 60_000);
      onCleanup(() => {
        clearInterval(timer);
        void this.appBadge.clear();
      });
    });

    effect(() => {
      const branding = this.preferences.themeBranding();
      const light = this.preferences.effectiveTheme() === 'light';
      const color = this.darkAurore() ? '#1a1a19' : this.tenantThemeStyles()['--color-nav-bg'];
      const content = light ? this.tenantTheme.statusBarContent(branding) : 'light';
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
        ({ PushNotificationsService }) =>
          this.injector.get(PushNotificationsService).init(this.auth.currentUser()?.userId),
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
