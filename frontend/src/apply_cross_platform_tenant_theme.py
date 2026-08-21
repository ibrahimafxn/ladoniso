#!/usr/bin/env python3
from __future__ import annotations

from pathlib import Path
import sys

ROOT = Path(sys.argv[1] if len(sys.argv) > 1 else '.').resolve()


def read(rel: str) -> str:
    p = ROOT / rel
    if not p.exists():
        raise SystemExit(f'Missing file: {p}')
    return p.read_text(encoding='utf-8')


def write(rel: str, content: str) -> None:
    p = ROOT / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(content, encoding='utf-8')
    print(f'updated {rel}')


def replace_once(text: str, old: str, new: str, rel: str) -> str:
    if old not in text:
        raise SystemExit(f'Expected block not found in {rel}: {old[:120]!r}')
    return text.replace(old, new, 1)


# ---------------------------------------------------------------------------
# 1) Cross-platform browser/WebView normalization
# ---------------------------------------------------------------------------
write('frontend/src/platform-normalization.scss', r'''/*
 * DONISO — Cross-platform rendering contract
 *
 * The design system owns visual appearance. iOS/Android/Chrome/Firefox may
 * differ for safe areas and native status bars, never for colors, typography,
 * radii or control dimensions.
 */

:root {
  --platform-tap-target: 44px;
  --platform-control-radius: var(--radius, 14px);
  --platform-control-bg: var(--color-surface, #fff);
  --platform-control-text: var(--color-text, #1d2a20);
  --platform-control-border: var(--color-border, #d7c8b2);
  --platform-placeholder: var(--color-text-light, #5d6a5f);
  --platform-focus: var(--focus-ring, rgba(22, 96, 63, 0.2));
  --platform-select-chevron: currentColor;
  --platform-font: 'Poppins', Arial, sans-serif;
}

html {
  -webkit-text-size-adjust: 100%;
  text-size-adjust: 100%;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  font-synthesis: none;
}

body,
button,
input,
select,
textarea {
  font-family: var(--font, var(--platform-font));
  font-kerning: normal;
  font-variant-ligatures: common-ligatures;
}

button,
input,
select,
textarea {
  font-size: 1rem;
  line-height: 1.25;
}

button,
input:not([type='checkbox']):not([type='radio']):not([type='range']),
select,
textarea {
  border-radius: var(--platform-control-radius);
}

button,
input[type='button'],
input[type='submit'],
input[type='reset'] {
  -webkit-appearance: none;
  appearance: none;
  min-height: var(--platform-tap-target);
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
}

input:not([type='checkbox']):not([type='radio']):not([type='range']),
textarea,
select {
  background-color: var(--platform-control-bg);
  color: var(--platform-control-text);
  border-color: var(--platform-control-border);
  -webkit-tap-highlight-color: transparent;
}

input::placeholder,
textarea::placeholder {
  color: var(--platform-placeholder);
  opacity: 1;
}

/* Neutralise les décorations propriétaires qui changent la largeur utile. */
input[type='search'] {
  -webkit-appearance: none;
  appearance: none;
}

input[type='search']::-webkit-search-decoration,
input[type='search']::-webkit-search-cancel-button,
input[type='search']::-webkit-search-results-button,
input[type='search']::-webkit-search-results-decoration {
  -webkit-appearance: none;
}

/* Un select dessiné par le DS au lieu d'une flèche différente par OS. */
select:not([multiple]) {
  -webkit-appearance: none;
  appearance: none;
  padding-right: 2.5rem;
  background-image:
    linear-gradient(45deg, transparent 50%, var(--platform-select-chevron) 50%),
    linear-gradient(135deg, var(--platform-select-chevron) 50%, transparent 50%);
  background-position:
    calc(100% - 1rem) 50%,
    calc(100% - 0.72rem) 50%;
  background-size: 0.3rem 0.3rem, 0.3rem 0.3rem;
  background-repeat: no-repeat;
}

select::-ms-expand {
  display: none;
}

/* Même focus clavier sur WebKit/Blink/Gecko. */
:where(button, input, select, textarea, a):focus-visible {
  outline: 3px solid var(--platform-focus);
  outline-offset: 2px;
}

/* Évite le flash bleu Android et le gris Safari sur les composants DS. */
:where(button, a, [role='button']) {
  -webkit-tap-highlight-color: transparent;
}

/* Les médias ne doivent jamais introduire un débordement propre au moteur. */
img,
svg,
video,
canvas {
  height: auto;
}

/* Scrollbar : même encombrement fonctionnel, sans imposer une fausse UI
   lorsque la plateforme utilise une scrollbar overlay. */
* {
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--color-text-light) 38%, transparent) transparent;
}

*::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}

*::-webkit-scrollbar-thumb {
  background: color-mix(in srgb, var(--color-text-light) 38%, transparent);
  border-radius: 999px;
}

*::-webkit-scrollbar-track {
  background: transparent;
}

@supports (padding: max(0px)) {
  .safe-area-inline {
    padding-left: max(var(--page-gutter, 1rem), env(safe-area-inset-left));
    padding-right: max(var(--page-gutter, 1rem), env(safe-area-inset-right));
  }
}
''')

