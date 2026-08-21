import { DOCUMENT } from '@angular/common';
import { computed, Injectable, inject, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { SchoolLoginBranding } from './schools-api.service';

@Injectable({ providedIn: 'root' })
export class PwaBrandingService {
  private readonly document = inject(DOCUMENT);
  private readonly defaultIcon = 'assets/icons/doniso-symbol.svg';
  private readonly schoolStorageKey = 'doniso-pwa-school-id';
  private readonly loginBrandingStorageKey = 'doniso-login-branding';
  private readonly installedPwaStorageKey = 'doniso-pwa-installed-schools';
  private readonly collinettesLogo = 'assets/images/les-collinettes-logo.jpg';
  private readonly ladonisoLogo = 'assets/icons/ladoniso-logo.jpg';
  private readonly ladonisoLoginVisual = 'assets/images/ladoniso_rentree_wide.png';
  private readonly jinLogo = 'assets/images/jin-a-school-logo.png';
  private readonly jinLoginVisual = 'assets/images/jin-a-school-login.jpg';
  private readonly hillsLogo = 'assets/images/hills-view-logo.svg';
  private readonly hillsLoginVisual = 'assets/images/hills-view-login.svg';
  private readonly darkThemeColor = '#07110f';
  private readonly contrastThemeColor = '#000000';

  /** Branding actif, partagé par le shell, la navigation et les dashboards. */
  readonly currentBranding = signal<SchoolLoginBranding | null>(null);
  readonly activeManifestSchoolId = signal<string | null>(null);
  readonly schoolLogoUrl = computed(() => this.logoUrlFor(this.currentBranding()));
  readonly schoolLogoBackground = computed(() => {
    const logoUrl = this.schoolLogoUrl();
    if (!logoUrl) return 'none';
    return `url("${logoUrl.replace(/["\\]/g, '\\$&')}")`;
  });

  brandingFromSchoolContext(
    schoolId?: string | null,
    schoolSlug?: string | null,
  ): SchoolLoginBranding | null {
    const normalizedId = schoolId?.trim();
    const normalizedSlug = schoolSlug?.trim();
    if (!normalizedId || !normalizedSlug) return null;
    return {
      _id: normalizedId,
      slug: normalizedSlug,
      nom: normalizedSlug,
      ville: '',
      typeEtablissement: 'mixte',
      logoUrl: null,
      loginMarketingUrl: null,
    };
  }

  applySchoolBranding(schoolId: string, branding?: SchoolLoginBranding | null): void {
    if (!schoolId) {
      this.useDefaultBranding();
      return;
    }

    this.currentBranding.set(branding ?? null);
    this.rememberSchoolContext(schoolId);
    const manifestHref = `${environment.apiUrl}/schools/public/${encodeURIComponent(schoolId)}/manifest.webmanifest`;
    this.setLink('manifest', manifestHref);
    this.activeManifestSchoolId.set(schoolId);

    const iconUrl = this.logoUrlFor(branding) || this.defaultIcon;
    this.setLink('apple-touch-icon', iconUrl);

    const appTitle = branding?.nom || 'Doniso';
    this.setMeta('apple-mobile-web-app-title', this.shortTitle(appTitle));
    this.setThemeColor(this.themeColorFor(branding));
    this.document.title = `${appTitle} - Doniso`;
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
      store[key] = branding;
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
    this.document.title = 'Doniso';
  }

  logoUrlFor(branding?: SchoolLoginBranding | null): string | null {
    if (branding?.nom && /collinettes/i.test(branding.nom)) {
      return this.collinettesLogo;
    }
    if (this.isLadonisoSchool(branding)) {
      return this.ladonisoLogo;
    }
    if (this.isJinSchool(branding)) {
      return this.jinLogo;
    }
    if (this.isHillsViewSchool(branding)) {
      return this.hillsLogo;
    }
    return branding?.logoUrl ?? null;
  }

  loginVisualUrlFor(branding?: SchoolLoginBranding | null): string | null {
    if (this.isLadonisoSchool(branding)) {
      return this.ladonisoLoginVisual;
    }
    if (this.isJinSchool(branding)) {
      return this.jinLoginVisual;
    }
    if (this.isHillsViewSchool(branding)) {
      return this.hillsLoginVisual;
    }
    return branding?.loginMarketingUrl ?? null;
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
    this.currentBranding.set(null);
    this.activeManifestSchoolId.set(null);
    this.removeLink('manifest');
    this.setLink('apple-touch-icon', this.defaultIcon);
    this.setMeta('apple-mobile-web-app-title', 'Doniso');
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
  }

  private removeLink(rel: string): void {
    this.document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`)?.remove();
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
        .slice(0, 24) || 'Doniso'
    );
  }

  private themeColorFor(branding?: SchoolLoginBranding | null): string {
    const configured = branding?.theme?.navBackground ?? branding?.theme?.primary;
    if (configured) return configured;
    if (this.isLadonisoSchool(branding)) return '#111111';
    if (this.isJinSchool(branding)) return '#0b3f74';
    if (this.isHillsViewSchool(branding)) return '#1f3a75';
    return '#0f766e';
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
