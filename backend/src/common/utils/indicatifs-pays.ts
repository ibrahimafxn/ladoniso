const INDICATIFS_PAR_PAYS: Record<string, string> = {
  CI: '+225',
  COTEDIVOIRE: '+225',
  IVORYCOAST: '+225',
  ML: '+223',
  MALI: '+223',
};

export function indicatifPourPays(pays?: string | null): string | null {
  const cle = pays
    ?.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  return cle ? (INDICATIFS_PAR_PAYS[cle] ?? null) : null;
}
