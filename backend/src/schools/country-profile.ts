import { BadRequestException } from '@nestjs/common';
import { niveauVersSection } from '../sections/niveau-section';
import { NIVEAU_TO_CYCLE } from '../sections/section.schema';
import type { School } from './school.schema';
import { CycleScolaire } from '../sections/section.schema';
import type { TypeEtablissement } from './school.schema';

export const CI_PROFILE_VERSION = 'CI-2026.1';
export const ML_PROFILE_VERSION = 'ML-2026.1';

export interface CountryProfile {
  code: string;
  version: string;
  locale: string;
  timeZone: string;
  devise: string;
  indicatif: string;
  longueurNumeroNational: number;
  whatsappVisible: boolean;
  whatsappObligatoire: boolean;
  educationProfileVersion: string;
}

const COUNTRY_PROFILES: Record<string, CountryProfile> = {
  CI: {
    code: 'CI',
    version: CI_PROFILE_VERSION,
    locale: 'fr-CI',
    timeZone: 'Africa/Abidjan',
    devise: 'XOF',
    indicatif: '+225',
    longueurNumeroNational: 10,
    whatsappVisible: true,
    whatsappObligatoire: false,
    educationProfileVersion: 'CI-2026.1',
  },
  ML: {
    code: 'ML',
    version: ML_PROFILE_VERSION,
    locale: 'fr-ML',
    timeZone: 'Africa/Bamako',
    devise: 'XOF',
    indicatif: '+223',
    longueurNumeroNational: 8,
    whatsappVisible: true,
    whatsappObligatoire: true,
    educationProfileVersion: ML_PROFILE_VERSION,
  },
  BJ: profile('BJ', 'fr-BJ', 'Africa/Porto-Novo', 'XOF', '+229', 8),
  BF: profile('BF', 'fr-BF', 'Africa/Ouagadougou', 'XOF', '+226', 8),
  CV: profile('CV', 'pt-CV', 'Atlantic/Cape_Verde', 'CVE', '+238', 7),
  GM: profile('GM', 'en-GM', 'Africa/Banjul', 'GMD', '+220', 7),
  GH: profile('GH', 'en-GH', 'Africa/Accra', 'GHS', '+233', 9),
  GN: profile('GN', 'fr-GN', 'Africa/Conakry', 'GNF', '+224', 9),
  GW: profile('GW', 'pt-GW', 'Africa/Bissau', 'XOF', '+245', 7),
  LR: profile('LR', 'en-LR', 'Africa/Monrovia', 'LRD', '+231', 9),
  MR: profile('MR', 'fr-MR', 'Africa/Nouakchott', 'MRU', '+222', 8),
  NE: profile('NE', 'fr-NE', 'Africa/Niamey', 'XOF', '+227', 8),
  NG: profile('NG', 'en-NG', 'Africa/Lagos', 'NGN', '+234', 10),
  SN: profile('SN', 'fr-SN', 'Africa/Dakar', 'XOF', '+221', 9),
  SL: profile('SL', 'en-SL', 'Africa/Freetown', 'SLE', '+232', 8),
  TG: profile('TG', 'fr-TG', 'Africa/Lome', 'XOF', '+228', 8),
};

function profile(
  code: string,
  locale: string,
  timeZone: string,
  devise: string,
  indicatif: string,
  longueurNumeroNational: number,
): CountryProfile {
  return {
    code,
    version: `${code}-2026.1`,
    locale,
    timeZone,
    devise,
    indicatif,
    longueurNumeroNational,
    whatsappVisible: false,
    whatsappObligatoire: false,
    educationProfileVersion: `${code}-2026.1`,
  };
}

export function countryProfileFor(pays: string): CountryProfile | null {
  return COUNTRY_PROFILES[pays.trim().toUpperCase()] ?? null;
}

