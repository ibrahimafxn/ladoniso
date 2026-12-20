import type { Role } from './auth.models';

type Space = 'family' | 'staff';
const staff = new Set([
  'ADMIN', 'DIRECTEUR', 'ENSEIGNANT', 'ATSEM', 'SURVEILLANT',
  'GESTIONNAIRE_CANTINE', 'RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE',
]);
const key = (user: string, school: string) => 'doniso.space.' + school + '.' + user;

export function schoolSpace(payload: {
  sub?: unknown;
  ecole_id?: unknown;
  realm_access?: { roles?: string[] };
}): Space | undefined {
  const roles = payload.realm_access?.roles ?? [];
  if (!payload.sub || !payload.ecole_id || !roles.includes('PARENT') ||
      !roles.some((role) => staff.has(role)) ||
      roles.some((role) => role !== 'PARENT' && !staff.has(role))) return undefined;
  return sessionStorage.getItem(key(String(payload.sub), String(payload.ecole_id))) === 'family'
    ? 'family' : 'staff';
}

export function spaceRoles(roles: Role[], space?: Space): Role[] {
  if (!space) return roles;
  return roles.filter((role) => (role === 'PARENT') === (space === 'family'));
}

export function switchSpace(user: string, school: string, space: Space): void {
  sessionStorage.setItem(key(user, school), space);
}
