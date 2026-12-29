/**
 * En-tête officiel des documents scolaires (bulletins) : république,
 * devise nationale et ministère de tutelle.
 *
 * Par défaut l'application affiche l'en-tête ivoirien (clés i18n `entete.*`).
 * Les écoles implantées dans un autre pays (ex. Ladonisô à Bamako) doivent
 * afficher l'en-tête de LEUR pays : ce module résout l'en-tête à partir du
 * champ `pays` de l'établissement, avec repli sur la détection de contexte
 * Ladonisô quand `pays` n'est pas
 * renseigné en base.
 */
export interface EnteteOfficielle {
  republique: string;
  devise: string;
  ministere: string;
  /** Libellé du système éducatif national (sous-titres, mentions d'écran). */
  systemeEducatif: string;
}

const ENTETE_MALI: EnteteOfficielle = {
  republique: 'République du Mali',
  devise: 'Un Peuple — Un But — Une Foi',
  ministere: "Ministère de l'Éducation Nationale",
  systemeEducatif: 'Système éducatif malien',
};

/** Codes/libellés acceptés pour le champ `School.pays`. */
const ENTETES_PAR_PAYS: Record<string, EnteteOfficielle> = {
  ML: ENTETE_MALI,
  MLI: ENTETE_MALI,
  MALI: ENTETE_MALI,
};

export interface EnteteContext {
  ecoleSlug?: string | null;
  email?: string | null;
  nom?: string | null;
  pays?: string | null;
}

/**
 * Retourne l'en-tête officiel à afficher, ou `null` pour utiliser l'en-tête
 * par défaut de l'application (i18n `entete.*` — Côte d'Ivoire).
 */
export function enteteOfficiellePourEcole(context?: EnteteContext | null): EnteteOfficielle | null {
  return isMaliSchool(context) ? ENTETE_MALI : null;
}

export function isMaliSchool(context?: EnteteContext | null): boolean {
  const pays = context?.pays?.trim().toUpperCase();
  if (pays) return ENTETES_PAR_PAYS[pays] === ENTETE_MALI;
  // École malienne même si `pays` n'est pas (encore) renseigné en base.
  const value = context?.ecoleSlug || context?.nom;
  return value?.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '') === 'ladoniso';
}
