import { StatutDossier } from '../services/dossiers-api.service';

/**
 * Libellés, tons et transitions des dossiers de scolarité.
 *
 * Partagé par la liste et par la page d'instruction. Dupliquer ces tables
 * ferait diverger deux écrans qui décrivent le MÊME dossier : la liste
 * proposerait une décision que la page refuse, ou l'inverse.
 *
 * `TRANSITIONS` est le miroir de la table serveur — elle n'autorise rien, elle
 * évite seulement de proposer un geste voué à l'échec.
 */
export const STATUTS: Array<{
  code: StatutDossier;
  libelle: string;
  ton: 'attente' | 'action' | 'succes' | 'refus';
}> = [
  { code: 'SOUMIS', libelle: 'Reçu', ton: 'attente' },
  { code: 'EN_INSTRUCTION', libelle: 'En instruction', ton: 'action' },
  { code: 'PIECES_MANQUANTES', libelle: 'Pièces manquantes', ton: 'action' },
  { code: 'LISTE_ATTENTE', libelle: "Liste d'attente", ton: 'attente' },
  {
    code: 'ACCEPTE_SOUS_RESERVE_PAIEMENT',
    libelle: 'Accepté, en attente de paiement',
    ton: 'action',
  },
  { code: 'INSCRIT', libelle: 'Inscrit', ton: 'succes' },
  { code: 'REFUSE', libelle: 'Refusé', ton: 'refus' },
  { code: 'ANNULE', libelle: 'Annulé', ton: 'refus' },
];

/**
 * `INSCRIT` en est volontairement absent : ce passage a des effets de bord
 * (fiche élève, affectation) et se fait par le bouton dédié.
 */
export const TRANSITIONS: Partial<Record<StatutDossier, StatutDossier[]>> = {
  SOUMIS: ['EN_INSTRUCTION', 'PIECES_MANQUANTES', 'ANNULE'],
  EN_INSTRUCTION: [
    'PIECES_MANQUANTES',
    'ACCEPTE_SOUS_RESERVE_PAIEMENT',
    'LISTE_ATTENTE',
    'REFUSE',
    'ANNULE',
  ],
  PIECES_MANQUANTES: ['EN_INSTRUCTION', 'REFUSE', 'ANNULE'],
  ACCEPTE_SOUS_RESERVE_PAIEMENT: ['LISTE_ATTENTE', 'ANNULE'],
  LISTE_ATTENTE: ['ACCEPTE_SOUS_RESERVE_PAIEMENT', 'REFUSE', 'ANNULE'],
  INSCRIT: ['ANNULE'],
};

export function libelleStatut(code: StatutDossier, paiementRecu?: boolean): string {
  if (code === 'ACCEPTE_SOUS_RESERVE_PAIEMENT' && paiementRecu) return 'Accepté';
  return STATUTS.find((s) => s.code === code)?.libelle ?? code;
}

export function tonStatut(code: StatutDossier): string {
  return STATUTS.find((s) => s.code === code)?.ton ?? 'attente';
}

export function transitionsPossibles(statut: StatutDossier): StatutDossier[] {
  return TRANSITIONS[statut] ?? [];
}

/** L'inscription effective n'est offerte qu'aux dossiers acceptés. */
export function peutInscrire(dossier: { statut: StatutDossier }): boolean {
  return dossier.statut === 'ACCEPTE_SOUS_RESERVE_PAIEMENT';
}

/** « Prénom Nom », pour l'affichage. */
export function nomEnfant(p: { prenom: string; nom: string }): string {
  return `${p.prenom} ${p.nom}`.trim();
}
