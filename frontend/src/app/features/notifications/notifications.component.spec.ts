import { pushNotificationRoute } from '../../core/services/push-notifications.service';
import { routeFor } from './notifications.component';
import { AppNotification } from '../../core/services/notifications-api.service';

describe('Notifications — accès aux dossiers', () => {
  it.each(['DOSSIER_DEPOSE', 'DOSSIER_MODIFIE_FAMILLE'])(
    '%s ouvre le dossier indépendamment de son année',
    (type) => {
      expect(routeFor({ type, ressourceId: 'dossier-2027' } as AppNotification)).toEqual({
        path: '/inscriptions/dossier-2027',
      });
      expect(routeFor({ type } as AppNotification)).toEqual({ path: '/inscriptions' });
    },
  );
});

describe('Destinations scolaires', () => {
  it.each([
    ['RETARD_ENREGISTRE', '/parent/dashboard'],
    ['PHOTO_AJOUTEE', '/journal-de-vie'],
    ['DEVOIR_AJOUTE', '/parent/aide-maison'],
    ['BULLETIN_PUBLIE', '/bulletins'],
    ['APPEL_NON_FAIT', '/presences'],
  ])('%s ouvre la même destination dans le centre et depuis le téléphone', (type, path) => {
    expect(routeFor({ type } as AppNotification)).toEqual({ path });
    expect(pushNotificationRoute(type)).toBe(path);
  });
});
