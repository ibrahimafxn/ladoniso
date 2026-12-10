import { SchoolThemeConfig, SchoolThemePreset } from '../../core/services/schools-api.service';

const COLOR_KEYS = [
  'primary',
  'primaryDark',
  'primaryLight',
  'secondary',
  'accent',
  'accentDark',
  'accentLight',
  'background',
  'surface',
  'surfaceAlt',
  'text',
  'textMuted',
  'border',
  'navBackground',
  'navBackgroundStrong',
  'navText',
  'navActiveText',
  'success',
  'warning',
  'danger',
] as const;

/** Le DTO n'accepte que le preset et les couleurs, jamais les métadonnées Mongo. */
export function themeForSave(
  theme: SchoolThemeConfig | null | undefined,
  preset: SchoolThemePreset,
): SchoolThemeConfig {
  const result: SchoolThemeConfig = { preset };
  // Un changement de style reprend sa palette ; une simple édition conserve les personnalisations.
  if (theme?.preset === preset) {
    for (const key of COLOR_KEYS) {
      const color = theme[key];
      if (typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)) result[key] = color;
    }
  }
  return result;
}
