import { Role } from './enums/roles.enum';

/**
 * Rôles qu'un compte école (ADMIN/DIRECTEUR) a le droit d'attribuer.
 * N'inclut délibérément aucun rôle SUPER_ADMIN ni aucun rôle institutionnel
 * (tutelle) — seul un SUPER_ADMIN peut créer ce type de compte. Sans cette
 * liste, un simple ADMIN d'école pouvait s'auto-attribuer SUPER_ADMIN
 * (élévation de privilèges).
 *
 * Partagé par TOUTES les surfaces qui écrivent des rôles :
 *   - `POST /auth/register`      (AuthService.register)
 *   - `PATCH /api/v1/users/:id`  (FamilleService.updateUser)
 * La règle avait été appliquée sur la première et oubliée sur la seconde,
 * ce qui rouvrait la même élévation de privilèges par un autre chemin.
 */
export const SCHOOL_ASSIGNABLE_ROLES: Role[] = [
  Role.PARENT,
  Role.ENSEIGNANT,
  Role.ATSEM,
  Role.SURVEILLANT,
  Role.DIRECTEUR,
  Role.ADMIN,
  Role.GESTIONNAIRE_CANTINE,
  Role.RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE,
];

/** Vrai si l'appelant peut attribuer l'intégralité des rôles demandés. */
export function rolesNonAttribuables(
  demandes: readonly string[],
  callerIsSuperAdmin: boolean,
): string[] {
  if (callerIsSuperAdmin) return [];
  return demandes.filter(
    (role) => !SCHOOL_ASSIGNABLE_ROLES.includes(role as Role),
  );
}
