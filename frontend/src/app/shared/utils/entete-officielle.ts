/** Le pays de la fiche école prime sur celui de la session. */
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
  ecolePays?: string | null;
}

/**
 * Retourne l'en-tête officiel à afficher, ou `null` pour utiliser l'en-tête
 * par défaut de l'application (i18n `entete.*` — Côte d'Ivoire).
 */
export function enteteOfficiellePourEcole(context?: EnteteContext | null): EnteteOfficielle | null {
  if (isMaliSchool(context)) return ENTETE_MALI;
  if (estEcoleIvoirienne(context)) return null;
  return { republique: '', devise: '', ministere: '', systemeEducatif: '' };
}

function codePaysEcole(context?: EnteteContext | null): string {
  return (context?.pays?.trim() || context?.ecolePays?.trim() || '').toUpperCase();
}

export function estEcoleIvoirienne(context?: EnteteContext | null): boolean {
  return codePaysEcole(context) === 'CI';
}

export function isMaliSchool(context?: EnteteContext | null): boolean {
  const pays = codePaysEcole(context);
  if (pays) return ENTETES_PAR_PAYS[pays] === ENTETE_MALI;
  // École malienne même si `pays` n'est pas (encore) renseigné en base.
  const value = context?.ecoleSlug || context?.nom;
  return value?.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '') === 'ladoniso';
}