styles_rel = 'frontend/src/styles.scss'
styles = read(styles_rel)
styles = replace_once(
    styles,
    "@use './native.scss' as *;\n",
    "@use './native.scss' as *;\n@use './platform-normalization.scss' as *;\n",
    styles_rel,
)
styles = replace_once(
    styles,
    "  --font: 'Poppins', system-ui, -apple-system, sans-serif;",
    "  --font: 'Poppins', Arial, sans-serif;\n  --font-family-base: var(--font);\n  --ui-tap-target: 44px;\n  --ui-control-radius: var(--radius);",
    styles_rel,
)
styles = replace_once(
    styles,
    "  --font: -apple-system, 'Segoe UI', system-ui, sans-serif;",
    "  --font: 'Poppins', Arial, sans-serif;",
    styles_rel,
)
write(styles_rel, styles)

# ---------------------------------------------------------------------------
# 2) Theme contract shared by school API/frontend
# ---------------------------------------------------------------------------
write('frontend/src/app/core/services/tenant-theme.service.ts', r'''import { Injectable } from '@angular/core';
import type { SchoolLoginBranding, SchoolThemeConfig } from './schools-api.service';

interface ResolvedTenantTheme extends SchoolThemeConfig {
  primary: string;
  primaryDark: string;
  primaryLight: string;
  secondary: string;
  accent: string;
  accentDark: string;
  accentLight: string;
  background: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  border: string;
  navBackground: string;
  navBackgroundStrong: string;
  navText: string;
  navActiveText: string;
  success: string;
  warning: string;
  danger: string;
}

const DEFAULT_THEME: ResolvedTenantTheme = {
  primary: '#16603f',
  primaryDark: '#0f4b33',
  primaryLight: '#e8f1eb',
  secondary: '#3b7b2c',
  accent: '#f68f22',
  accentDark: '#c16010',
  accentLight: '#fff2e2',
  background: '#f7f1e7',
  surface: '#ffffff',
  surfaceAlt: '#fbf5ec',
  text: '#1d2a20',
  textMuted: '#5d6a5f',
  border: '#d7c8b2',
  navBackground: '#173b2e',
  navBackgroundStrong: '#0f2b22',
  navText: '#f7f1e8',
  navActiveText: '#fff7ed',
  success: '#1f8b5f',
  warning: '#f2b93c',
  danger: '#d1302f',
};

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
  resolve(branding?: SchoolLoginBranding | null): ResolvedTenantTheme {
    const identity = [branding?.slug, branding?.nom].filter(Boolean).join(' ');
    const legacy = LEGACY_THEMES.find((entry) => entry.match.test(identity))?.theme ?? {};
    // API tenant configuration always wins over historical name-based fallbacks.
    return { ...DEFAULT_THEME, ...legacy, ...(branding?.theme ?? {}) };
  }

  cssVariables(branding?: SchoolLoginBranding | null): Record<string, string> {
    const t = this.resolve(branding);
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
''')

