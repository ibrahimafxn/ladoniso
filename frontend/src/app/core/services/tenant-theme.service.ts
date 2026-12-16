import { DEFAULT_THEME, THEME_PRESETS, ResolvedTenantTheme } from './school-theme-catalog';
import { Injectable } from '@angular/core';
import type {
  SchoolLoginBranding,
  SchoolThemeConfig,
  SchoolThemePreset,
} from './schools-api.service';
import { SCHOOL_THEME_PRESETS, PUBLIC_SCHOOL_THEME_PRESETS } from './schools-api.service';

type TenantColorMode = 'light' | 'dark' | 'contrast';

const LEGACY_THEMES: Array<{ match: RegExp; theme: Partial<ResolvedTenantTheme> }> = [
  {
    match: /ladoni\s*-?\s*s[oô]|ladoniso/i,
    theme: {
      primary: '#141414',
      primaryDark: '#050505',
      primaryLight: '#fff7cf',
      secondary: '#e30613',
      accent: '#ffd600',
      accentDark: '#f0ad00',
      accentLight: '#fff7cc',
      background: '#fffaf0',
      surface: '#ffffff',
      surfaceAlt: '#fff7dc',
      text: '#171717',
      textMuted: '#645f56',
      border: '#eadfbe',
      navBackground: '#111111',
      navBackgroundStrong: '#050505',
      navText: '#fffdf4',
      navActiveText: '#ffd600',
      success: '#00a651',
      warning: '#ffd600',
      danger: '#e30613',
    },
  },
  {
    match: /\bjin\s*-?\s*a\b|jin-a-school/i,
    theme: {
      primary: '#1461c9',
      primaryDark: '#0e4aa0',
      primaryLight: '#e8f1fe',
      secondary: '#1c86e0',
      accent: '#f4b81f',
      accentDark: '#cf9612',
      accentLight: '#fff4d2',
      background: '#eef5fc',
      surface: '#ffffff',
      surfaceAlt: '#eaf3fd',
      text: '#0f2740',
      textMuted: '#51677c',
      border: '#d0e2f4',
      navBackground: '#0b3f74',
      navBackgroundStrong: '#072b50',
      navText: '#eff7ff',
      navActiveText: '#ffffff',
      success: '#1f9d57',
      warning: '#f4b81f',
    },
  },
  {
    match: /hills?\s*-?\s*view|hvis/i,
    theme: {
      primary: '#1f3a75',
      primaryDark: '#142757',
      primaryLight: '#edf2fb',
      secondary: '#35519c',
      accent: '#dc3c3c',
      accentDark: '#b32c2c',
      accentLight: '#fbe1e1',
      background: '#f5f7fc',
      surface: '#ffffff',
      surfaceAlt: '#eef2fb',
      text: '#17213b',
      textMuted: '#52607e',
      border: '#d8deef',
      navBackground: '#1f3a75',
      navBackgroundStrong: '#2f4f99',
      navText: '#f7f9ff',
      navActiveText: '#ffffff',
      success: '#1f7a3b',
      warning: '#f4b81f',
    },
  },
];

@Injectable({ providedIn: 'root' })
export class TenantThemeService {
  presetId(branding?: SchoolLoginBranding | null): SchoolThemePreset | null {
    const allowed = this.allowedPresetSet(branding);
    const configured = branding?.theme?.preset;
    if (this.isKnownPreset(configured) && allowed.has(configured)) {
      return configured;
    }

    // Compatibilité historique : Ladonisô garde le rendu premium tant que
    // l'établissement n'a pas fait un choix explicite.
    const identity = [branding?.slug, branding?.nom].filter(Boolean).join(' ');
    return /ladoni\s*-?\s*s[oô]|ladoniso/i.test(identity) && allowed.has('premium-noir-or')
      ? 'premium-noir-or'
      : null;
  }