export function normaliserWhatsAppEcole(
  valeur: string | undefined,
  pays: string,
): string | null {
  const profil = countryProfileFor(pays);
  if (!profil)
    throw new BadRequestException(
      `Aucun profil pays n’est configuré pour ${pays}.`,
    );

  const numero = valeur?.trim();
  if (numero && !profil.whatsappVisible)
    throw new BadRequestException(
      `Le numéro WhatsApp n’est pas configuré pour le profil ${profil.code}.`,
    );
  if (!numero) {
    if (profil.whatsappObligatoire)
      throw new BadRequestException(
        `Le numéro WhatsApp de l’école est obligatoire pour le Mali (+223, 8 chiffres).`,
      );
    return null;
  }

  let compact = numero.replace(/[\s.()/-]/g, '');
  if (compact.startsWith('00')) compact = `+${compact.slice(2)}`;
  const indicatif = profil.indicatif.slice(1);
  let national: string;

  if (compact.startsWith('+')) {
    const international = compact.slice(1);
    if (!international.startsWith(indicatif))
      throw new BadRequestException(
        `Le numéro WhatsApp doit utiliser l’indicatif ${profil.indicatif}.`,
      );
    national = international.slice(indicatif.length);
  } else if (
    compact.startsWith(indicatif) &&
    compact.length === indicatif.length + profil.longueurNumeroNational
  ) {
    national = compact.slice(indicatif.length);
  } else {
    national = compact;
  }

  if (
    !/^\d+$/.test(national) ||
    national.length !== profil.longueurNumeroNational
  )
    throw new BadRequestException(
      `Le numéro WhatsApp doit contenir ${profil.longueurNumeroNational} chiffres après ${profil.indicatif}.`,
    );

  return `${profil.indicatif}${national}`;
}

export function cyclesForSchool(type: TypeEtablissement): CycleScolaire[] {
  switch (type) {
    case 'prescolaire':
    case 'maternelle':
      return [CycleScolaire.MATERNELLE];
    case 'maternelle_primaire':
      return [CycleScolaire.MATERNELLE, CycleScolaire.PRIMAIRE];
    case 'primaire':
      return [CycleScolaire.PRIMAIRE];
    case 'college':
      return [CycleScolaire.COLLEGE];
    case 'lycee':
      return [CycleScolaire.LYCEE];
    case 'mixte':
      return Object.values(CycleScolaire);
    case 'fondamental':
      return [];
    case 'secondaire_general':
      return [];
    case 'secondaire_technique':
      return [];
    case 'formation_professionnelle':
      return [];
  }
}

type SchoolCycles = Pick<School, 'typeEtablissement' | 'cycles'> & {
  pays?: string;
};

/** Les anciennes fiches sans sélection héritent des cycles du type. */
export function effectiveCycles(school: SchoolCycles): CycleScolaire[] {
  if ((school.pays ?? 'CI').trim().toUpperCase() === 'ML') {
    const mlToCi: Partial<Record<string, CycleScolaire>> = {
      prescolaire: CycleScolaire.MATERNELLE,
      fondamental_1: CycleScolaire.PRIMAIRE,
      fondamental_2: CycleScolaire.COLLEGE,
      secondaire_general: CycleScolaire.LYCEE,
    };
    return [
      ...new Set(
        (school.cycles ?? [])
          .map((cycle) => mlToCi[cycle])
          .filter((cycle): cycle is CycleScolaire => !!cycle),
      ),
    ];
  }
  const allowed = cyclesForSchool(school.typeEtablissement) ?? [];
  if (!school.cycles?.length) return allowed;
  return allowed.filter((cycle) => school.cycles.includes(cycle));
}

export function niveauDansCycles(
  cycles: readonly CycleScolaire[],
  niveau: string,
): boolean {
  return cycles.includes(NIVEAU_TO_CYCLE[niveauVersSection(niveau)]);
}

export function assertNiveauOuvert(school: SchoolCycles, niveau: string): void {
  if (!niveauDansCycles(effectiveCycles(school), niveau))
    throw new BadRequestException(
      'Ce niveau n’est pas ouvert dans cet établissement.',
    );
}
