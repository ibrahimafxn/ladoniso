/** Codes des dossiers et des grilles. Les sections stockent NIDO_PLUS sous la forme NIDO+. */
export const CATEGORIES_SCOLARITE = ['CRECHE', 'MATERNELLE', 'ELEMENTAIRE', 'COLLEGE', 'LYCEE'] as const;
export type CategorieScolarite = (typeof CATEGORIES_SCOLARITE)[number];

export const NIVEAUX_CRECHE = ['NIDO', 'NIDO_PLUS', 'TPS'] as const;
export const NIVEAUX_MATERNELLE = ['PS', 'MS', 'GS'] as const;
const FIN_PRIMAIRE = ['CE1', 'CE2', 'CM1', 'CM2'] as const;

export const COLLEGE = ['6e', '5e', '4e', '3e'] as const;
export const LYCEE = ['2nde', '1ere', 'Tle'] as const;
export const SECONDAIRE = [...COLLEGE, ...LYCEE] as const;
export const NIVEAUX_INSCRIPTION = [
  ...NIVEAUX_CRECHE, ...NIVEAUX_MATERNELLE, 'CP', 'CP1', 'CP2', ...FIN_PRIMAIRE,
  ...SECONDAIRE,
] as const;
export type NiveauInscription = (typeof NIVEAUX_INSCRIPTION)[number];
export const NIVEAUX_TARIFAIRES = NIVEAUX_INSCRIPTION;

export function cursusCP(selection: readonly string[], defaut = false): boolean {
  if (selection.includes('CP')) return false;
  return selection.includes('CP1') || selection.includes('CP2') || defaut;
}

// Une campagne historique sans sélection utilise le cursus à CP unique.
export function niveauOuvertParCampagne(niveau: string, selection?: readonly string[], cpEnDeuxAns = false) {
  if (selection?.length) return selection.includes(niveau);
  // Une campagne existante sans sélection ne doit pas ouvrir de nouveaux niveaux.
  if (SECONDAIRE.some(code => code === niveau)) return false;
  return niveauCompatibleCP(niveau, cpEnDeuxAns);
}

export function niveauCompatibleCP(niveau: string, cpEnDeuxAns: boolean) {
  return cpEnDeuxAns ? niveau !== 'CP' : niveau !== 'CP1' && niveau !== 'CP2';
}

export type NiveauTarifaire = (typeof NIVEAUX_TARIFAIRES)[number];

export function categorieNiveau(niveau: NiveauTarifaire) {
  if (NIVEAUX_CRECHE.some((code) => code === niveau)) return 'CRECHE';
  if (NIVEAUX_MATERNELLE.some((code) => code === niveau)) return 'MATERNELLE';
  if (COLLEGE.some(code => code === niveau)) return 'COLLEGE';
  if (LYCEE.some(code => code === niveau)) return 'LYCEE';
  return 'ELEMENTAIRE';
}
