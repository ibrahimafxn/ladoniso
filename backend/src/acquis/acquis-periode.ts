import { BadRequestException } from '@nestjs/common';

/** Includes the complete school year to keep adjacent promotions distinct. */
export function assertAcquisPeriode(periode: string): void {
  const match = /^(\d{4})-(\d{4})-T[123]$/.exec(periode);
  if (!match || Number(match[2]) !== Number(match[1]) + 1) {
    throw new BadRequestException(
      'Utilisez une période année scolaire + trimestre (ex. 2026-2027-T1). Les anciennes périodes restent consultables en lecture.',
    );
  }
}

export function acquisPeriodesAnnee(annee: string): string[] {
  return ['T1', 'T2', 'T3'].map((trimestre) => `${annee}-${trimestre}`);
}

/** An ambiguous legacy key must not override a dated, explicit evaluation. */
export function compareAcquisPeriodes(a: string, b: string): number {
  const explicit = (value: string) => /^\d{4}-\d{4}-T[123]$/.test(value);
  return Number(explicit(a)) - Number(explicit(b)) || a.localeCompare(b);
}
