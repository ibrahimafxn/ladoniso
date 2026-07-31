import { NATIVE_SCHOOL_SLUG } from './native-school';

export const environment = {
  production: false,
  apiUrl: 'http://192.168.1.35:3000/api/v1',
  keycloakUrl: 'http://192.168.1.35:8080',
  keycloakRealm: 'ent-maternelle',
  keycloakClientId: 'ent-frontend',
  pushNotificationsEnabled: true,
  paiementMobileTarificationEndpoint: true,
  nativeSchoolSlug: NATIVE_SCHOOL_SLUG,
};