  resolve(branding?: SchoolLoginBranding | null): ResolvedTenantTheme {
    const identity = [branding?.slug, branding?.nom].filter(Boolean).join(' ');
    const legacyEntry = LEGACY_THEMES.find((entry) => entry.match.test(identity));
    const legacyPremiumDisabled =
      legacyEntry?.match.test('ladoniso') &&
      !this.allowedPresetSet(branding).has('premium-noir-or');
    const legacy = legacyPremiumDisabled ? {} : (legacyEntry?.theme ?? {});
    const presetId = this.presetId(branding);
    const preset = presetId ? THEME_PRESETS[presetId] : {};
    const theme =
      branding?.theme?.preset && presetId !== branding.theme.preset ? {} : (branding?.theme ?? {});

    // Priorité : socle DONISO < compatibilité historique < preset partagé
    // < éventuels overrides de couleurs du tenant.
    return { ...DEFAULT_THEME, ...legacy, ...preset, ...theme };
  }

  private allowedPresetSet(branding?: SchoolLoginBranding | null): Set<SchoolThemePreset> {
    const values =
      branding?.allowedThemePresets?.filter(this.isKnownPreset) ?? PUBLIC_SCHOOL_THEME_PRESETS;
    return new Set(values);
  }

  private isKnownPreset(value: unknown): value is SchoolThemePreset {
    return SCHOOL_THEME_PRESETS.includes(value as SchoolThemePreset);
  }

  cssVariables(
    branding?: SchoolLoginBranding | null,
    mode: TenantColorMode = 'light',
  ): Record<string, string> {
    const t = this.resolveForMode(this.resolve(branding), mode);
    return {
      '--color-primary': t.primary,
      '--color-primary-dark': t.primaryDark,
      '--color-primary-light': t.primaryLight,
      '--color-secondary': t.secondary,
      '--color-accent': t.accent,
      '--color-accent-dark': t.accentDark,
      '--color-accent-light': t.accentLight,
      '--color-bg': t.background,
      '--color-surface': t.surface,
      '--color-surface-alt': t.surfaceAlt,
      '--color-text': t.text,
      '--color-text-light': t.textMuted,
      '--color-border': t.border,
      '--color-nav-bg': t.navBackground,
      '--color-nav-bg-strong': t.navBackgroundStrong,
      '--color-nav-text': t.navText,
      '--color-nav-active-text': t.navActiveText,
      '--color-success': t.success,
      '--color-warning': t.warning,
      '--color-danger': t.danger,
      '--brand-primary': t.primary,
      '--brand-primary-hover': t.primaryDark,
      '--brand-primary-soft': t.primaryLight,
      '--brand-secondary': t.secondary,
      '--brand-accent': t.accent,
      '--brand-accent-hover': t.accentDark,
      '--surface': t.surface,
      '--surface-muted': t.surfaceAlt,
      '--intent-success': t.success,
      '--intent-warning': t.warning,
      '--intent-danger': t.danger,
      '--ios-bg': t.background,
      '--ios-surface': t.surface,
      '--ios-surface-2': t.surfaceAlt,
      '--ios-label': t.text,
      '--ios-secondary': t.textMuted,
      '--ios-blue': t.primary,
      '--ios-green': t.success,
      '--ios-orange': t.accent,
      '--ios-red': t.danger,
    };
  }

