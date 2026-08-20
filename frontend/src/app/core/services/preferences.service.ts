import { computed, effect, Injectable, signal } from '@angular/core';

export type ThemePreference = 'system' | 'light' | 'dark' | 'contrast';
export type EffectiveTheme = 'light' | 'dark' | 'contrast';
export type DensityPreference = 'comfortable' | 'standard' | 'compact';
export type FontSizePreference = 'small' | 'normal' | 'large' | 'xlarge';
/**
 * Palette de marque, indépendante du mode clair/sombre/contraste : « ivoire »
 * est l'identité Doniso d'origine (vert forêt / orange soleil), « aurore »
 * une seconde identité bleu/violet/magenta proposée dans les préférences.
 * Chacune définit ses propres jeux de tokens clair ET sombre.
 */
export type PalettePreference = 'ivoire' | 'aurore';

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

const STORAGE_KEY = 'doniso.uiPreferences';
const DEFAULT_LIGHT_THEME_COLOR = '#0f5f46';
const DARK_THEME_COLOR = '#07110f';
const CONTRAST_THEME_COLOR = '#000000';

const DEFAULT_PREFERENCES: UiPreferences = {
  theme: 'system',
  palette: 'ivoire',
  density: 'standard',
  fontSize: 'normal',
  reduceMotion: false,
  bulletinDecision: false,
};

@Injectable({ providedIn: 'root' })
export class PreferencesService {
  private readonly prefersDark = signal(this.readSystemDarkMode());

  readonly panelOpen = signal(false);
  readonly preferences = signal<UiPreferences>(this.loadPreferences());
  readonly effectiveTheme = computed<EffectiveTheme>(() => {
    const theme = this.preferences().theme;

    if (theme === 'contrast') return 'contrast';
    if (theme === 'system') return this.prefersDark() ? 'dark' : 'light';
    return theme;
  });

  constructor() {
    this.watchSystemTheme();

    effect(() => {
      this.applyToDocument(this.preferences(), this.effectiveTheme());
      this.savePreferences(this.preferences());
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
    this.preferences.update((current) => ({ ...current, [key]: value }));
  }

  toggleTheme(): void {
    const nextTheme: ThemePreference = this.effectiveTheme() === 'dark' ? 'light' : 'dark';
    this.update('theme', nextTheme);
  }

  reset(): void {
    this.preferences.set({ ...DEFAULT_PREFERENCES });
  }

  private loadPreferences(): UiPreferences {
    const stored = this.readStorage(STORAGE_KEY);
    const legacyDarkMode = this.readStorage('darkMode') === '1';

    if (!stored) {
      return {
        ...DEFAULT_PREFERENCES,
        theme: legacyDarkMode ? 'dark' : DEFAULT_PREFERENCES.theme,
      };
    }

    try {
      return this.normalize(JSON.parse(stored) as Partial<UiPreferences>);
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
      palette: this.oneOf(value.palette, ['ivoire', 'aurore'], DEFAULT_PREFERENCES.palette),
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

  private savePreferences(preferences: UiPreferences): void {
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(preferences));
      globalThis.localStorage?.setItem('darkMode', this.effectiveTheme() === 'dark' ? '1' : '0');
    } catch {
      // Préférences non critiques : l'app reste utilisable si le stockage est indisponible.
    }
  }

  private applyToDocument(preferences: UiPreferences, effectiveTheme: EffectiveTheme): void {
    if (typeof document === 'undefined') return;

    const root = document.documentElement;
    root.dataset['theme'] = effectiveTheme;
    root.dataset['palette'] = preferences.palette;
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

  private readStorage(key: string): string | null {
    try {
      return globalThis.localStorage?.getItem(key) ?? null;
    } catch {
      return null;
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