write('frontend/src/app/core/services/tenant-theme.service.spec.ts', r'''import { TestBed } from '@angular/core/testing';
import { TenantThemeService } from './tenant-theme.service';

describe('TenantThemeService', () => {
  let service: TenantThemeService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(TenantThemeService);
  });

  it('priorise le thème stocké sur le tenant', () => {
    const resolved = service.resolve({
      _id: 'tenant-a',
      slug: 'tenant-a',
      nom: 'Tenant A',
      ville: 'Abidjan',
      typeEtablissement: 'mixte',
      logoUrl: null,
      loginMarketingUrl: null,
      theme: { primary: '#123456', navBackground: '#112233' },
    });
    expect(resolved.primary).toBe('#123456');
    expect(resolved.navBackground).toBe('#112233');
  });

  it('conserve le fallback historique Ladonisô sans fuite vers une autre école', () => {
    const ladoniso = service.resolve({
      _id: 'a', slug: 'ladoniso', nom: 'LadoniSô', ville: 'Bamako',
      typeEtablissement: 'mixte', logoUrl: null, loginMarketingUrl: null,
    });
    const autre = service.resolve({
      _id: 'b', slug: 'ecole-b', nom: 'École B', ville: 'Abidjan',
      typeEtablissement: 'mixte', logoUrl: null, loginMarketingUrl: null,
    });
    expect(ladoniso.accent).toBe('#ffd600');
    expect(autre.accent).toBe('#f68f22');
  });

  it('produit uniquement des variables CSS du tenant courant', () => {
    const vars = service.cssVariables({
      _id: 'a', slug: 'a', nom: 'A', ville: 'Abidjan', typeEtablissement: 'mixte',
      logoUrl: null, loginMarketingUrl: null, theme: { primary: '#334455' },
    });
    expect(vars['--color-primary']).toBe('#334455');
    expect(vars['--brand-primary']).toBe('#334455');
  });
});
''')

# ---------------------------------------------------------------------------
# 3) Frontend API typing
# ---------------------------------------------------------------------------
api_rel = 'frontend/src/app/core/services/schools-api.service.ts'
api = read(api_rel)
anchor = "export type RegimeEtablissement = 'externat' | 'demi_pension' | 'internat' | 'mixte';\n"
theme_iface = r'''

export interface SchoolThemeConfig {
  primary?: string;
  primaryDark?: string;
  primaryLight?: string;
  secondary?: string;
  accent?: string;
  accentDark?: string;
  accentLight?: string;
  background?: string;
  surface?: string;
  surfaceAlt?: string;
  text?: string;
  textMuted?: string;
  border?: string;
  navBackground?: string;
  navBackgroundStrong?: string;
  navText?: string;
  navActiveText?: string;
  success?: string;
  warning?: string;
  danger?: string;
}
'''
api = replace_once(api, anchor, anchor + theme_iface, api_rel)
api = replace_once(api, "  loginMarketingUrl?: string | null;\n  adminCompteActif?: boolean;", "  loginMarketingUrl?: string | null;\n  theme?: SchoolThemeConfig | null;\n  adminCompteActif?: boolean;", api_rel)
api = replace_once(api, "  loginMarketingUrl: string | null;\n}\n\nexport interface SchoolLoginDirectoryItem", "  loginMarketingUrl: string | null;\n  theme?: SchoolThemeConfig | null;\n}\n\nexport interface SchoolLoginDirectoryItem", api_rel)
api = replace_once(api, "  loginMarketingMinioPath?: string;\n}\n\nexport interface SchoolProfileLeger", "  loginMarketingMinioPath?: string;\n  theme?: SchoolThemeConfig | null;\n}\n\nexport interface SchoolProfileLeger", api_rel)
api = replace_once(api, "  directeurNom: string | null;\n}\n\n@Injectable", "  directeurNom: string | null;\n  theme?: SchoolThemeConfig | null;\n}\n\n@Injectable", api_rel)
write(api_rel, api)

# ---------------------------------------------------------------------------
# 4) PWA branding consumes tenant theme color
# ---------------------------------------------------------------------------
pwa_rel = 'frontend/src/app/core/services/pwa-branding.service.ts'
pwa = read(pwa_rel)
pwa = replace_once(
    pwa,
    "  private themeColorFor(branding?: SchoolLoginBranding | null): string {\n    if (this.isLadonisoSchool(branding)) return '#111111';\n    if (this.isJinSchool(branding)) return '#1eaaf1';\n    if (this.isHillsViewSchool(branding)) return '#1f3a75';\n    return '#0f766e';\n  }",
    "  private themeColorFor(branding?: SchoolLoginBranding | null): string {\n    const configured = branding?.theme?.navBackground ?? branding?.theme?.primary;\n    if (configured) return configured;\n    if (this.isLadonisoSchool(branding)) return '#111111';\n    if (this.isJinSchool(branding)) return '#0b3f74';\n    if (this.isHillsViewSchool(branding)) return '#1f3a75';\n    return '#0f766e';\n  }",
    pwa_rel,
)
write(pwa_rel, pwa)

