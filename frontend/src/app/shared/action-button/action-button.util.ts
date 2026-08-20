export type ButtonAction =
  | 'new'
  | 'import'
  | 'export'
  | 'save'
  | 'edit'
  | 'delete'
  | 'validate'
  | 'reject'
  | 'cancel'
  | 'back'
  | 'view'
  | 'open'
  | 'send'
  | 'pay'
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
  'btn-action--reject',
  'btn-action--cancel',
  'btn-action--back',
  'btn-action--view',
  'btn-action--open',
  'btn-action--send',
  'btn-action--pay',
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
  reject: 'btn-action--reject',
  cancel: 'btn-action--cancel',
  back: 'btn-action--back',
  view: 'btn-action--view',
  open: 'btn-action--open',
  send: 'btn-action--send',
  pay: 'btn-action--pay',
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
  if (/\b(?:refuser|rejeter|decliner)\b/.test(text)) return 'reject';
  if (/\b(?:annuler|fermer)\b/.test(text)) return 'cancel';
  if (/\b(?:retour|revenir)\b/.test(text)) return 'back';
  if (/\b(?:voir|details|consulter)\b/.test(text)) return 'view';
  if (/\b(?:ouvrir|acceder)\b/.test(text)) return 'open';
  if (/\b(?:envoyer|transmettre|notifier)\b/.test(text)) return 'send';
  if (/\b(?:payer|paiement|encaisser|versement)\b/.test(text)) return 'pay';
  if (/\b(?:filtrer|filtre|filtres)\b/.test(text)) return 'filter';
  if (/\b(?:charger|actualiser|recharger|analyser|verifier)\b/.test(text)) return 'load';

  return null;
}
