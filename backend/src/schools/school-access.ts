import { ForbiddenException } from '@nestjs/common';

/** Vérifier l'état courant en base, jamais un statut figé dans le JWT. */
export function assertSchoolNotSuspended(
  school: {
    statut?: string;
    provisioningStatus?: string | null;
    archivedAt?: Date | null;
  } | null,
): void {
  if (school?.archivedAt)
    throw new ForbiddenException('Établissement archivé.');
  if (school?.provisioningStatus && school.provisioningStatus !== 'ready')
    throw new ForbiddenException(
      'Préparation de cet établissement en cours. Contactez l’administration.',
    );
  if (school?.statut === 'suspended') {
    throw new ForbiddenException(
      'Cet établissement est suspendu. Contactez l’administration.',
    );
  }
}
