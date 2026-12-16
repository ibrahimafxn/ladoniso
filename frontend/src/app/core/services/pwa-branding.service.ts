import { TenantThemeService } from './tenant-theme.service';
import { DOCUMENT } from '@angular/common';
import { computed, Injectable, inject, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { SchoolLoginBranding } from './schools-api.service';
import { APP_NAME, DEFAULT_APP_LOGO, DEFAULT_APP_TOUCH_ICON } from '../branding/app-brand';

@Injectable({ providedIn: 'root' })
export class PwaBrandingService {
  private readonly document = inject(DOCUMENT);
  private readonly tenantTheme = inject(TenantThemeService);
  private readonly defaultIcon = DEFAULT_APP_LOGO;
  private readonly schoolStorageKey = 'doniso-pwa-school-id';
  private readonly loginBrandingStorageKey = 'doniso-login-branding';
  private readonly installedPwaStorageKey = 'doniso-pwa-installed-schools';
  private readonly ladonisoLoginVisual = 'assets/images/ladoniso_rentree_wide.png';
  private readonly jinLoginVisual = 'assets/images/jin-a-school-login.jpg';
  private readonly hillsLoginVisual = 'assets/images/hills-view-login.svg';
  private readonly darkThemeColor = '#07110f';
  private readonly contrastThemeColor = '#000000';

  /** Branding actif, partagé par le shell, la navigation et les dashboards. */
  readonly currentBranding = signal<SchoolLoginBranding | null>(null);
  readonly brandingPending = signal(false);
  readonly activeManifestSchoolId = signal<string | null>(null);
  private readonly failedLogoUrl = signal<string | null>(null);
  private readonly failedLoginVisualUrl = signal<string | null>(null);
  readonly schoolLogoUrl = computed(() => {
    const logoUrl = this.logoUrlFor(this.currentBranding());
    return logoUrl && logoUrl !== this.failedLogoUrl() ? logoUrl : this.defaultIcon;
  });
  readonly schoolLoginVisualUrl = computed(() => {
    const visualUrl = this.loginVisualUrlFor(this.currentBranding());
    return visualUrl && visualUrl !== this.failedLoginVisualUrl() ? visualUrl : null;
  });
  readonly schoolLogoBackground = computed(() => {
    const logoUrl = this.schoolLogoUrl();
    if (!logoUrl) return 'none';
    return `url("${logoUrl.replace(/["\\]/g, '\\$&')}")`;
  });
  readonly schoolLoginVisualBackground = computed(() => {
    const visualUrl = this.schoolLoginVisualUrl();
    if (!visualUrl) return 'none';
    return `url("${visualUrl.replace(/["\\]/g, '\\$&')}")`;
  });

  brandingFromSchoolContext(
    schoolId?: string | null,
    schoolSlug?: string | null,
  ): SchoolLoginBranding | null {
    const normalizedId = schoolId?.trim();
    const normalizedSlug = schoolSlug?.trim();
    if (!normalizedId) return null;
    const cached = this.getCachedLoginBranding(normalizedId);
    if (cached?._id === normalizedId) return cached;
    if (!normalizedSlug) return null;
    return {
      _id: normalizedId,
      slug: normalizedSlug,
      nom: normalizedSlug,
      ville: '',
      typeEtablissement: 'mixte',
      logoUrl: null,
      loginMarketingUrl: null,
      allowedThemePresets: ['standard-doniso'],
      // Premier accès sans cache : présentation neutre, jamais la marque verte par défaut.
      theme: {
        preset: 'standard-doniso',
        primary: '#475569',
        primaryDark: '#334155',
        primaryLight: '#f1f5f9',
        secondary: '#64748b',
        accent: '#64748b',
        accentDark: '#475569',
        accentLight: '#f1f5f9',
        background: '#f8fafc',
        surface: '#ffffff',
        surfaceAlt: '#f1f5f9',
        text: '#0f172a',
        textMuted: '#64748b',
        border: '#e2e8f0',
        navBackground: '#334155',
        navBackgroundStrong: '#1e293b',
        navText: '#f8fafc',
        navActiveText: '#ffffff',
      },
    };
  }

  hydrateSchoolBranding(schoolId: string, schoolSlug?: string | null): void {
    const cached = this.getCachedLoginBranding(schoolId);
    const branding =
      cached?._id === schoolId ? cached : this.brandingFromSchoolContext(schoolId, schoolSlug);
    if (branding) this.applySchoolBranding(schoolId, branding, cached?._id !== schoolId);
  }

  applySchoolBranding(
    schoolId: string,
    branding?: SchoolLoginBranding | null,
    provisional = false,
  ): void {
    if (!schoolId) {
      this.useDefaultBranding();
      return;
    }

    // Une erreur réseau ne doit ni effacer le thème connu, ni prendre celui d'une autre école.
    const resolved =
      branding === undefined
        ? this.currentBranding()?._id === schoolId
          ? this.currentBranding()
          : this.getCachedLoginBranding(schoolId)
        : branding;
    branding = resolved?._id === schoolId ? resolved : null;
    this.brandingPending.set(provisional);
    if (branding && !provisional) {
      this.cacheLoginBranding(schoolId, branding);
    }
    this.currentBranding.set(branding);
    this.failedLogoUrl.set(null);
    this.failedLoginVisualUrl.set(null);
    this.rememberSchoolContext(schoolId);
    const manifestHref = `${environment.apiUrl}/schools/public/${encodeURIComponent(schoolId)}/manifest.webmanifest`;
    this.setLink('manifest', manifestHref);
    this.activeManifestSchoolId.set(schoolId);

    const iconUrl = branding?.logoUrl?.trim() || DEFAULT_APP_TOUCH_ICON;
    this.setLink('apple-touch-icon', iconUrl);
    this.setLink('icon', branding?.logoUrl?.trim() || 'favicon.png');

    const appTitle = branding?.nom || APP_NAME;
    this.setMeta(
      'apple-mobile-web-app-title',
      this.shortTitle(appTitle === APP_NAME ? APP_NAME : `${APP_NAME} — ${appTitle}`),
    );
    this.setThemeColor(this.themeColorFor(branding));
    this.document.title = appTitle === APP_NAME ? APP_NAME : `${appTitle} - ${APP_NAME}`;
  }

  rememberSchoolContext(schoolId: string): void {
    const normalized = schoolId.trim();
    if (!normalized) return;
    try {
      this.document.defaultView?.localStorage.setItem(this.schoolStorageKey, normalized);
    } catch {
      // Storage can be unavailable in private browsing.
    }
  }

  preferredSchoolId(): string | null {
    try {
      return this.document.defaultView?.localStorage.getItem(this.schoolStorageKey) || null;
    } catch {
      return null;
    }
  }

  /**
   * Dernier branding connu pour une école/portail, gardé en cache local pour
   * peindre le bon logo/nom dès le premier rendu d'un rafraîchissement — sans
   * ce cache, l'écran de login affiche le « Portail École » générique le
   * temps que l'appel réseau `login-branding` réponde.
   */
  cacheLoginBranding(key: string, branding: SchoolLoginBranding): void {
    try {
      const raw = this.document.defaultView?.localStorage.getItem(this.loginBrandingStorageKey);
      const store: Record<string, SchoolLoginBranding> = raw ? JSON.parse(raw) : {};
      const keys = [
        ...new Set([key, branding._id, branding.slug].filter((value): value is string => !!value)),
      ];
      const serialized = JSON.stringify(branding);
      if (keys.every((cacheKey) => JSON.stringify(store[cacheKey]) === serialized)) return;
      keys.forEach((cacheKey) => {
        store[cacheKey] = branding;
      });
      this.document.defaultView?.localStorage.setItem(
        this.loginBrandingStorageKey,
        JSON.stringify(store),
      );
    } catch {
      // Storage can be unavailable in private browsing.
    }
  }

  getCachedLoginBranding(key: string): SchoolLoginBranding | null {
    try {
      const raw = this.document.defaultView?.localStorage.getItem(this.loginBrandingStorageKey);
      if (!raw) return null;
      const store = JSON.parse(raw) as Record<string, SchoolLoginBranding>;
      return store[key] ?? null;
    } catch {
      return null;
    }
  }

  reset(): void {
    try {
      this.document.defaultView?.localStorage.removeItem(this.schoolStorageKey);
    } catch {
      // Storage can be unavailable in private browsing.
    }
    this.useDefaultBranding();
    this.document.title = 'DONISO';
  }

  logoUrlFor(branding?: SchoolLoginBranding | null): string | null {
    return branding?.logoUrl?.trim() || this.defaultIcon;
  }

  loginVisualUrlFor(branding?: SchoolLoginBranding | null): string | null {
    if (branding?.loginMarketingUrl) return branding.loginMarketingUrl;
    if (this.isLadonisoSchool(branding) && this.isPremiumAllowed(branding)) {
      return this.ladonisoLoginVisual;
    }
    if (this.isJinSchool(branding)) {
      return this.jinLoginVisual;
    }
    if (this.isHillsViewSchool(branding)) {
      return this.hillsLoginVisual;
    }
    return null;
  }

  markLogoLoadFailed(url?: string | null): void {
    if (!url || url.includes(this.defaultIcon)) return;
    this.failedLogoUrl.set(url);
  }

  markLoginVisualLoadFailed(url?: string | null): void {
    if (!url) return;
    this.failedLoginVisualUrl.set(url);
  }

  isLadonisoSchool(branding?: SchoolLoginBranding | null): boolean {
    const identity = [branding?.slug, branding?.nom].filter(Boolean).join(' ');
    return /ladoni\s*-?\s*s[oô]/i.test(identity) || /ladoniso/i.test(identity);
  }

  isJinSchool(branding?: SchoolLoginBranding | null): boolean {
    const identity = [branding?.slug, branding?.nom].filter(Boolean).join(' ');
    return /\bjin\s*-?\s*a\b/i.test(identity) || /jin-a-school/i.test(identity);
  }

  isHillsViewSchool(branding?: SchoolLoginBranding | null): boolean {
    const identity = [branding?.slug, branding?.nom].filter(Boolean).join(' ');
    return /hills?\s*-?\s*view/i.test(identity) || /hvis/i.test(identity);
  }

  isStandaloneApp(): boolean {
    const win = this.document.defaultView;
    if (!win) return false;
    const navigatorWithStandalone = win.navigator as Navigator & { standalone?: boolean };
    const standaloneDisplayMode =
      typeof win.matchMedia === 'function'
        ? win.matchMedia('(display-mode: standalone)').matches
        : false;
    return standaloneDisplayMode || navigatorWithStandalone.standalone === true;
  }

  markPwaInstalledForSchool(schoolId?: string | null, schoolSlug?: string | null): void {
    const keys = this.pwaInstallKeys(schoolId, schoolSlug);
    if (!keys.length) return;

    try {
      const store = this.readInstalledPwaStore();
      keys.forEach((key) => {
        store[key] = true;
      });
      this.document.defaultView?.localStorage.setItem(
        this.installedPwaStorageKey,
        JSON.stringify(store),
      );
    } catch {
      // Storage can be unavailable in private browsing.
    }
  }

  hasInstalledPwaForSchool(schoolId?: string | null, schoolSlug?: string | null): boolean {
    if (this.isStandaloneApp()) return true;

    const keys = this.pwaInstallKeys(schoolId, schoolSlug);
    if (!keys.length) return false;

    try {
      const store = this.readInstalledPwaStore();
      return keys.some((key) => store[key] === true);
    } catch {
      return false;
    }
  }

  useDefaultBranding(): void {
    this.brandingPending.set(false);
    this.currentBranding.set(null);
    this.activeManifestSchoolId.set(null);
    this.setLink('manifest', 'manifest.webmanifest');
    this.setLink('apple-touch-icon', DEFAULT_APP_TOUCH_ICON);
    this.setLink('icon', 'favicon.png');
    this.setMeta('apple-mobile-web-app-title', 'DONISO');
    this.setThemeColor('#0f5f46');
  }

  isSchoolManifestActive(schoolId?: string | null): boolean {
    const activeSchoolId = this.activeManifestSchoolId();
    if (schoolId && activeSchoolId !== schoolId) return false;
    if (!activeSchoolId) return false;
    const manifest = this.document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    return (
      !!manifest?.href && /\/schools\/public\/[^/]+\/manifest\.webmanifest$/.test(manifest.href)
    );
  }

  private setLink(rel: string, href: string): void {
    let link = this.document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
    if (!link) {
      link = this.document.createElement('link');
      link.rel = rel;
      this.document.head.appendChild(link);
    }
    link.href = href;
    if (rel === 'icon') link.removeAttribute('type');
  }

  private setMeta(name: string, content: string): void {
    const meta = this.ensureMeta(name);
    meta.content = content;
  }

  private setThemeColor(lightColor: string): void {
    const meta = this.ensureMeta('theme-color');
    meta.dataset['lightColor'] = lightColor;
    meta.content = this.effectiveThemeColor(lightColor);
  }

  private ensureMeta(name: string): HTMLMetaElement {
    let meta = this.document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
    if (!meta) {
      meta = this.document.createElement('meta');
      meta.name = name;
      this.document.head.appendChild(meta);
    }
    return meta;
  }

  private effectiveThemeColor(lightColor: string): string {
    const theme = this.document.documentElement.dataset['theme'];
    if (theme === 'contrast') return this.contrastThemeColor;
    if (theme === 'dark') return this.darkThemeColor;
    return lightColor;
  }

  private shortTitle(value: string): string {
    return (
      value
        .replace(/\b(abidjan|maternelle|primaire|college|lycee|ecole|école)\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 24) || 'DONISO'
    );
  }

  private themeColorFor(branding?: SchoolLoginBranding | null): string {
    if (this.tenantTheme.presetId(branding) === 'clair-de-lune')
      return this.tenantTheme.chromeColor(branding);
    const themeDisabled =
      branding?.theme?.preset === 'premium-noir-or' && !this.isPremiumAllowed(branding);
    const configured = themeDisabled
      ? null
      : (branding?.theme?.navBackground ?? branding?.theme?.primary);
    if (configured) return configured;
    if (this.isLadonisoSchool(branding) && this.isPremiumAllowed(branding)) return '#111111';
    if (this.isJinSchool(branding)) return '#0b3f74';
    if (this.isHillsViewSchool(branding)) return '#1f3a75';
    return '#0f766e';
  }

  private isPremiumAllowed(branding?: SchoolLoginBranding | null): boolean {
    return (
      !branding?.allowedThemePresets || branding.allowedThemePresets.includes('premium-noir-or')
    );
  }

  private pwaInstallKeys(schoolId?: string | null, schoolSlug?: string | null): string[] {
    const keys: string[] = [];
    const normalizedId = schoolId?.trim();
    const normalizedSlug = schoolSlug?.trim().toLowerCase();

    if (normalizedId) keys.push(`id:${normalizedId}`);
    if (normalizedSlug) keys.push(`slug:${normalizedSlug}`);

    return keys;
  }

  private readInstalledPwaStore(): Record<string, true> {
    const raw = this.document.defaultView?.localStorage.getItem(this.installedPwaStorageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, true] => entry[1] === true),
    );
  }
}
