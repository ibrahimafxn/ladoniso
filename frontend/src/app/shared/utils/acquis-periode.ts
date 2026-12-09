/** Stable across calendar boundaries and school-year changes. */
export function acquisPeriodesAnnee(annee: string): string[] {
  return ['T1', 'T2', 'T3'].map((trimestre) => `${annee}-${trimestre}`);
}
