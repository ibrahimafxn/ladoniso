import type { ReinscriptionNiveau } from '../../core/services/reinscriptions-api.service';

export const LADONISO_REINSCRIPTION_REF_DATE = new Date('2026-09-01T00:00:00.000Z');
export const REDOUBLEMENT_MARGE_MOIS = 12;
export const MATERNELLE_ELEMENTAIRE_ANNEES_NAISSANCE: Partial<Record<ReinscriptionNiveau, number>> =
  {
    PS: 2023,
    MS: 2022,
    GS: 2021,
    CP: 2020,
    CE1: 2019,
    CE2: 2018,
    CM1: 2017,
    CM2: 2016,
  };

export function parseDate(dateValue: string): Date | null {
  if (!dateValue) return null;
  const parsed = new Date(`${dateValue}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function ageMonthsFromDate(
  dateValue: string,
  referenceDate = LADONISO_REINSCRIPTION_REF_DATE,
): number | null {
  const parsed = parseDate(dateValue);
  if (!parsed) return null;
  let months =
    (referenceDate.getUTCFullYear() - parsed.getUTCFullYear()) * 12 +
    (referenceDate.getUTCMonth() - parsed.getUTCMonth());
  if (referenceDate.getUTCDate() < parsed.getUTCDate()) months -= 1;
  return months;
}

export function birthYear(dateValue: string): number | null {
  return parseDate(dateValue)?.getUTCFullYear() ?? null;
}

export function crecheNiveauxAutorises(
  dateValue: string,
  redoublant = false,
): ReinscriptionNiveau[] {
  const ageMonths = ageMonthsFromDate(dateValue);
  if (ageMonths === null) return [];

  const marge = redoublant ? REDOUBLEMENT_MARGE_MOIS : 0;
  if (ageMonths >= 2 && ageMonths < 18 + marge) return ['NIDO'];
  if (ageMonths >= 18 && ageMonths < 24 + marge) return ['NIDO_PLUS'];

  const year = birthYear(dateValue);
  if (year === 2024) return ['TPS'];
  if (redoublant && year === 2023) return ['TPS'];
  return [];
}

export function niveauMaternelleElementaireValide(
  dateValue: string,
  niveau: ReinscriptionNiveau,
): boolean {
  const expectedYear = MATERNELLE_ELEMENTAIRE_ANNEES_NAISSANCE[niveau];
  if (!expectedYear) return false;
  return birthYear(dateValue) === expectedYear;
}
