import { SCHOOL_THEME_CATALOG, THEME_PRESETS } from './school-theme-catalog';
import {
  PUBLIC_SCHOOL_THEME_PRESETS,
  SCHOOL_THEME_PRESETS,
  SchoolThemePreset,
  SchoolLoginBranding,
} from './schools-api.service';
import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { PwaBrandingService } from './pwa-branding.service';
import { AuthService } from '../auth/auth.service';

export type ThemePreference = 'system' | 'light' | 'dark' | 'contrast';
export type EffectiveTheme = 'light' | 'dark' | 'contrast';
export type DensityPreference = 'comfortable' | 'standard' | 'compact';
export type FontSizePreference = 'small' | 'normal' | 'large' | 'xlarge';
/**
 * Palette de marque, indépendante du mode clair/sombre/contraste : « ivoire »
 * est l'identité DONISO d'origine (vert forêt / orange soleil), « aurore »
 * une seconde identité bleu/violet/magenta proposée dans les préférences.
 * Chacune définit ses propres jeux de tokens clair ET sombre.
 */
export type PalettePreference = 'ivoire' | 'aurore' | SchoolThemePreset;

export interface UiPreferences {
  theme: ThemePreference;
  palette: PalettePreference;
  density: DensityPreference;
  fontSize: FontSizePreference;
  reduceMotion: boolean;
  /**
   * Affiche, au 3e trimestre du bulletin, une proposition de décision de fin
   * d'année (admis/maintenu). Désactivé par défaut : la décision reste du
   * ressort du conseil des maîtres (réglementation ivoirienne).
   */
  bulletinDecision: boolean;
}

const LEGACY_STORAGE_KEY = 'doniso.uiPreferences';
const STORAGE_PREFIX = 'doniso.uiPreferences';
const DEFAULT_LIGHT_THEME_COLOR = '#0f5f46';
const DARK_THEME_COLOR = '#07110f';
const CONTRAST_THEME_COLOR = '#000000';
const SYSTEM_DEFAULT_MIGRATION_SUFFIX = '.default-light-v1';

const DEFAULT_PREFERENCES: UiPreferences = {
  theme: 'light',
  palette: 'ivoire',
  density: 'standard',
  fontSize: 'normal',
  reduceMotion: false,
  bulletinDecision: false,
};

@Injectable({ providedIn: 'root' })
export class PreferencesService {
  private readonly pwaBranding = inject(PwaBrandingService);
  private readonly auth = inject(AuthService);
  private readonly prefersDark = signal(this.readSystemDarkMode());
  private activeStorageKey = this.storageKeyFor(this.currentTenantId(), this.currentUserId());

  readonly panelOpen = signal(false);
  readonly preferences = signal<UiPreferences>(this.loadPreferences(this.activeStorageKey));
  readonly effectiveTheme = computed<EffectiveTheme>(() => {
    const theme = this.preferences().theme;

    if (theme === 'contrast') return 'contrast';
    if (theme === 'system') return this.prefersDark() ? 'dark' : 'light';
    return theme;
  });

  /** Styles privés que le serveur a attribués à l'école active. */
  readonly schoolStyles = computed(() => {
    const branding = this.pwaBranding.currentBranding();
    const userSchool = this.auth.currentUser()?.ecoleId;
    if (!branding || (userSchool && branding._id !== userSchool)) return [];
    return SCHOOL_THEME_CATALOG.filter(
      (style) =>
        !PUBLIC_SCHOOL_THEME_PRESETS.includes(style.id) &&
        branding.allowedThemePresets?.includes(style.id),
    ).map((style) => ({ ...style, palette: THEME_PRESETS[style.id] }));
  });

  readonly effectivePalette = computed<PalettePreference>(() => {
    const palette = this.preferences().palette;
    return palette === 'ivoire' ||
      palette === 'aurore' ||
      this.schoolStyles().some((style) => style.id === palette)
      ? palette
      : 'ivoire';
  });

