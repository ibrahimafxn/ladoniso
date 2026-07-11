import { BadRequestException } from '@nestjs/common';
import type { ReinscriptionParcours } from './reinscription.schema';

export type ReinscriptionNiveau =
  | 'NIDO'
  | 'NIDO_PLUS'
  | 'TPS'
  | 'PS'
  | 'MS'
  | 'GS'
  | 'CP'
  | 'CE1'
  | 'CE2'
  | 'CM1'
  | 'CM2';

export const LADONISO_REINSCRIPTION_REF_DATE = new Date('2026-09-01T00:00:00.000Z');
export const LADONISO_ANNEE_2026_2027 = '2026-2027';
export const REDOUBLEMENT_MARGE_MOIS = 12;

export function parseIsoDate(dateValue: string): Date {
  const parsed = new Date(`${dateValue}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException('Date de naissance invalide');
  }
  return parsed;
}

export function ageInMonths(from: Date, to: Date): number {
  let months =
    (to.getUTCFullYear() - from.getUTCFullYear()) * 12 +
    (to.getUTCMonth() - from.getUTCMonth());
  if (to.getUTCDate() < from.getUTCDate()) months -= 1;
  return months;
}

export function crecheNiveauxAutorises(dateValue: string): ReinscriptionNiveau[] {
  return crecheNiveauxAutorisesAvecRedoublement(dateValue, false);
}

export function crecheNiveauxAutorisesAvecRedoublement(
  dateValue: string,
  redoublant = false,
): ReinscriptionNiveau[] {
  const birthDate = parseIsoDate(dateValue);
  const months = ageInMonths(birthDate, LADONISO_REINSCRIPTION_REF_DATE);
  const marge = redoublant ? REDOUBLEMENT_MARGE_MOIS : 0;

  if (months >= 2 && months < 18 + marge) return ['NIDO'];
  if (months >= 18 && months < 24 + marge) return ['NIDO_PLUS'];
  if (birthDate.getUTCFullYear() === 2024) return ['TPS'];
  if (redoublant && birthDate.getUTCFullYear() === 2023) return ['TPS'];
  return [];
}

export function assertCrecheCoherence(dto: {
  parcours: ReinscriptionParcours;
  niveauDemande: ReinscriptionNiveau;
  enfant: { dateNaissance: string };
  redoublant?: boolean;
}) {
  if (dto.parcours !== 'creche') return;

  const allowed = crecheNiveauxAutorisesAvecRedoublement(
    dto.enfant.dateNaissance,
    dto.redoublant === true,
  );
  const marge = dto.redoublant ? REDOUBLEMENT_MARGE_MOIS : 0;
  if (!allowed.includes(dto.niveauDemande)) {
    throw new BadRequestException(
      dto.niveauDemande === 'NIDO'
        ? `Pour le niveau NIDO, la date de naissance doit correspondre à un enfant âgé de 2 à ${18 + marge} mois au 1er septembre 2026.`
        : dto.niveauDemande === 'NIDO_PLUS'
          ? `Pour le niveau NIDO+, la date de naissance doit correspondre à un enfant âgé de 18 à ${24 + marge} mois au 1er septembre 2026.`
          : dto.redoublant
            ? 'Pour le niveau TPS en redoublement, la date de naissance doit être une naissance en 2023 ou 2024.'
            : 'Pour le niveau TPS, la date de naissance doit être une naissance en 2024.',
    );
  }
}
