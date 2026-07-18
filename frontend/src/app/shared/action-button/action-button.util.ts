export type ButtonAction =
  | 'new'
  | 'import'
  | 'export'
  | 'save'
  | 'edit'
  | 'delete'
  | 'validate'
  | 'cancel'
  | 'filter'
  | 'load';

export const ACTION_CLASSES = [
  'btn-action--new',
  'btn-action--import',
  'btn-action--export',
  'btn-action--save',
  'btn-action--edit',
  'btn-action--delete',
  'btn-action--validate',
  'btn-action--cancel',
  'btn-action--filter',
  'btn-action--load',
];

export const ACTION_CLASS_BY_TYPE: Record<ButtonAction, string> = {
  new: 'btn-action--new',
  import: 'btn-action--import',
  export: 'btn-action--export',
  save: 'btn-action--save',
  edit: 'btn-action--edit',
  delete: 'btn-action--delete',
  validate: 'btn-action--validate',
  cancel: 'btn-action--cancel',
  filter: 'btn-action--filter',
  load: 'btn-action--load',
};

export function normalizeActionText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function resolveButtonAction(label: string): ButtonAction | null {
  const text = normalizeActionText(label);
  if (!text) return null;

  if (/^(?:[+＋]\s*)?(?:nouveau|nouvelle|nouvel|creer|ajouter)\b/.test(text)) return 'new';
  if (/\b(?:import|importer|importation)\b/.test(text)) return 'import';
  if (/\b(?:export|exporter|csv|excel|pdf)\b/.test(text)) return 'export';
  if (/\b(?:enregistrer|sauvegarder|publier)\b/.test(text)) return 'save';
  if (/\b(?:modifier|editer)\b/.test(text)) return 'edit';
  if (/\b(?:supprimer|reinitialiser)\b/.test(text)) return 'delete';
  if (/\b(?:valider|confirmer|accepter|affecter)\b/.test(text)) return 'validate';
  if (/\b(?:annuler|fermer)\b/.test(text)) return 'cancel';
  if (/\b(?:filtrer|filtre|filtres)\b/.test(text)) return 'filter';
  if (/\b(?:charger|actualiser|recharger|analyser|verifier)\b/.test(text)) return 'load';

  return null;
}
