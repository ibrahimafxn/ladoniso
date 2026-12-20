import { ForbiddenException } from '@nestjs/common';

const staff = new Set([
  'ADMIN', 'DIRECTEUR', 'ENSEIGNANT', 'ATSEM', 'SURVEILLANT',
  'GESTIONNAIRE_CANTINE', 'RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE',
]);

/** Le choix ne peut que réduire les rôles déjà authentifiés. */
export function schoolSpaceRoles(roles: string[], space: unknown): string[] {
  const professional = roles.filter((role) => staff.has(role));
  if (!roles.includes('PARENT') || !professional.length ||
      roles.some((role) => role !== 'PARENT' && !staff.has(role))) return roles;
  if (space === 'family') return ['PARENT'];
  if (space === undefined) return roles;
  if (space === 'staff') return professional;
  throw new ForbiddenException('Espace scolaire inconnu');
}