  private resolveForMode(theme: ResolvedTenantTheme, mode: TenantColorMode): ResolvedTenantTheme {
    if (mode === 'light') return theme;

    if (mode === 'contrast') {
      return {
        ...theme,
        primary: '#ffd23f',
        primaryDark: '#ffffff',
        primaryLight: '#222222',
        secondary: '#ffffff',
        accent: '#ffd23f',
        accentDark: '#ffffff',
        accentLight: '#111111',
        background: '#000000',
        surface: '#111111',
        surfaceAlt: '#000000',
        text: '#ffffff',
        textMuted: '#f5f5f5',
        border: '#ffffff',
        navBackground: '#000000',
        navBackgroundStrong: '#000000',
        navText: '#ffffff',
        navActiveText: '#ffd23f',
        success: '#4ade80',
        warning: '#ffd23f',
        danger: '#ff6b73',
      };
    }

    if (theme.preset === 'clair-de-lune') {
      return {
        ...theme,
        primary: '#83c9ed',
        primaryDark: '#b9e4fa',
        primaryLight: '#10364b',
        secondary: '#abd86b',
        accent: '#f49bd0',
        accentDark: '#ffd0ea',
        accentLight: '#402037',
        background: '#09151e',
        surface: '#10232f',
        surfaceAlt: '#172e3b',
        text: '#f4f9fc',
        textMuted: '#b5cbd6',
        border: '#35515f',
        navBackground: '#081722',
        navBackgroundStrong: '#060f17',
        navText: '#f4f9fc',
        navActiveText: '#ffd07a',
        success: '#86d7a1',
        warning: '#ffd07a',
        danger: '#ff9d9d',
      };
    }
    if (theme.preset === 'premium-noir-or') {
      return {
        ...theme,
        primary: '#ff858b',
        primaryDark: '#ffb4b8',
        primaryLight: '#331317',
        secondary: '#ffd600',
        accent: '#ffd600',
        accentDark: '#ffe978',
        accentLight: '#2b260d',
        background: '#090907',
        surface: '#141411',
        surfaceAlt: '#1d1a14',
        text: '#fff8e6',
        textMuted: '#cfc4aa',
        border: '#403822',
        navBackground: '#050505',
        navBackgroundStrong: '#111111',
        navText: '#fffdf4',
        navActiveText: '#ffd600',
        success: '#4ade80',
        warning: '#ffd600',
        danger: '#ff6b73',
      };
    }

    // Les couleurs saisies par l'école peuvent aller du noir au blanc.
    // Les liens et les fonds de navigation ont donc des contraintes opposées.
    const primary = this.onDark(theme.primary);
    const accent = this.onDark(theme.accent);
    return {
      ...theme,
      primary,
      primaryDark: this.mixHex(primary, '#ffffff', 0.35),
      primaryLight: this.mixHex(primary, '#111713', 0.85),
      secondary: this.onDark(theme.secondary),
      accent,
      accentDark: this.mixHex(accent, '#ffffff', 0.35),
      accentLight: this.mixHex(accent, '#111713', 0.85),
      background: '#090d0b',
      surface: '#111713',
      surfaceAlt: '#18211c',
      text: '#f7faf8',
      textMuted: '#b7c2bc',
      border: '#314039',
      navBackground: this.mixHex(theme.navBackground, '#070c0a', 0.89),
      navBackgroundStrong: this.mixHex(theme.navBackgroundStrong, '#040806', 0.94),
      navText: '#f8faf9',
      navActiveText: accent,
      success: this.onDark(theme.success),
      warning: this.onDark(theme.warning),
      danger: this.onDark(theme.danger),
    };
  }

  private onDark(hex: string): string {
    for (const ratio of [0, 0.2, 0.35, 0.5, 0.65, 0.72]) {
      const color = this.mixHex(hex, '#ffffff', ratio);
      if (!this.isDark(color)) return color;
    }
    return '#b7c2bc';
  }

  private mixHex(base: string, target: string, targetRatio: number): string {
    const parse = (hex: string): [number, number, number] | null => {
      const value = hex.replace('#', '');
      if (!/^[0-9a-fA-F]{6}$/.test(value)) return null;
      return [
        Number.parseInt(value.slice(0, 2), 16),
        Number.parseInt(value.slice(2, 4), 16),
        Number.parseInt(value.slice(4, 6), 16),
      ];
    };

    const a = parse(base);
    const b = parse(target);
    if (!a || !b) return base;

    const ratio = Math.min(1, Math.max(0, targetRatio));
    const channel = (index: number) =>
      Math.round(a[index] * (1 - ratio) + b[index] * ratio)
        .toString(16)
        .padStart(2, '0');

    return `#${channel(0)}${channel(1)}${channel(2)}`;
  }

  chromeColor(branding?: SchoolLoginBranding | null): string {
    return this.resolve(branding).navBackground;
  }

  statusBarContent(branding?: SchoolLoginBranding | null): 'light' | 'dark' {
    return this.isDark(this.chromeColor(branding)) ? 'light' : 'dark';
  }

  private isDark(hex: string): boolean {
    const value = hex.replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(value)) return true;
    const r = Number.parseInt(value.slice(0, 2), 16) / 255;
    const g = Number.parseInt(value.slice(2, 4), 16) / 255;
    const b = Number.parseInt(value.slice(4, 6), 16) / 255;
    const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const luminance = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
    return luminance < 0.45;
  }
}
