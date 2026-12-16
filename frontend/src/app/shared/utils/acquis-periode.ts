import type { Acquis } from '../../core/services/acquis-api.service';

/** Stable across calendar boundaries and school-year changes. */
export function acquisPeriodesAnnee(annee: string): string[] {
  return ['T1', 'T2', 'T3'].map((trimestre) => `${annee}-${trimestre}`);
}

export function acquisAnnee(all: Acquis[], annee: string): Acquis[] {
  const trimestres = acquisPeriodesAnnee(annee);
  const rang = new Map<string, number>([[annee, 99], ...trimestres.map((p, i) => [p, i] as const)]);
  const parCompetence = new Map<string, Acquis>();

  for (const acquis of all) {
    if (!rang.has(acquis.periode)) continue;
    const precedent = parCompetence.get(acquis.competence);
    if (!precedent || (rang.get(acquis.periode) ?? -1) >= (rang.get(precedent.periode) ?? -1)) {
      parCompetence.set(acquis.competence, acquis);
    }
  }

  return [...parCompetence.values()];
}
