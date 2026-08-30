const INDICATIFS_PAR_PAYS: Record<string, string> = {
  CI: '+225',
  'COTE DIVOIRE': '+225',
  "COTE D'IVOIRE": '+225',
  "CÔTE D'IVOIRE": '+225',
  IVORYCOAST: '+225',
  ML: '+223',
  MALI: '+223',
};

export function indicatifPourPays(pays?: string | null): string | null {
  const cle = pays
    ?.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '')
    .toUpperCase();
  return cle ? (INDICATIFS_PAR_PAYS[cle] ?? null) : null;
}

