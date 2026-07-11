/**
 * Catalogue générique des niveaux scolaires ivoiriens, par cycle et par
 * type d'établissement (`School.typeEtablissement`). Partagé par les
 * scripts de seed pour générer une structure (sections, matières, âges)
 * adaptée à N'IMPORTE QUEL type d'école — préscolaire, primaire, collège,
 * lycée ou établissement multi-cycles — plutôt qu'une structure figée sur
 * un seul cycle (cf. historique : seed-school-demo.ts ne générait que des
 * sections 2nde/1ère/Tle, quel que soit le type réel de l'école ciblée).
 */

export type Cycle = 'maternelle' | 'primaire' | 'college' | 'lycee';

export interface Matiere {
  code: string;
  libelle: string;
  coefficient: number;
  horaireHebdo: number;
}

export interface NiveauDef {
  code: string;
  cycle: Cycle;
  /** Âge théorique en début d'année scolaire. */
  age: number;
  /** Séries disponibles à ce niveau (uniquement 1ère/Tle) — sinon `[null]`. */
  series: (string | null)[];
}

export interface SectionDef {
  niveau: string;
  serie: string | null;
  cycle: Cycle;
  /** Nombre de sections parallèles à créer pour ce (niveau, série). */
  count: number;
}

// ── Niveaux par cycle ───────────────────────────────────────────────────────

export const NIVEAUX_MATERNELLE: NiveauDef[] = [
  { code: 'TPS', cycle: 'maternelle', age: 3, series: [null] },
  { code: 'PS', cycle: 'maternelle', age: 4, series: [null] },
  { code: 'MS', cycle: 'maternelle', age: 5, series: [null] },
  { code: 'GS', cycle: 'maternelle', age: 6, series: [null] },
];

export const NIVEAUX_PRIMAIRE: NiveauDef[] = [
  { code: 'CP1', cycle: 'primaire', age: 6, series: [null] },
  { code: 'CP2', cycle: 'primaire', age: 7, series: [null] },
  { code: 'CE1', cycle: 'primaire', age: 8, series: [null] },
  { code: 'CE2', cycle: 'primaire', age: 9, series: [null] },
  { code: 'CM1', cycle: 'primaire', age: 10, series: [null] },
  { code: 'CM2', cycle: 'primaire', age: 11, series: [null] },
];

export const NIVEAUX_COLLEGE: NiveauDef[] = [
  { code: '6e', cycle: 'college', age: 12, series: [null] },
  { code: '5e', cycle: 'college', age: 13, series: [null] },
  { code: '4e', cycle: 'college', age: 14, series: [null] },
  { code: '3e', cycle: 'college', age: 15, series: [null] },
];

export const NIVEAUX_LYCEE: NiveauDef[] = [
  { code: '2nde', cycle: 'lycee', age: 16, series: [null] },
  { code: '1ere', cycle: 'lycee', age: 17, series: ['A2', 'D'] },
  { code: 'Tle', cycle: 'lycee', age: 18, series: ['A2', 'D'] },
];

export const TOUS_NIVEAUX: NiveauDef[] = [
  ...NIVEAUX_MATERNELLE,
  ...NIVEAUX_PRIMAIRE,
  ...NIVEAUX_COLLEGE,
  ...NIVEAUX_LYCEE,
];

export const AGE_PAR_NIVEAU: Record<string, number> = Object.fromEntries(
  TOUS_NIVEAUX.map((n) => [n.code, n.age]),
);

export const CYCLE_PAR_NIVEAU: Record<string, Cycle> = Object.fromEntries(
  TOUS_NIVEAUX.map((n) => [n.code, n.cycle]),
);

// ── Matières par cycle (maternelle exclue : suivi par compétences/acquis) ──

export const MATIERES_PRIMAIRE: Matiere[] = [
  { code: 'FR', libelle: 'Français', coefficient: 4, horaireHebdo: 8 },
  { code: 'MATH', libelle: 'Mathématiques', coefficient: 4, horaireHebdo: 6 },
  { code: 'ECM', libelle: 'Éducation civique et morale', coefficient: 1, horaireHebdo: 1 },
  { code: 'SCI', libelle: 'Sciences et technologie', coefficient: 2, horaireHebdo: 2 },
  { code: 'HG', libelle: 'Histoire-Géographie', coefficient: 2, horaireHebdo: 2 },
  { code: 'EPS', libelle: 'Éducation physique et sportive', coefficient: 1, horaireHebdo: 2 },
];

export const MATIERES_COLLEGE: Matiere[] = [
  { code: 'FR', libelle: 'Français', coefficient: 3, horaireHebdo: 5 },
  { code: 'MATH', libelle: 'Mathématiques', coefficient: 4, horaireHebdo: 5 },
  { code: 'PC', libelle: 'Physique-Chimie', coefficient: 2, horaireHebdo: 2 },
  { code: 'SVT', libelle: 'SVT', coefficient: 2, horaireHebdo: 2 },
  { code: 'ANG', libelle: 'Anglais', coefficient: 2, horaireHebdo: 3 },
  { code: 'HG', libelle: 'Histoire-Géographie', coefficient: 2, horaireHebdo: 3 },
  { code: 'EPS', libelle: 'Éducation physique et sportive', coefficient: 1, horaireHebdo: 2 },
];

