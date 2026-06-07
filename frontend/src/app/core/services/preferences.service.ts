import { computed, effect, Injectable, signal } from '@angular/core';

export type ThemePreference = 'system' | 'light' | 'dark' | 'contrast';
export type EffectiveTheme = 'light' | 'dark' | 'contrast';
export type DensityPreference = 'comfortable' | 'standard' | 'compact';
export type FontSizePreference = 'small' | 'normal' | 'large' | 'xlarge';
export type DatasetModePreference = 'live' | 'demo-ministere' | 'pilot';
export type DefaultScopePreference = 'auto' | 'national' | 'territorial' | 'school';
export type TableRowsPreference = 10 | 25 | 50 | 100;

export interface UiPreferences {
  theme: ThemePreference;
  density: DensityPreference;
  fontSize: FontSizePreference;
  reduceMotion: boolean;
  datasetMode: DatasetModePreference;
  schoolYear: string;
  defaultScope: DefaultScopePreference;
  tableRows: TableRowsPreference;
  hideResolved: boolean;
}

const STORAGE_KEY = 'doniso.uiPreferences';

const DEFAULT_PREFERENCES: UiPreferences = {
  theme: 'system',
  density: 'standard',
  fontSize: 'normal',
  reduceMotion: false,
  datasetMode: 'live',
  schoolYear: '2025-2026',
  defaultScope: 'auto',
  tableRows: 25,
  hideResolved: true,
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
      datasetMode: this.oneOf(
        value.datasetMode,
        ['live', 'demo-ministere', 'pilot'],
        DEFAULT_PREFERENCES.datasetMode,
      ),
      schoolYear:
        typeof value.schoolYear === 'string' && value.schoolYear.trim()
          ? value.schoolYear.trim()
          : DEFAULT_PREFERENCES.schoolYear,
      defaultScope: this.oneOf(
        value.defaultScope,
        ['auto', 'national', 'territorial', 'school'],
        DEFAULT_PREFERENCES.defaultScope,
      ),
      tableRows: this.oneOf(value.tableRows, [10, 25, 50, 100], DEFAULT_PREFERENCES.tableRows),
      hideResolved:
        typeof value.hideResolved === 'boolean'
          ? value.hideResolved
          : DEFAULT_PREFERENCES.hideResolved,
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
    // US-UX-03 — `accent` retiré : couleur uniforme inter-rôles, plus d'écriture data-accent.
    root.dataset['density'] = preferences.density;
    root.dataset['fontSize'] = preferences.fontSize;
    root.dataset['datasetMode'] = preferences.datasetMode;
    root.dataset['tableRows'] = `${preferences.tableRows}`;
    root.classList.toggle('dark', effectiveTheme === 'dark' || effectiveTheme === 'contrast');
    root.classList.toggle('contrast', effectiveTheme === 'contrast');
    root.classList.toggle('reduce-motion', preferences.reduceMotion);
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
