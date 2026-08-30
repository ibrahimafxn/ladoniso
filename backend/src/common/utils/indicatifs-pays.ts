interface ConfigurationTelephonePays {
  indicatif: string;
  longueurLocale: number;
}

const TELEPHONE_PAR_PAYS: Record<string, ConfigurationTelephonePays> = {
  CI: { indicatif: '+225', longueurLocale: 10 },
  COTEDIVOIRE: { indicatif: '+225', longueurLocale: 10 },
  IVORYCOAST: { indicatif: '+225', longueurLocale: 10 },
  ML: { indicatif: '+223', longueurLocale: 8 },
  MALI: { indicatif: '+223', longueurLocale: 8 },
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

export function indicatifPourPays(pays?: string | null): string | null {
  return configurationPourPays(pays)?.indicatif ?? null;
}

/**
 * Normalise un numéro appartenant à l'établissement au format international.
 *
 * Contrairement aux numéros des parents (qui peuvent être étrangers), le
 * numéro officiel de l'école doit correspondre au pays de l'établissement
 * lorsqu'il est connu. Un numéro local est accepté uniquement si sa longueur
 * nationale correspond à ce pays.
 */
export function normaliserTelephonePourPays(
  telephone?: string | null,
  pays?: string | null,
): string | null {
  const brut = telephone?.trim();
  if (!brut) return null;

  let net = brut.replace(/[\s.\-()/]/g, '');
  if (net.startsWith('00')) net = `+${net.slice(2)}`;

  const configuration = configurationPourPays(pays);

  if (net.startsWith('+')) {
    const chiffres = net.slice(1);
    if (!/^\d{8,15}$/.test(chiffres)) return null;
    if (
      configuration &&
      !chiffres.startsWith(configuration.indicatif.slice(1))
    ) {
      return null;
    }
    return `+${chiffres}`;
  }

  if (!/^\d+$/.test(net)) return null;
  if (!configuration || net.length !== configuration.longueurLocale) {
    return null;
  }

  return `${configuration.indicatif}${net}`;
}