# ---------------------------------------------------------------------------
# 5) App shell: scope all theme variables to current tenant container
# ---------------------------------------------------------------------------
app_rel = 'frontend/src/app/app.ts'
app = read(app_rel)
app = replace_once(app, "import { NgClass } from '@angular/common';", "import { NgClass, NgStyle } from '@angular/common';", app_rel)
app = replace_once(app, "import { PreferencesService } from './core/services/preferences.service';", "import { PreferencesService } from './core/services/preferences.service';\nimport { TenantThemeService } from './core/services/tenant-theme.service';\nimport { NativeUiService } from './core/services/native-ui.service';", app_rel)
app = replace_once(app, "    NgClass,\n    RouterOutlet,", "    NgClass,\n    NgStyle,\n    RouterOutlet,", app_rel)
old_computeds = """  readonly schoolLogoBackground = this.pwaBranding.schoolLogoBackground;\n  readonly isLadonisoSchool = computed(() =>\n    this.pwaBranding.isLadonisoSchool(this.pwaBranding.currentBranding()),\n  );\n  readonly isJinSchool = computed(() =>\n    this.pwaBranding.isJinSchool(this.pwaBranding.currentBranding()),\n  );\n  readonly isHillsViewSchool = computed(() =>\n    this.pwaBranding.isHillsViewSchool(this.pwaBranding.currentBranding()),\n  );"""
new_computeds = """  readonly schoolLogoBackground = this.pwaBranding.schoolLogoBackground;\n  private tenantTheme = inject(TenantThemeService);\n  private nativeUi = inject(NativeUiService);\n  readonly tenantId = computed(
    () => this.auth.currentUser()?.ecoleId ?? this.pwaBranding.currentBranding()?._id ?? '',
  );\n  readonly tenantThemeStyles = computed(() =>\n    this.tenantTheme.cssVariables(this.pwaBranding.currentBranding()),\n  );"""
app = replace_once(app, old_computeds, new_computeds, app_rel)
constructor_anchor = """    effect(() => {\n      const schoolId = this.auth.currentUser()?.ecoleId ?? '';\n      queueMicrotask(() => this.appBadge.refresh(schoolId));\n    });"""
constructor_new = constructor_anchor + """\n\n    effect(() => {\n      const branding = this.pwaBranding.currentBranding();\n      const color = this.tenantTheme.chromeColor(branding);\n      const content = this.tenantTheme.statusBarContent(branding);\n      queueMicrotask(() => void this.nativeUi.setStatusBarColor(color, content));\n    });"""
app = replace_once(app, constructor_anchor, constructor_new, app_rel)
write(app_rel, app)

html_rel = 'frontend/src/app/app.html'
html = read(html_rel)
html = replace_once(
    html,
    "  [ngClass]=\"roleUi.profile().shellClass\"\n  [class.app-body--ladoniso-school]=\"isLadonisoSchool()\"\n  [class.app-body--jin-school]=\"isJinSchool()\"\n  [class.app-body--hills-view]=\"isHillsViewSchool()\"",
    "  [ngClass]=\"roleUi.profile().shellClass\"\n  [ngStyle]=\"tenantThemeStyles()\"\n  [attr.data-tenant-id]=\"tenantId() || null\"",
    html_rel,
)
write(html_rel, html)

