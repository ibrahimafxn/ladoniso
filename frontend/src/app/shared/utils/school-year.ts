/** Returns the current school year as "YYYY-YYYY+1". Year starts in September. */
export function currentSchoolYear(): string {
  const now = new Date();
  const year = now.getFullYear();
  return now.getMonth() >= 8 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

export const LADONISO_RENTREE_SCHOOL_YEAR = '2026-2027';

export interface SchoolYearContext {
  ecoleSlug?: string | null;
  email?: string | null;
  nom?: string | null;
}

export function isLadonisoContext(context?: SchoolYearContext | null): boolean {
  const identity = [context?.ecoleSlug, context?.email, context?.nom]
    .filter(Boolean)
    .join(' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const compactIdentity = identity.replace(/[^a-z0-9]/g, '');

  return compactIdentity.includes('ladoniso');
}

export function currentSchoolYearForContext(context?: SchoolYearContext | null): string {
  return isLadonisoContext(context) ? LADONISO_RENTREE_SCHOOL_YEAR : currentSchoolYear();
}

/** Returns [prev, current, next] school years for selector dropdowns. */
export function schoolYearOptions(): string[] {
  const [start] = currentSchoolYear().split('-').map(Number);
  return [`${start - 1}-${start}`, `${start}-${start + 1}`, `${start + 1}-${start + 2}`];
}

export function schoolYearOptionsForContext(context?: SchoolYearContext | null): string[] {
  const [start] = currentSchoolYearForContext(context).split('-').map(Number);
  return [`${start - 1}-${start}`, `${start}-${start + 1}`, `${start + 1}-${start + 2}`];
}

/** Returns current week Monday→Sunday dates in ISO format. */
export function currentWeekDates(): { dateDebut: string; dateFin: string } {
  const now = new Date();
  const day = now.getDay(); // 0=Sun
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(now);
  monday.setDate(now.getDate() + diffToMonday);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  return { dateDebut: fmt(monday), dateFin: fmt(sunday) };
}

/** Returns the ISO start (Sept 1) and end (July 1) dates of a school year string. */
export function schoolYearBounds(periode: string): { dateDebut: string; dateFin: string } {
  const [startYear, endYear] = periode.split('-');
  return {
    dateDebut: `${startYear}-09-01`,
    dateFin: `${endYear ?? String(+startYear + 1)}-07-01`,
  };
}

/** Returns all months of a school year up to today (for stats/charts). */
export function schoolYearMonths(periode: string): { year: number; month: number }[] {
  const [startYear, endYear] = periode.split('-').map(Number);
  const months: { year: number; month: number }[] = [];
  const cur = new Date(startYear, 8, 1); // September
  const limit = new Date(Math.min(Date.now(), new Date(endYear, 5, 30).getTime()));
  while (cur <= limit) {
    months.push({ year: cur.getFullYear(), month: cur.getMonth() + 1 });
    cur.setMonth(cur.getMonth() + 1);
  }
  return months;
}
