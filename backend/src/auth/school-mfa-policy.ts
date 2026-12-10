import { Role } from '../common/enums/roles.enum';

export const SCHOOL_MFA_ROLES = [
  Role.ADMIN,
  Role.DIRECTEUR,
  Role.ENSEIGNANT,
  Role.ATSEM,
  Role.SURVEILLANT,
  Role.GESTIONNAIRE_CANTINE,
  Role.RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE,
  Role.PARENT,
];

export function schoolRequiresMfa(
  roles: readonly string[],
  requiredRoles?: readonly string[] | null,
): boolean {
  return roles.some(
    (role) =>
      SCHOOL_MFA_ROLES.includes(role as Role) && requiredRoles?.includes(role),
  );
}
