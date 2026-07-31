import { NATIVE_SCHOOL_SLUG } from './native-school';

const devHost = typeof window !== 'undefined' ? window.location.hostname : 'localhost';

export const environment = {
  production: false,
  apiUrl: `http://${devHost}:3000/api/v1`,
  keycloakUrl: `http://${devHost}:8080`,
  keycloakRealm: 'ent-maternelle',
  keycloakClientId: 'ent-frontend',
  pushNotificationsEnabled: true,
  paiementMobileTarificationEndpoint: true,
  nativeSchoolSlug: NATIVE_SCHOOL_SLUG,
};
