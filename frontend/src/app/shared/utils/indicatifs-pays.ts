interface ConfigurationTelephonePays {
  indicatif: string;
  longueurLocale: number;
  placeholder: string;
}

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
  MALI: {
    indicatif: '+223',
    longueurLocale: 8,
    placeholder: '+223 XX XX XX XX',
  },
};

const PAYS_PAR_SLUG_CONNU: Record<string, string> = {
  ladoniso: 'Mali',
  'ladonisô': 'Mali',
};

function clePays(pays?: string | null): string | null {
  const cle = pays
    ?.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  return cle || null;
}

function configurationPourPays(
  pays?: string | null,
): ConfigurationTelephonePays | null {
  const cle = clePays(pays);
  return cle ? (TELEPHONE_PAR_PAYS[cle] ?? null) : null;
}

/** Indicatif international de l'école, lorsqu'il est connu. */
export function indicatifPourPays(pays?: string | null): string | null {
  return configurationPourPays(pays)?.indicatif ?? null;
}

export function paysConnuPourSlug(slug?: string | null): string | null {
  const cle = slug?.trim().toLowerCase();
  return cle ? (PAYS_PAR_SLUG_CONNU[cle] ?? null) : null;
}

export function placeholderTelephonePourPays(pays?: string | null): string {
  const configuration = configurationPourPays(pays);
  return configuration?.placeholder ?? '+225 XX XX XX XX XX';
}

export function placeholderTelephonePourSlugOuPays(
  slug?: string | null,
  pays?: string | null,
): string {
  return placeholderTelephonePourPays(
    pays ?? paysConnuPourSlug(slug) ?? "Côte d'Ivoire",
  );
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
