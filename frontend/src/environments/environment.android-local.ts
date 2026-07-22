import { NATIVE_SCHOOL_SLUG } from './native-school';

export const environment = {
  production: false,
  apiUrl: 'http://10.0.2.2:3000/api/v1',
  keycloakUrl: 'http://10.0.2.2:8080',
  keycloakRealm: 'ent-maternelle',
  keycloakClientId: 'ent-frontend',
  pushNotificationsEnabled: true,
  nativeSchoolSlug: NATIVE_SCHOOL_SLUG,
};
