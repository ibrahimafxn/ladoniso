export const DATE_NUMERIQUE_FORMAT = 'dd-MM-yyyy';
export const DATE_HEURE_NUMERIQUE_FORMAT = 'dd-MM-yyyy HH:mm';

function dateDepuisValeur(value: string | Date): Date {
  if (value instanceof Date) return value;

  const dateSeule = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateSeule) {
    const [, annee, mois, jour] = dateSeule;
    return new Date(Number(annee), Number(mois) - 1, Number(jour));
  }

  return new Date(value);
}

function pad2(value: number): string {
  return value.toString().padStart(2, '0');
}

export function formatDateNumerique(
  value: string | Date | null | undefined,
  fallback = '—',
): string {
  if (!value) return fallback;
  const date = dateDepuisValeur(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return `${pad2(date.getDate())}-${pad2(date.getMonth() + 1)}-${date.getFullYear()}`;
}

/** Jour civil du poste, commun à la cantine et au suivi journalier. */
export function localDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  return `${year}-${month}-${day}`;
}
