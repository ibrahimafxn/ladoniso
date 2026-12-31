import type { JournalEntry } from '../../core/services/logs-api.service';

export const ACTION_LABELS: Record<string, string> = {
  LOGIN: 'Connexion',
  LOGIN_FAILED: 'Connexion refusée',
  LOGOUT: 'Déconnexion',
  READ: 'Consultation',
  CREATE_ELEVE: 'Création élève',
  UPDATE_ELEVE: 'Modification élève',
  DELETE_ELEVE: 'Suppression élève',
  CREATE_SECTION: 'Création section',
  UPDATE_SECTION: 'Modification section',
  DELETE_SECTION: 'Suppression section',
  CREATE_PRESENCE: 'Saisie présences',
  DELETE_PRESENCE: 'Suppression de présence',
  UPDATE_PRESENCE: 'Modification présences',
  CREATE_UTILISATEUR: 'Création utilisateur',
  UPDATE_UTILISATEUR: 'Modification utilisateur',
  DELETE_UTILISATEUR: 'Suppression utilisateur',
  UPDATE_INSCRIPTION: 'Modification d’inscription',
  UPDATE_MESSAGE: 'Modification de message',
  UPDATE_PORTFOLIO: 'Modification du portfolio',
  DELETE_ACQUIS: 'Suppression d’acquis',
  CREATE_INSCRIPTION: 'Inscription élève',
  DELETE_INSCRIPTION: 'Désinscription élève',
  CREATE_MESSAGE: 'Envoi message',
  DELETE_MESSAGE: 'Suppression message',
  CREATE_AGENDA: 'Création événement',
  UPDATE_AGENDA: 'Modification événement',
  DELETE_AGENDA: 'Suppression événement',
  CREATE_ACQUIS: 'Saisie acquis',
  UPDATE_ACQUIS: 'Modification acquis',
  CREATE_PORTFOLIO: 'Ajout portfolio',
  DELETE_PORTFOLIO: 'Suppression portfolio',
  ACCESS_SANTE: 'Consultation santé',
  CREATE_SANTE: 'Création dossier santé',
  UPDATE_SANTE: 'Modification santé',
  ACCESS_FAMILLE: 'Consultation famille',
  UPDATE_FAMILLE: 'Modification famille',
  ACCESS_MESSAGE: 'Lecture message',
  ACCESS_CONSENTEMENT: 'Consultation consentement',
  CREATE_CONSENTEMENT: 'Création consentement',
  REVOKE_CONSENTEMENT: 'Révocation consentement',
  CREATE_COMPETENCE: 'Création compétence',
  UPDATE_COMPETENCE: 'Modification compétence',
  DELETE_COMPETENCE: 'Suppression compétence',
  CREATE_GALERIE: 'Ajout galerie',
  DELETE_GALERIE: 'Suppression galerie',
  CREATE_EMPLOI_DU_TEMPS: 'Création emploi du temps',
  UPDATE_EMPLOI_DU_TEMPS: 'Modification emploi du temps',
  DELETE_EMPLOI_DU_TEMPS: 'Suppression emploi du temps',
  CREATE_INFRASTRUCTURE: 'Création infrastructure',
  UPDATE_INFRASTRUCTURE: 'Modification infrastructure',
  DELETE_INFRASTRUCTURE: 'Suppression infrastructure',
  CREATE_OBSERVATION: 'Observation carnet',
  VALIDATE_OBSERVATION: 'Validation observation',
  DELETE_OBSERVATION: 'Suppression observation',
  CREATE_CANTINE: 'Création menu cantine',
  UPDATE_CANTINE: 'Modification menu cantine',
  DELETE_CANTINE: 'Suppression menu cantine',
  SAISIE_REPAS_CANTINE: 'Saisie repas cantine',
  EXPORT: 'Export données',
  MUTATION: 'Autre modification',
  DELETE: 'Autre suppression',
};

export function actionBadge(action: string): string {
  if (action === 'LOGIN') return 'badge-login';
  if (action === 'LOGOUT') return 'badge-logout';
  if (action === 'LOGIN_FAILED') return 'badge-denied';
  if (action === 'EXPORT') return 'badge-export';
  if (action === 'READ' || action.startsWith('ACCESS_')) return 'badge-read';
  if (action.startsWith('CREATE_')) return 'badge-create';
  if (action.startsWith('VALIDATE_')) return 'badge-validate';
  if (action.startsWith('DELETE')) return 'badge-delete';
  if (action.startsWith('REVOKE_')) return 'badge-revoke';
  if (action.startsWith('UPDATE_') || action.startsWith('SAISIE_') || action === 'MUTATION')
    return 'badge-update';
  return 'badge-other';
}

export function entryLabel(entry: JournalEntry): string {
  const action = entry.resolvedAction ?? entry.action;
  if (action === 'UPDATE_UTILISATEUR') {
    const path = entry.ressource.split('?')[0].replace(/\/$/, '');
    if (path.endsWith('/reset-password')) return 'Réinitialisation du mot de passe';
    if (path.endsWith('/change-password')) return 'Changement de mot de passe';
    if (path.endsWith('/photo')) return 'Modification de la photo utilisateur';
  }
  return ACTION_LABELS[action] ?? action;
}
