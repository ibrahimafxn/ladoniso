import {
  groupesNiveaux,
  type CycleScolaire,
  type NiveauSection,
} from '../../core/services/sections-api.service';

export interface NiveauCurriculumMali {
  code: string;
  name: string;
}

const NIVEAUX_MALI_PAR_ANNEE = new Map(
  Array.from({ length: 12 }, (_, index) => {
    const annee = index + 1;
    const libelle = annee === 1 ? '1re année' : `${annee}e année`;
    const code =
      annee <= 6
        ? `ML_FOND1_${annee}A`
        : annee <= 9
          ? `ML_FOND2_${annee}A`
          : `ML_LYCEE_${annee}`;
    return [libelle, code];
  }),
);

export function niveauSectionCanonique(
  niveau: NiveauSection,
  niveauxMali?: readonly NiveauCurriculumMali[],
): NiveauSection;
export function niveauSectionCanonique(
  niveau: string,
  niveauxMali?: readonly NiveauCurriculumMali[],
): string;
export function niveauSectionCanonique(
  niveau: string,
  niveauxMali: readonly NiveauCurriculumMali[] = [],
): string {
  return (
    niveauxMali.find((item) => item.code === niveau || item.name === niveau)?.code ??
    NIVEAUX_MALI_PAR_ANNEE.get(niveau) ??
    niveau
  );
}

export function estNiveauMali(
  niveau: string,
  niveauxMali: readonly NiveauCurriculumMali[] = [],
): boolean {
  return (
    niveau.startsWith('ML_') ||
    NIVEAUX_MALI_PAR_ANNEE.has(niveau) ||
    niveauxMali.some((item) => item.name === niveau)
  );
}

export function niveauxVisiblesSections(
  niveaux: readonly string[],
  cycles: readonly CycleScolaire[],
  cursusMalien: boolean,
  niveauxMali: readonly NiveauCurriculumMali[] = [],
): Set<string> {
  const niveauxCanonique = new Set(
    niveaux.map((niveau) => niveauSectionCanonique(niveau, niveauxMali)),
  );

  if (cursusMalien) {
    return new Set(
      [...niveauxCanonique].filter((niveau) => estNiveauMali(niveau, niveauxMali)),
    );
  }

  const niveauxIvoiriens = [...niveauxCanonique].filter(
    (niveau) => !estNiveauMali(niveau, niveauxMali),
  );
  return new Set(
    groupesNiveaux(cycles, (niveau) => niveauxIvoiriens.includes(niveau)).flatMap(
      (groupe) => groupe.niveaux,
    ),
  );
}

export function filtrerSectionsVisibles<T extends { niveau: string }>(
  sections: readonly T[],
  cycles: readonly CycleScolaire[],
  cursusMalien: boolean,
  niveauxMali: readonly NiveauCurriculumMali[] = [],
): T[] {
  const visibles = niveauxVisiblesSections(
    sections.map((section) => section.niveau),
    cycles,
    cursusMalien,
    niveauxMali,
  );
  return sections.filter((section) =>
    visibles.has(niveauSectionCanonique(section.niveau, niveauxMali)),
  );
}

export function filtrerSectionsNiveauxProposes<T extends { niveau: string }>(
  sections: readonly T[],
  niveauxProposes?: readonly string[],
  niveauxMali: readonly NiveauCurriculumMali[] = [],
): T[] {
  if (niveauxProposes === undefined) return [...sections];

  const niveauxAutorises = new Set(
    niveauxProposes.map((niveau) => niveauSectionCanonique(niveau, niveauxMali)),
  );
  return sections.filter((section) => {
    const niveau = niveauSectionCanonique(section.niveau, niveauxMali);
    return niveauxAutorises.has(niveau) ||
      niveauxAutorises.has(niveau === 'NIDO+' ? 'NIDO_PLUS' : niveau);
  });
}
