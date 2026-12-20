import { schoolSpace, spaceRoles, switchSpace } from './school-space';
import { offlineSessionScope } from '../services/offline-request-context';
import type { Role } from './auth.models';

it('isole la file hors connexion par espace et établissement', () => {
  const roles: Role[] = ['PARENT', 'ENSEIGNANT'];
  const payload = { sub: 'test', ecole_id: 'A', realm_access: { roles } };
  const token = 'x.' + btoa(JSON.stringify(payload)) + '.x';
  switchSpace('test', 'A', 'staff');
  const staff = offlineSessionScope(token);
  expect(staff).not.toBeNull();
  expect(spaceRoles(roles, schoolSpace(payload))).toEqual(['ENSEIGNANT']);
  switchSpace('test', 'A', 'family');
  expect(spaceRoles(roles, schoolSpace(payload))).toEqual(['PARENT']);
  expect(offlineSessionScope(token)).not.toEqual(staff);
  expect(schoolSpace({ ...payload, ecole_id: 'B' })).toBe('staff');
  sessionStorage.removeItem('doniso.space.A.test');
});
