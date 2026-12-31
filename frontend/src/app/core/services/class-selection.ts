import type { Section } from './sections-api.service';

/** La liste fournie est déjà bornée par le serveur. Jamais de repli sur une autre école. */
export function activeClasses(
  rows: readonly Section[],
  school: string,
  year?: string,
  teacher?: string,
): Section[] {
  return rows.filter((s) => s.active && !!school && s.ecoleId === school &&
    (year === undefined || s.anneeScol === year) &&
    (teacher === undefined || (!!teacher && s.enseignantId === teacher)));
}

export function chooseClass(
  rows: readonly Section[],
  previous?: string | null,
  preferred?: (section: Section) => boolean,
): Section | null {
  return rows.find((s) => s._id === previous) ??
    (preferred && rows.find(preferred)) ?? rows[0] ?? null;
}

export function isSchoolClass(section: Section): boolean {
  return section.sourceDemo == null && section.isSynthetic !== true;
}
