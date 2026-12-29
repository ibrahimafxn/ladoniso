import type { SchoolThemeConfig, SchoolThemePreset } from './schools-api.service';

export interface ResolvedTenantTheme extends SchoolThemeConfig {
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

export const DEFAULT_THEME: ResolvedTenantTheme = {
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

const PREMIUM_NOIR_OR_THEME: ResolvedTenantTheme = {
  preset: 'premium-noir-or',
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
};

export const THEME_PRESETS: Record<SchoolThemePreset, ResolvedTenantTheme> = {
  'standard-doniso': { ...DEFAULT_THEME, preset: 'standard-doniso' },
  'premium-noir-or': PREMIUM_NOIR_OR_THEME,
  'clair-de-lune': {
    preset: 'clair-de-lune',
    primary: '#075f89',
    primaryDark: '#073f5c',
    primaryLight: '#e7f3f8',
    secondary: '#527b18',
    accent: '#c20d7c',
    accentDark: '#990a61',
    accentLight: '#fce8f4',
    background: '#fbfcfa',
    surface: '#ffffff',
    surfaceAlt: '#fff4de',
    text: '#16252c',
    textMuted: '#43545c',
    border: '#d9e2e3',
    navBackground: '#073f5c',
    navBackgroundStrong: '#042c42',
    navText: '#f7fbfc',
    navActiveText: '#ffd07a',
    success: '#34734d',
    warning: '#9a6509',
    danger: '#b63435',
  },
  cossef: {
    preset: 'cossef',
    primary: '#0d47a1',
    primaryDark: '#092f70',
    primaryLight: '#e6f0ff',
    secondary: '#102955',
    accent: '#ffd700',
    accentDark: '#805600',
    accentLight: '#fff8cf',
    background: '#f3f7fd',
    surface: '#ffffff',
    surfaceAlt: '#edf4ff',
    text: '#10264a',
    textMuted: '#465e80',
    border: '#c9d8ed',
    navBackground: '#0d47a1',
    navBackgroundStrong: '#093576',
    navText: '#ffffff',
    navActiveText: '#ffd700',
    success: '#166449',
    warning: '#87450e',
    danger: '#a12554',
  },
  'ds-dabo': {
    preset: 'ds-dabo',
    primary: '#e6381c',
    primaryDark: '#c92d16',
    primaryLight: '#ffebe6',
    secondary: '#1d3558',
    accent: '#e7a523',
    accentDark: '#b87c10',
    accentLight: '#fff4d9',
    background: '#f3f5f9',
    surface: '#ffffff',
    surfaceAlt: '#eaf0f8',
    text: '#101b30',
    textMuted: '#53637c',
    border: '#d2dbea',
    navBackground: '#07142d',
    navBackgroundStrong: '#030a1a',
    navText: '#edf3fb',
    navActiveText: '#ff5134',
    success: '#1d3558',
    warning: '#c18412',
    danger: '#d63124',
  },
};

export const SCHOOL_THEME_CATALOG = [
  {
    id: 'standard-doniso',
    label: 'DONISO Standard',
    detail: 'Vert institutionnel, ivoire et orange.',
  },
  {
    id: 'premium-noir-or',
    label: 'Premium Noir & Or',
    detail: 'Noir profond, jaune or et rouge d’accent.',
  },
  {
    id: 'clair-de-lune',
    label: 'Clair de lune',
    detail: 'Bleu profond, crème et accents du logo. Une identité lumineuse et accueillante.',
  },
  {
    id: 'cossef',
    label: 'COSSEF · Sékou Fofana',
    detail: 'Bleu institutionnel, blanc et jaune du site COSSEF.',
  },
  {
    id: 'ds-dabo',
    label: 'DS Dabo',
    detail: 'Bleu nuit, rouge signature et touches dorées inspirés de l’identité de l’école.',
  },
] as const;