  /** Surcharge personnelle, sans changer l'identité partagée de l'établissement. */
  readonly themeBranding = computed<SchoolLoginBranding | null>(() => {
    const branding = this.pwaBranding.currentBranding();
    const palette = this.effectivePalette();
    if (!branding || palette === 'ivoire' || palette === 'aurore') return branding;
    return { ...branding, theme: { preset: palette } };
  });

  constructor() {
    this.watchSystemTheme();

    effect(() => {
      const tenantId = this.currentTenantId();
      const userId = this.currentUserId();
      const nextKey = this.storageKeyFor(tenantId, userId);
      if (nextKey !== this.activeStorageKey) {
        this.activeStorageKey = nextKey;
        this.preferences.set(this.loadPreferences(nextKey));
      }
    });

    effect(() => {
      this.applyToDocument(this.preferences(), this.effectiveTheme());
      this.savePreferences(this.preferences(), this.activeStorageKey);
    });
  }

  openPanel(): void {
    this.panelOpen.set(true);
  }

  closePanel(): void {
    this.panelOpen.set(false);
  }

  togglePanel(): void {
    this.panelOpen.update((open) => !open);
  }

  update<K extends keyof UiPreferences>(key: K, value: UiPreferences[K]): void {
    if (
      key === 'palette' &&
      value !== 'ivoire' &&
      value !== 'aurore' &&
      !this.schoolStyles().some((style) => style.id === value)
    )
      return;
    this.preferences.update((current) => ({ ...current, [key]: value }));
  }

  toggleTheme(): void {
    const nextTheme: ThemePreference = this.effectiveTheme() === 'dark' ? 'light' : 'dark';
    this.update('theme', nextTheme);
  }

  reset(): void {
    this.preferences.set({ ...DEFAULT_PREFERENCES });
  }

  private loadPreferences(storageKey: string): UiPreferences {
    const stored = this.readStorage(storageKey) ?? this.readStorage(LEGACY_STORAGE_KEY);
    const legacyDarkMode = this.readStorage('darkMode') === '1';

    if (!stored) {
      return {
        ...DEFAULT_PREFERENCES,
        theme:
          storageKey.endsWith('.anonymous') && legacyDarkMode ? 'dark' : DEFAULT_PREFERENCES.theme,
      };
    }

    try {
      const normalized = this.normalize(JSON.parse(stored) as Partial<UiPreferences>);
      return this.migrateOldSystemDefault(normalized, storageKey);
    } catch {
      return { ...DEFAULT_PREFERENCES };
    }
  }

  private normalize(value: Partial<UiPreferences>): UiPreferences {
    return {
      theme: this.oneOf(
        value.theme,
        ['system', 'light', 'dark', 'contrast'],
        DEFAULT_PREFERENCES.theme,
      ),
      palette: this.oneOf(
        value.palette,
        ['ivoire', 'aurore', ...SCHOOL_THEME_PRESETS],
        DEFAULT_PREFERENCES.palette,
      ),
      density: this.oneOf(
        value.density,
        ['comfortable', 'standard', 'compact'],
        DEFAULT_PREFERENCES.density,
      ),
      fontSize: this.oneOf(
        value.fontSize,
        ['small', 'normal', 'large', 'xlarge'],
        DEFAULT_PREFERENCES.fontSize,
      ),
      reduceMotion:
        typeof value.reduceMotion === 'boolean'
          ? value.reduceMotion
          : DEFAULT_PREFERENCES.reduceMotion,
      bulletinDecision:
        typeof value.bulletinDecision === 'boolean'
          ? value.bulletinDecision
          : DEFAULT_PREFERENCES.bulletinDecision,
    };
  }

  private oneOf<T extends string | number>(value: unknown, allowed: readonly T[], fallback: T): T {
    return allowed.includes(value as T) ? (value as T) : fallback;
  }

