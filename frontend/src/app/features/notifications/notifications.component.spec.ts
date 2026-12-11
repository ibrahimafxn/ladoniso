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