export const MATIERES_LYCEE: Matiere[] = [
  { code: 'FR', libelle: 'Français', coefficient: 3, horaireHebdo: 5 },
  { code: 'MATH', libelle: 'Mathématiques', coefficient: 5, horaireHebdo: 6 },
  { code: 'PC', libelle: 'Physique-Chimie', coefficient: 4, horaireHebdo: 4 },
  { code: 'SVT', libelle: 'SVT', coefficient: 3, horaireHebdo: 3 },
  { code: 'ANG', libelle: 'Anglais', coefficient: 2, horaireHebdo: 3 },
  { code: 'HG', libelle: 'Histoire-Géographie', coefficient: 2, horaireHebdo: 3 },
  { code: 'PHILO', libelle: 'Philosophie', coefficient: 2, horaireHebdo: 2 },
];

export const MATIERES_LYCEE_A2: Matiere[] = [
  { code: 'FR', libelle: 'Français', coefficient: 4, horaireHebdo: 6 },
  { code: 'PHILO', libelle: 'Philosophie', coefficient: 4, horaireHebdo: 5 },
  { code: 'ANG', libelle: 'Anglais', coefficient: 4, horaireHebdo: 4 },
  { code: 'HG', libelle: 'Histoire-Géographie', coefficient: 3, horaireHebdo: 4 },
  { code: 'MATH', libelle: 'Mathématiques', coefficient: 2, horaireHebdo: 3 },
  { code: 'EPS', libelle: 'Éducation physique et sportive', coefficient: 1, horaireHebdo: 2 },
];

export const MATIERES_LYCEE_D: Matiere[] = [
  { code: 'MATH', libelle: 'Mathématiques', coefficient: 5, horaireHebdo: 6 },
  { code: 'PC', libelle: 'Physique-Chimie', coefficient: 5, horaireHebdo: 5 },
  { code: 'SVT', libelle: 'SVT', coefficient: 5, horaireHebdo: 5 },
  { code: 'FR', libelle: 'Français', coefficient: 3, horaireHebdo: 4 },
  { code: 'ANG', libelle: 'Anglais', coefficient: 2, horaireHebdo: 3 },
  { code: 'PHILO', libelle: 'Philosophie', coefficient: 2, horaireHebdo: 3 },
  { code: 'EPS', libelle: 'Éducation physique et sportive', coefficient: 1, horaireHebdo: 2 },
];

/** Matières pour une section donnée (niveau + série), selon son cycle. */
export function matieresForSection(niveau: string, serie: string | null): Matiere[] {
  const cycle = CYCLE_PAR_NIVEAU[niveau];
  if (cycle === 'lycee') {
    if (serie === 'A2') return MATIERES_LYCEE_A2;
    if (serie === 'D') return MATIERES_LYCEE_D;
    return MATIERES_LYCEE;
  }
  if (cycle === 'college') return MATIERES_COLLEGE;
  if (cycle === 'primaire') return MATIERES_PRIMAIRE;
  return []; // maternelle : suivi par compétences (Acquis), pas par notes
}

/**
 * Domaines de compétences maternelle (cf. référentiel — `seed-referentiel.ts`).
 * Utilisé pour bâtir un emploi du temps "activités" cohérent en préscolaire.
 */
export const DOMAINES_MATERNELLE = [
  'Langage',
  'Mathématiques',
  'Activités artistiques',
  'Éducation physique',
  'Découverte du monde',
  'Autonomie',
];

// ── Structure de sections par type d'établissement ─────────────────────────

/**
 * Détermine la liste des (niveau, série, nombre de sections parallèles) à
 * générer pour un `typeEtablissement` donné. `parNiveau` permet d'ajuster
 * le nombre de sections parallèles par niveau (defaut 1, comme pour un
 * établissement de taille modeste ; une grande école peut passer 2).
 */
export function sectionDefsForType(
  typeEtablissement: string,
  parNiveau = 1,
): SectionDef[] {
  const withCount = (niveaux: NiveauDef[]): SectionDef[] =>
    niveaux.flatMap((n) =>
      n.series.map((serie) => ({
        niveau: n.code,
        serie,
        cycle: n.cycle,
        count: parNiveau,
      })),
    );

  switch (typeEtablissement) {
    case 'prescolaire':
    case 'maternelle':
      return withCount(NIVEAUX_MATERNELLE);
    case 'primaire':
      return withCount(NIVEAUX_PRIMAIRE);
    case 'college':
      return withCount(NIVEAUX_COLLEGE);
    case 'lycee':
      return withCount(NIVEAUX_LYCEE);
    case 'maternelle_primaire':
      return withCount([...NIVEAUX_MATERNELLE, ...NIVEAUX_PRIMAIRE]);
    case 'mixte':
      // Établissement multi-cycles : une tranche représentative de chaque
      // cycle plutôt que la totalité (volume de démo raisonnable).
      return withCount([
        NIVEAUX_MATERNELLE[3], // GS
        NIVEAUX_PRIMAIRE[5], // CM2
        NIVEAUX_COLLEGE[0], // 6e
        NIVEAUX_COLLEGE[3], // 3e
        NIVEAUX_LYCEE[0], // 2nde
        NIVEAUX_LYCEE[2], // Tle (A2 + D)
      ]);
    default:
      // Type inconnu/non renseigné : on retombe sur un collège-lycée
      // générique plutôt que d'échouer.
      return withCount([...NIVEAUX_COLLEGE, ...NIVEAUX_LYCEE]);
  }
}
