import { ForbiddenException } from '@nestjs/common';

/** Vérifier l'état courant en base, jamais un statut figé dans le JWT. */
export function assertSchoolNotSuspended(
  school: { statut?: string } | null,
): void {
  if (school?.statut === 'suspended') {
    throw new ForbiddenException(
      'Cet établissement est suspendu. Contactez l’administration.',
    );
  }
}