  /**
   * Avant l'uniformisation cross-platform, la valeur par défaut était `system`.
   * On migre une seule fois ces anciennes préférences vers `light`.
   *
   * Si l'utilisateur choisit ensuite explicitement `system`, le marqueur de
   * migration existe déjà et son choix sera conservé.
   */
  private migrateOldSystemDefault(preferences: UiPreferences, storageKey: string): UiPreferences {
    if (preferences.theme !== 'system') return preferences;

    const migrationKey = `${storageKey}${SYSTEM_DEFAULT_MIGRATION_SUFFIX}`;
    if (this.readStorage(migrationKey) === '1') return preferences;

    this.writeStorage(migrationKey, '1');
    return { ...preferences, theme: 'light' };
  }

  private savePreferences(preferences: UiPreferences, storageKey: string): void {
    try {
      globalThis.localStorage?.setItem(storageKey, JSON.stringify(preferences));
      globalThis.localStorage?.setItem('darkMode', this.effectiveTheme() === 'dark' ? '1' : '0');
    } catch {
      // Préférences non critiques : l'app reste utilisable si le stockage est indisponible.
    }
  }

  private applyToDocument(preferences: UiPreferences, effectiveTheme: EffectiveTheme): void {
    if (typeof document === 'undefined') return;

    const root = document.documentElement;
    root.dataset['theme'] = effectiveTheme;
    root.dataset['palette'] = this.effectivePalette();
    root.dataset['density'] = preferences.density;
    root.dataset['fontSize'] = preferences.fontSize;
    root.classList.toggle('dark', effectiveTheme === 'dark' || effectiveTheme === 'contrast');
    root.classList.toggle('contrast', effectiveTheme === 'contrast');
    root.classList.toggle('reduce-motion', preferences.reduceMotion);
    root.style.colorScheme = effectiveTheme === 'light' ? 'light' : 'dark';
    this.applyBrowserChrome(effectiveTheme);
  }

  private applyBrowserChrome(effectiveTheme: EffectiveTheme): void {
    const themeColorMeta = this.ensureMeta('theme-color');
    if (!themeColorMeta.dataset['lightColor']) {
      themeColorMeta.dataset['lightColor'] = themeColorMeta.content || DEFAULT_LIGHT_THEME_COLOR;
    }
    themeColorMeta.content = this.themeColorFor(
      effectiveTheme,
      themeColorMeta.dataset['lightColor'],
    );

    this.ensureMeta('color-scheme').content = 'light dark';
  }

  private themeColorFor(effectiveTheme: EffectiveTheme, lightColor?: string): string {
    if (effectiveTheme === 'contrast') return CONTRAST_THEME_COLOR;
    if (effectiveTheme === 'dark') return DARK_THEME_COLOR;
    return lightColor || DEFAULT_LIGHT_THEME_COLOR;
  }

  private ensureMeta(name: string): HTMLMetaElement {
    let meta = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = name;
      document.head.appendChild(meta);
    }
    return meta;
  }

  private currentTenantId(): string | null {
    return (
      this.auth.currentUser()?.ecoleId ??
      this.pwaBranding.activeManifestSchoolId() ??
      this.pwaBranding.preferredSchoolId()
    );
  }

  private currentUserId(): string | null {
    return this.auth.currentUser()?.userId ?? null;
  }

  private storageKeyFor(tenantId?: string | null, userId?: string | null): string {
    const normalized = tenantId?.trim();
    const normalizedUser = userId?.trim();
    return `${STORAGE_PREFIX}.${normalized || 'global'}.${normalizedUser || 'anonymous'}`;
  }

  private readStorage(key: string): string | null {
    try {
      return globalThis.localStorage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  private writeStorage(key: string, value: string): void {
    try {
      globalThis.localStorage?.setItem(key, value);
    } catch {
      // Stockage non critique.
    }
  }

  private readSystemDarkMode(): boolean {
    if (typeof globalThis.matchMedia !== 'function') return false;
    return globalThis.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  private watchSystemTheme(): void {
    if (typeof globalThis.matchMedia !== 'function') return;

    const media = globalThis.matchMedia('(prefers-color-scheme: dark)');
    const listener = (event: MediaQueryListEvent) => this.prefersDark.set(event.matches);
    media.addEventListener?.('change', listener);
  }
}