# ---------------------------------------------------------------------------
# 6) Tenant-scoped preferences (migration-compatible)
# ---------------------------------------------------------------------------
pref_rel = 'frontend/src/app/core/services/preferences.service.ts'
pref = read(pref_rel)
pref = replace_once(pref, "import { computed, effect, Injectable, signal } from '@angular/core';", "import { computed, effect, inject, Injectable, signal } from '@angular/core';\nimport { PwaBrandingService } from './pwa-branding.service';", pref_rel)
pref = replace_once(pref, "const STORAGE_KEY = 'doniso.uiPreferences';", "const LEGACY_STORAGE_KEY = 'doniso.uiPreferences';\nconst STORAGE_PREFIX = 'doniso.uiPreferences';", pref_rel)
pref = replace_once(
    pref,
    "export class PreferencesService {\n  private readonly prefersDark = signal(this.readSystemDarkMode());\n\n  readonly panelOpen = signal(false);\n  readonly preferences = signal<UiPreferences>(this.loadPreferences());",
    "export class PreferencesService {\n  private readonly pwaBranding = inject(PwaBrandingService);\n  private readonly prefersDark = signal(this.readSystemDarkMode());\n  private activeStorageKey = this.storageKeyFor(this.currentTenantId());\n\n  readonly panelOpen = signal(false);\n  readonly preferences = signal<UiPreferences>(this.loadPreferences(this.activeStorageKey));",
    pref_rel,
)
old_constructor = """  constructor() {\n    this.watchSystemTheme();\n\n    effect(() => {\n      this.applyToDocument(this.preferences(), this.effectiveTheme());\n      this.savePreferences(this.preferences());\n    });\n  }"""
new_constructor = """  constructor() {\n    this.watchSystemTheme();\n\n    effect(() => {\n      const tenantId = this.pwaBranding.activeManifestSchoolId() ?? this.pwaBranding.preferredSchoolId();\n      const nextKey = this.storageKeyFor(tenantId);\n      if (nextKey !== this.activeStorageKey) {\n        this.activeStorageKey = nextKey;\n        this.preferences.set(this.loadPreferences(nextKey));\n      }\n    });\n\n    effect(() => {\n      this.applyToDocument(this.preferences(), this.effectiveTheme());\n      this.savePreferences(this.preferences(), this.activeStorageKey);\n    });\n  }"""
pref = replace_once(pref, old_constructor, new_constructor, pref_rel)
pref = replace_once(
    pref,
    "  private loadPreferences(): UiPreferences {\n    const stored = this.readStorage(STORAGE_KEY);\n    const legacyDarkMode = this.readStorage('darkMode') === '1';",
    "  private loadPreferences(storageKey: string): UiPreferences {\n    const stored = this.readStorage(storageKey) ?? this.readStorage(LEGACY_STORAGE_KEY);\n    const legacyDarkMode = this.readStorage('darkMode') === '1';",
    pref_rel,
)
pref = replace_once(
    pref,
    "  private savePreferences(preferences: UiPreferences): void {\n    try {\n      globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(preferences));",
    "  private savePreferences(preferences: UiPreferences, storageKey: string): void {\n    try {\n      globalThis.localStorage?.setItem(storageKey, JSON.stringify(preferences));",
    pref_rel,
)
insert_before = "  private readStorage(key: string): string | null {"
helpers = """  private currentTenantId(): string | null {\n    return this.pwaBranding.activeManifestSchoolId() ?? this.pwaBranding.preferredSchoolId();\n  }\n\n  private storageKeyFor(tenantId?: string | null): string {\n    const normalized = tenantId?.trim();\n    return `${STORAGE_PREFIX}.${normalized || 'global'}`;\n  }\n\n"""
pref = replace_once(pref, insert_before, helpers + insert_before, pref_rel)
write(pref_rel, pref)

