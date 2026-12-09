import { NATIVE_SCHOOL_SLUG } from './native-school';

export const environment = {
  production: true,
  apiUrl: 'https://ladoniso-zbjw.onrender.com/api/v1',
  keycloakUrl: 'https://auth.doniso.ci',
  keycloakRealm: 'ent-maternelle',
  keycloakClientId: 'ent-frontend',
  pushNotificationsEnabled: true,
  paiementMobileTarificationEndpoint: true,
  nativeSchoolSlug: NATIVE_SCHOOL_SLUG,
};
