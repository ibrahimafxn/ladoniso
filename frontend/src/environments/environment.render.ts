import { NATIVE_SCHOOL_SLUG } from './native-school';

export const environment = {
  production: false,
  apiUrl: 'https://ladoniso-1.onrender.com/api/v1',
  keycloakUrl: 'https://auth.doniso.ci',
  keycloakRealm: 'ent-maternelle',
  keycloakClientId: 'ent-frontend',
  pushNotificationsEnabled: true,
  paiementMobileTarificationEndpoint: false,
  nativeSchoolSlug: NATIVE_SCHOOL_SLUG,
};