# ---------------------------------------------------------------------------
# 7) Backend schema + DTO + public API
# ---------------------------------------------------------------------------
schema_rel = 'backend/src/schools/school.schema.ts'
schema = read(schema_rel)
schema_anchor = "export type StatutEcole = 'trial' | 'active' | 'suspended';\n"
schema_iface = r'''

export interface SchoolThemeConfig {
  primary?: string;
  primaryDark?: string;
  primaryLight?: string;
  secondary?: string;
  accent?: string;
  accentDark?: string;
  accentLight?: string;
  background?: string;
  surface?: string;
  surfaceAlt?: string;
  text?: string;
  textMuted?: string;
  border?: string;
  navBackground?: string;
  navBackgroundStrong?: string;
  navText?: string;
  navActiveText?: string;
  success?: string;
  warning?: string;
  danger?: string;
}
'''
schema = replace_once(schema, schema_anchor, schema_anchor + schema_iface, schema_rel)
schema_prop_anchor = """  @Prop({ type: String, default: null })\n  loginMarketingMinioPath: string | null;\n\n  @Prop({ type: String, default: null, index: true })\n  anneeScolaireActive: string | null;"""
schema_prop_new = """  @Prop({ type: String, default: null })\n  loginMarketingMinioPath: string | null;\n\n  /**\n   * Identité visuelle strictement rattachée au tenant. Le frontend l'applique\n   * uniquement sur le conteneur `.app-body[data-tenant-id]` : aucune variable\n   * de marque n'est écrite globalement sur `html`/`:root`.\n   */\n  @Prop({\n    type: {\n      primary: String, primaryDark: String, primaryLight: String,\n      secondary: String, accent: String, accentDark: String, accentLight: String,\n      background: String, surface: String, surfaceAlt: String,\n      text: String, textMuted: String, border: String,\n      navBackground: String, navBackgroundStrong: String,\n      navText: String, navActiveText: String,\n      success: String, warning: String, danger: String,\n    },\n    default: null,\n  })\n  theme: SchoolThemeConfig | null;\n\n  @Prop({ type: String, default: null, index: true })\n  anneeScolaireActive: string | null;"""
schema = replace_once(schema, schema_prop_anchor, schema_prop_new, schema_rel)
write(schema_rel, schema)

dto_rel = 'backend/src/schools/dto/update-mon-ecole.dto.ts'
dto = read(dto_rel)
dto = replace_once(dto, "  MaxLength,\n  Min,", "  MaxLength,\n  Matches,\n  Min,\n  ValidateNested,", dto_rel)
dto = replace_once(dto, "import { Type } from 'class-transformer';", "import { Type } from 'class-transformer';\n\nconst HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;\n\nexport class SchoolThemeDto {\n  @IsOptional() @Matches(HEX_COLOR_RE) primary?: string;\n  @IsOptional() @Matches(HEX_COLOR_RE) primaryDark?: string;\n  @IsOptional() @Matches(HEX_COLOR_RE) primaryLight?: string;\n  @IsOptional() @Matches(HEX_COLOR_RE) secondary?: string;\n  @IsOptional() @Matches(HEX_COLOR_RE) accent?: string;\n  @IsOptional() @Matches(HEX_COLOR_RE) accentDark?: string;\n  @IsOptional() @Matches(HEX_COLOR_RE) accentLight?: string;\n  @IsOptional() @Matches(HEX_COLOR_RE) background?: string;\n  @IsOptional() @Matches(HEX_COLOR_RE) surface?: string;\n  @IsOptional() @Matches(HEX_COLOR_RE) surfaceAlt?: string;\n  @IsOptional() @Matches(HEX_COLOR_RE) text?: string;\n  @IsOptional() @Matches(HEX_COLOR_RE) textMuted?: string;\n  @IsOptional() @Matches(HEX_COLOR_RE) border?: string;\n  @IsOptional() @Matches(HEX_COLOR_RE) navBackground?: string;\n  @IsOptional() @Matches(HEX_COLOR_RE) navBackgroundStrong?: string;\n  @IsOptional() @Matches(HEX_COLOR_RE) navText?: string;\n  @IsOptional() @Matches(HEX_COLOR_RE) navActiveText?: string;\n  @IsOptional() @Matches(HEX_COLOR_RE) success?: string;\n  @IsOptional() @Matches(HEX_COLOR_RE) warning?: string;\n  @IsOptional() @Matches(HEX_COLOR_RE) danger?: string;\n}\n", dto_rel)
dto_tail = """  @IsOptional()\n  @IsString()\n  @MaxLength(500)\n  loginMarketingMinioPath?: string;\n}"""
dto_tail_new = """  @IsOptional()\n  @IsString()\n  @MaxLength(500)\n  loginMarketingMinioPath?: string;\n\n  @IsOptional()\n  @ValidateNested()\n  @Type(() => SchoolThemeDto)\n  theme?: SchoolThemeDto | null;\n}"""
dto = replace_once(dto, dto_tail, dto_tail_new, dto_rel)
write(dto_rel, dto)

