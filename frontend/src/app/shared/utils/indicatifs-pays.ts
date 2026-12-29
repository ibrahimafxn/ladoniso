interface ConfigurationTelephonePays {
  indicatif: string;
  longueurLocale: number;
  placeholder: string;
}

export const PAYS_CREATION_ECOLE = [
  { code: 'CI', libelle: "Côte d'Ivoire" },
  { code: 'ML', libelle: 'Mali' },
  { code: 'BJ', libelle: 'Bénin' },
  { code: 'BF', libelle: 'Burkina Faso' },
  { code: 'CV', libelle: 'Cap-Vert' },
  { code: 'GM', libelle: 'Gambie' },
  { code: 'GH', libelle: 'Ghana' },
  { code: 'GN', libelle: 'Guinée' },
  { code: 'GW', libelle: 'Guinée-Bissau' },
  { code: 'LR', libelle: 'Libéria' },
  { code: 'MR', libelle: 'Mauritanie' },
  { code: 'NE', libelle: 'Niger' },
  { code: 'NG', libelle: 'Nigéria' },
  { code: 'SN', libelle: 'Sénégal' },
  { code: 'SL', libelle: 'Sierra Leone' },
  { code: 'TG', libelle: 'Togo' },
] as const;

const TELEPHONE_PAR_PAYS: Record<string, ConfigurationTelephonePays> = {
  CI: {
    indicatif: '+225',
    longueurLocale: 10,
    placeholder: '+225 XX XX XX XX XX',
  },
  COTEDIVOIRE: {
    indicatif: '+225',
    longueurLocale: 10,
    placeholder: '+225 XX XX XX XX XX',
  },
  IVORYCOAST: {
    indicatif: '+225',
    longueurLocale: 10,
    placeholder: '+225 XX XX XX XX XX',
  },
  ML: {
    indicatif: '+223',
    longueurLocale: 8,
    placeholder: '+223 XX XX XX XX',
  },
  BJ: { indicatif: '+229', longueurLocale: 8, placeholder: '+229 XX XX XX XX' },
  BF: { indicatif: '+226', longueurLocale: 8, placeholder: '+226 XX XX XX XX' },
  CV: { indicatif: '+238', longueurLocale: 7, placeholder: '+238 XXX XX XX' },
  GM: { indicatif: '+220', longueurLocale: 7, placeholder: '+220 XXX XXXX' },
  GH: { indicatif: '+233', longueurLocale: 9, placeholder: '+233 XX XXX XXXX' },
  GN: { indicatif: '+224', longueurLocale: 9, placeholder: '+224 XXX XX XX XX' },
  GW: { indicatif: '+245', longueurLocale: 7, placeholder: '+245 XXX XX XX' },
  LR: { indicatif: '+231', longueurLocale: 9, placeholder: '+231 XX XXX XXXX' },
  MR: { indicatif: '+222', longueurLocale: 8, placeholder: '+222 XX XX XX XX' },
  NE: { indicatif: '+227', longueurLocale: 8, placeholder: '+227 XX XX XX XX' },
  NG: { indicatif: '+234', longueurLocale: 10, placeholder: '+234 XXX XXX XXXX' },
  SN: { indicatif: '+221', longueurLocale: 9, placeholder: '+221 XX XXX XX XX' },
  SL: { indicatif: '+232', longueurLocale: 8, placeholder: '+232 XX XXX XXX' },
  TG: { indicatif: '+228', longueurLocale: 8, placeholder: '+228 XX XX XX XX' },
  MALI: {
    indicatif: '+223',
    longueurLocale: 8,
    placeholder: '+223 XX XX XX XX',
  },
};

const PAYS_PAR_SLUG_CONNU: Record<string, string> = {
  ladoniso: 'Mali',
  ladonisô: 'Mali',
};

function clePays(pays?: string | null): string | null {
  const cle = pays
    ?.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  return cle || null;
}

function configurationPourPays(pays?: string | null): ConfigurationTelephonePays | null {
  const cle = clePays(pays);
  return cle ? (TELEPHONE_PAR_PAYS[cle] ?? null) : null;
}

/** Indicatif international de l'école, lorsqu'il est connu. */
export function indicatifPourPays(pays?: string | null): string | null {
  return configurationPourPays(pays)?.indicatif ?? null;
}

export function longueurNumeroPourPays(pays?: string | null): number | null {
  return configurationPourPays(pays)?.longueurLocale ?? null;
}

/** Validation du numéro de contact WhatsApp propre au pays de l'école. */
export function whatsappValidePourPays(
  telephone?: string | null,
  pays?: string | null,
  obligatoire = false,
): boolean {
  const brut = telephone?.trim();
  if (!brut) return !obligatoire;

  const configuration = configurationPourPays(pays);
  if (!configuration) return false;

  let net = brut.replace(/[\s.\-()/]/g, '');
  if (net.startsWith('00')) net = `+${net.slice(2)}`;
  const indicatif = configuration.indicatif.slice(1);
  let national: string;

  if (net.startsWith('+')) {
    const international = net.slice(1);
    if (!international.startsWith(indicatif)) return false;
    national = international.slice(indicatif.length);
  } else if (
    net.startsWith(indicatif) &&
    net.length === indicatif.length + configuration.longueurLocale
  ) {
    national = net.slice(indicatif.length);
  } else {
    national = net;
  }

  return /^\d+$/.test(national) && national.length === configuration.longueurLocale;
}

export function paysConnuPourSlug(slug?: string | null): string | null {
  const cle = slug?.trim().toLowerCase();
  return cle ? (PAYS_PAR_SLUG_CONNU[cle] ?? null) : null;
}

export function placeholderTelephonePourPays(pays?: string | null): string {
  const configuration = configurationPourPays(pays);
  return configuration?.placeholder ?? '+225 XX XX XX XX XX';
}

export function placeholderTelephonePourCompte(
  compte?: { ecoleSlug?: string | null; ecolePays?: string | null } | null,
): string {
  return placeholderTelephonePourSlugOuPays(compte?.ecoleSlug, compte?.ecolePays);
}

export function placeholderTelephonePourSlugOuPays(
  slug?: string | null,
  pays?: string | null,
): string {
  return placeholderTelephonePourPays(pays ?? paysConnuPourSlug(slug) ?? "Côte d'Ivoire");
}

/**
 * Numéro au format attendu par `wa.me` : chiffres uniquement, indicatif inclus.
 *
 * Règles :
 * - un numéro déjà international (+...) reste international ; il peut appartenir
 *   à un parent expatrié et n'est donc pas forcé au pays de l'école ;
 * - un numéro local n'est JAMAIS deviné par sa longueur seule : le pays de
 *   l'établissement fournit l'indicatif et la longueur nationale attendue ;
 * - si le pays n'est pas connu, un numéro local est refusé plutôt que d'être
 *   envoyé vers le mauvais destinataire.
 */
export function numeroWhatsAppPourPays(
  telephone?: string | null,
  pays?: string | null,
): string | null {
  const brut = telephone?.trim();
  if (!brut) return null;

  let net = brut.replace(/[\s.\-()/]/g, '');
  if (net.startsWith('00')) net = `+${net.slice(2)}`;

  if (net.startsWith('+')) {
    const chiffres = net.slice(1);
    return /^\d{8,15}$/.test(chiffres) ? chiffres : null;
  }

  if (!/^\d+$/.test(net)) return null;
  const configuration = configurationPourPays(pays);
  if (!configuration || net.length !== configuration.longueurLocale) {
    return null;
  }

  return `${configuration.indicatif.slice(1)}${net}`;
}
