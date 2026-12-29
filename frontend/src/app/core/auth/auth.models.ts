export type Role =
  | 'PARENT'
  | 'ENSEIGNANT'
  | 'ATSEM'
  | 'SURVEILLANT'
  | 'DIRECTEUR'
  | 'ADMIN'
  | 'GESTIONNAIRE_CANTINE'
  | 'RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE'
  | 'SUPER_ADMIN'
  | 'SUPERVISEUR_IEPP'
  | 'SUPERVISEUR_DRENA'
  | 'SUPERVISEUR_MENA'
  | 'MINISTRE'
  | 'DGPE'
  | 'DPS'
  | 'DISI'
  | 'DREN'
  | 'DRH'
  | 'DAFP'
  | 'DESPS'
  | 'DPFC'
  | 'DECO'
  | 'DELC'
  | 'DOB'
  | 'DMOSS'
  | 'DVS'
  | 'DTSI';

export interface User {
  schoolSpace?: 'family' | 'staff';
  userId: string;
  email: string;
  prenom: string | null;
  nom: string | null;
  roles: Role[];
  mfaVerified: boolean;
  /** MFA requise pour cette session JWT, selon le régime calculé par le backend. */
  mfaRequired?: boolean;
  supervisionConsolePasswordRequired?: boolean;
  /** SEC-08 : un rôle sensible n'a pas encore configuré sa MFA. */
  mfaSetupRequired?: boolean;
  /** Mot de passe imposé (création, import, réinitialisation admin) — changement obligatoire avant tout usage du compte. */
  mustChangePassword?: boolean;
  ecoleId: string;
  /** Slug d'URL de l'école (ex. « epv-les-collinettes ») — module de redirection multi-tenant. */
  anneeScolaireActive?: string | null;
  ecoleCycles?: string[];
  cpEnDeuxAns?: boolean;
  ecolePays?: string | null;
  ecoleSlug?: string | null;
  telephone?: string | null;
  smsOptIn?: boolean;
  scopeIepp?: string | null;
  scopeRegion?: string | null;
  institutionalProfileCode?: string | null;
  isDemo?: boolean;
  impersonationReadOnly?: boolean;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

export interface LoginContext {
  portal: 'ministere' | 'ecole';
  schoolId?: string;
  audience?: 'institution' | 'family';
}