service_rel = 'backend/src/schools/schools.service.ts'
service = read(service_rel)
service = replace_once(
    service,
    "'nom ville pays telephone adresse quartier commune logoMinioPath anneeScolaireActive anneesScolaires regionDrena numeroAgrement directeurNom',",
    "'nom ville pays telephone adresse quartier commune logoMinioPath theme anneeScolaireActive anneesScolaires regionDrena numeroAgrement directeurNom',",
    service_rel,
)
service = replace_once(
    service,
    "      directeurNom: enriched.directeurNom ?? null,\n    };",
    "      directeurNom: enriched.directeurNom ?? null,\n      theme: enriched.theme ?? null,\n    };",
    service_rel,
)
service = replace_once(
    service,
    "      loginMarketingUrl: enriched.loginMarketingUrl ?? null,\n    };",
    "      loginMarketingUrl: enriched.loginMarketingUrl ?? null,\n      theme: (school.theme as Record<string, string> | null) ?? null,\n    };",
    service_rel,
)
service = replace_once(
    service,
    "      background_color: '#f8fafc',\n      theme_color: '#0f766e',",
    "      background_color: (school.theme as Record<string, string> | null)?.['background'] ?? '#f8fafc',\n      theme_color:\n        (school.theme as Record<string, string> | null)?.['navBackground'] ??\n        (school.theme as Record<string, string> | null)?.['primary'] ??\n        '#0f766e',",
    service_rel,
)
write(service_rel, service)

# ---------------------------------------------------------------------------
# 8) Documentation decision
# ---------------------------------------------------------------------------
write('docs/product/06-conception/adr/ADR-020-cross-platform-tenant-theme.md', r'''---
id: ADR-020
titre: Rendu cross-platform et thème cloisonné par tenant
statut: Accepted
---

# ADR-020 — Rendu cross-platform et thème cloisonné par tenant

## Décision

DONISO possède un Design System unique pour navigateur web, PWA et conteneurs
Capacitor iOS/Android. Les différences de plateforme sont limitées aux safe
areas, au clavier, aux APIs natives et à la barre de statut. Les couleurs,
rayons, typographies, dimensions de contrôles et ombres sont des tokens DONISO.

Le thème d'un établissement est stocké dans `School.theme`, exposé avec le
branding public et appliqué uniquement sur `.app-body[data-tenant-id]`.
Aucune couleur de marque d'un établissement ne doit être écrite sur `html` ou
`:root`, ce qui empêche une fuite visuelle entre tenants dans une même session.

Les thèmes historiques Ladonisô, JIN-A et Hills View restent des fallbacks de
compatibilité dans `TenantThemeService`; toute valeur persistée dans
`School.theme` est prioritaire.

Les préférences utilisateur sont persistées sous
`doniso.uiPreferences.<ecoleId>`. La clé historique `doniso.uiPreferences` est
lue uniquement comme mécanisme de migration.

## Conséquences

- même rendu de base sur Safari/WebView iOS, Android WebView, Chrome et Firefox ;
- création d'une nouvelle école sans ajout d'une classe CSS dédiée ;
- PWA `theme-color` et barre de statut native synchronisées avec le tenant ;
- isolation du branding et des préférences par `ecoleId` ;
- les composants existants utilisant encore `--ios-*` restent compatibles via
  les alias sémantiques alimentés par le thème du tenant.
''')

adr_index_rel = 'docs/product/06-conception/adr/INDEX.md'
adr_index = read(adr_index_rel)
adr_index = replace_once(
    adr_index,
    "| [ADR-019](ADR-019-acces-famille-suivi-dossier.md) | Accès de la famille au suivi — pas de compte au dépôt, compte à l'admission | 2026-08-17 | ✅ Accepted |",
    "| [ADR-019](ADR-019-acces-famille-suivi-dossier.md) | Accès de la famille au suivi — pas de compte au dépôt, compte à l'admission | 2026-08-17 | ✅ Accepted |\n| [ADR-020](ADR-020-cross-platform-tenant-theme.md) | Rendu cross-platform et thème cloisonné par tenant | 2026-08-21 | ✅ Accepted |",
    adr_index_rel,
)
write(adr_index_rel, adr_index)

print('\nPatch applied. Recommended verification:')
print('  cd frontend && npm test -- --runInBand && npm run build:pwa')
print('  cd ../backend && npm test -- --runInBand && npm run build')
print('  cd .. && node --experimental-strip-types scripts/docs/openapi-to-md.ts')
print('  node --experimental-strip-types scripts/docs/check-docs-coherence.ts')
