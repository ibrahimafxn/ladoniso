const INDICATIFS_PAR_PAYS: Record<string, string> = {
  CI: '+225',
  COTEDIVOIRE: '+225',
  IVORYCOAST: '+225',
  ML: '+223',
  MALI: '+223',
};

const PLACEHOLDERS_TELEPHONE_PAR_INDICATIF: Record<string, string> = {
  '+223': '+223 XX XX XX XX',
  '+225': '+225 XX XX XX XX XX',
};

const PAYS_PAR_SLUG_CONNU: Record<string, string> = {
  ladoniso: 'Mali',
  'ladonisô': 'Mali',
};

export function indicatifPourPays(pays?: string | null): string | null {
  const cle = pays
    ?.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  return cle ? (INDICATIFS_PAR_PAYS[cle] ?? null) : null;
}

export function paysConnuPourSlug(slug?: string | null): string | null {
  const cle = slug?.trim().toLowerCase();
  return cle ? (PAYS_PAR_SLUG_CONNU[cle] ?? null) : null;
}

export function placeholderTelephonePourPays(pays?: string | null): string {
  const indicatif = indicatifPourPays(pays) ?? '+225';
  return PLACEHOLDERS_TELEPHONE_PAR_INDICATIF[indicatif] ?? `${indicatif} XX XX XX XX`;
}

export function placeholderTelephonePourSlugOuPays(
  slug?: string | null,
  pays?: string | null,
): string {
  return placeholderTelephonePourPays(pays ?? paysConnuPourSlug(slug) ?? "Côte d'Ivoire");
}
