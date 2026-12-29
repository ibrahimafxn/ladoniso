import { SchoolThemePreset } from './school.schema';

/** Attribution privée par identifiant permanent, jamais par nom ou slug modifiable. */
export const PRIVATE_SCHOOL_THEMES: Partial<
  Record<SchoolThemePreset, readonly string[]>
> = {
  'clair-de-lune': ['6b19e6a83e4bb8ed148fda2f'],
  'ds-dabo': ['6b2e29bbfafeb67cf96d876b'],
};

export function privateThemesForSchool(schoolId?: string): SchoolThemePreset[] {
  return (
    Object.entries(PRIVATE_SCHOOL_THEMES) as [
      SchoolThemePreset,
      readonly string[],
    ][]
  )
    .filter(([, owners]) => !!schoolId && owners.includes(schoolId))
    .map(([preset]) => preset);
}
