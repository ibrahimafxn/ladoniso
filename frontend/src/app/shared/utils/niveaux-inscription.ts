/** Catalogue commun au dépôt, à la configuration et à l’affectation des dossiers. */
export const COLLEGE = ['6e', '5e', '4e', '3e'] as const;
export const LYCEE = ['2nde', '1ere', 'Tle'] as const;
export const SECONDAIRE = [...COLLEGE, ...LYCEE] as const;
export const NIVEAUX_INSCRIPTION = [
  'NIDO', 'NIDO_PLUS', 'TPS', 'PS', 'MS', 'GS', 'CP', 'CP1', 'CP2', 'CE1', 'CE2', 'CM1', 'CM2',
  ...SECONDAIRE,
] as const;
export type InscriptionNiveau = (typeof NIVEAUX_INSCRIPTION)[number];

const libelles: Partial<Record<InscriptionNiveau, string>> = {
  '6e': 'Sixième', '5e': 'Cinquième', '4e': 'Quatrième', '3e': 'Troisième',
  '2nde': 'Seconde', '1ere': 'Première', Tle: 'Terminale',
  NIDO_PLUS: 'NIDO+', TPS: 'Très Petite Section', PS: 'Petite Section',
  MS: 'Moyenne Section', GS: 'Grande Section',
};
export const NIVEAUX = NIVEAUX_INSCRIPTION.map(code => ({code, libelle: libelles[code] ?? code}));
export function niveauxCampagne(selection: readonly string[], deuxAns = false, nouvelleCampagne = false) {
  return NIVEAUX_INSCRIPTION.filter(code => selection.length
    ? selection.includes(code)
    : (nouvelleCampagne || !SECONDAIRE.some(n => n === code)) &&
      (deuxAns ? code !== 'CP' : code !== 'CP1' && code !== 'CP2'));
}
export function cpEnDeuxAns(selection: readonly string[]) {
  return !selection.includes('CP') && (selection.includes('CP1') || selection.includes('CP2'));
}
