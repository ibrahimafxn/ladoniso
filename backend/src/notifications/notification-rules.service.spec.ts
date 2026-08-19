import {
  NotificationBusinessEventType,
  NotificationRulesService,
} from './notification-rules.service';
import { PrioriteNotification, TypeNotification } from './notification.schema';

function makeNotifications() {
  return {
    create: jest.fn().mockResolvedValue({ _id: 'notif-1' }),
  };
}

describe('NotificationRulesService', () => {
  it('notifie les parents pour une présence enregistrée', async () => {
    const notifications = makeNotifications();
    const service = new NotificationRulesService(notifications as never);

    const result = await service.dispatch({
      ecoleId: 'ecole-1',
      eventId: 'presence-eleve-1-2026-07-11',
      type: NotificationBusinessEventType.PRESENCE_ENREGISTREE,
      recipients: { parents: ['parent-1'] },
      subject: {
        eleveId: 'eleve-1',
        elevePrenom: 'Aya',
        eleveNom: 'Kouamé',
      },
    });

    expect(result).toEqual({ requested: 1, created: 1 });
    expect(notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({
        destinataireId: 'parent-1',
        type: TypeNotification.PRESENCE_ENREGISTREE,
        priorite: PrioriteNotification.NORMALE,
        titre: 'Présence enregistrée — Aya Kouamé',
        ressourceId: 'eleve-1',
      }),
    );
  });

  it('notifie les parents pour une absence urgente avec déduplication par destinataire', async () => {
    const notifications = makeNotifications();
    const service = new NotificationRulesService(notifications as never);

    const result = await service.dispatch({
      ecoleId: 'ecole-1',
      eventId: 'absence-eleve-1-2026-07-11',
      type: NotificationBusinessEventType.ABSENCE_ENREGISTREE,
      recipients: {
        parents: ['parent-1', 'parent-1', 'parent-2'],
        institutionnels: ['dren-1'],
      },
      subject: {
        eleveId: 'eleve-1',
        elevePrenom: 'Moussa',
        eleveNom: 'Traoré',
      },
      occurredAt: '2026-07-11T08:30:00.000Z',
    });

    expect(result).toEqual({ requested: 2, created: 2 });
    expect(notifications.create).toHaveBeenCalledTimes(2);
    expect(notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({
        destinataireId: 'parent-1',
        type: TypeNotification.ABSENCE_ENREGISTREE,
        priorite: PrioriteNotification.URGENTE,
        ressourceId: 'eleve-1',
        dedupeKey:
          'rule:ABSENCE_ENREGISTREE:absence-eleve-1-2026-07-11:parents:parent-1',
      }),
    );
    expect(
      notifications.create.mock.calls.some(
        ([dto]) => dto.destinataireId === 'dren-1',
      ),
    ).toBe(false);
  });

  it('route un incident sécurité vers parents, surveillants et direction', async () => {
    const notifications = makeNotifications();
    const service = new NotificationRulesService(notifications as never);

    const result = await service.dispatch({
      ecoleId: 'ecole-1',
      eventId: 'incident-1',
      type: NotificationBusinessEventType.INCIDENT_SECURITE,
      recipients: {
        parents: ['parent-1'],
        surveillants: ['surv-1'],
        directionAdmins: ['dir-1', 'admin-1'],
      },
      subject: { eleveId: 'eleve-1', elevePrenom: 'Awa' },
    });

    expect(result).toEqual({ requested: 4, created: 4 });
    expect(notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({
        destinataireId: 'surv-1',
        type: TypeNotification.INCIDENT_SECURITE,
        priorite: PrioriteNotification.URGENTE,
      }),
    );
    expect(notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({
        destinataireId: 'dir-1',
        titre: 'Alerte sécurité école',
      }),
    );
  });

  it('réserve les échecs SIGE aux admins plateforme et profils institutionnels', async () => {
    const notifications = makeNotifications();
    const service = new NotificationRulesService(notifications as never);

    const result = await service.dispatch({
      ecoleId: 'ecole-1',
      eventId: 'sige-sync-42',
      type: NotificationBusinessEventType.SIGE_SYNC_ECHEC,
      recipients: {
        parents: ['parent-1'],
        enseignants: ['ens-1'],
        platformAdmins: ['support-1'],
        institutionnels: ['disi-1'],
      },
      message: 'Le dernier export SIGE a échoué.',
    });

    expect(result).toEqual({ requested: 2, created: 2 });
    expect(notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({
        destinataireId: 'support-1',
        type: TypeNotification.SIGE_SYNC_ECHEC,
      }),
    );
    expect(notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({
        destinataireId: 'disi-1',
        titre: 'Qualité donnée SIGE',
      }),
    );
  });

  it('compte les notifications ignorées par préférences comme non créées', async () => {
    const notifications = {
      create: jest.fn().mockResolvedValue(null),
    };
    const service = new NotificationRulesService(notifications as never);

    const result = await service.dispatch({
      ecoleId: 'ecole-1',
      eventId: 'devoir-1',
      type: NotificationBusinessEventType.DEVOIR_AJOUTE,
      recipients: { parents: ['parent-1'] },
    });

    expect(result).toEqual({ requested: 1, created: 0 });
  });

  it('notifie les parents pour un nouvel événement agenda', async () => {
    const notifications = makeNotifications();
    const service = new NotificationRulesService(notifications as never);

    const result = await service.dispatch({
      ecoleId: 'ecole-1',
      eventId: 'agenda-evenement-1',
      type: NotificationBusinessEventType.EVENEMENT_AJOUTE,
      recipients: { parents: ['parent-1', 'parent-2'] },
      ressourceId: 'evenement-1',
      message: 'Nouvel événement : Réunion familles',
    });

    expect(result).toEqual({ requested: 2, created: 2 });
    expect(notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({
        destinataireId: 'parent-1',
        type: TypeNotification.EVENEMENT_AJOUTE,
        priorite: PrioriteNotification.NORMALE,
        titre: 'Nouvel événement agenda',
        corps: 'Nouvel événement : Réunion familles',
        ressourceId: 'evenement-1',
        dedupeKey: 'rule:EVENEMENT_AJOUTE:agenda-evenement-1:parents:parent-1',
      }),
    );
  });
  /*
   * Une règle qui ne vise personne se traduit par `created: 0` — et un test
   * qui se contenterait de vérifier l'appel au répartiteur ne le verrait pas.
   * C'est le piège que ce fichier existe pour fermer.
   */
  it('notifie la direction quand une famille corrige son dossier', async () => {
    const notifications = makeNotifications();
    const service = new NotificationRulesService(notifications as never);

    const result = await service.dispatch({
      ecoleId: 'ecole-1',
      eventId: 'dossier-modifie-famille:INS-2026-00042:2026-08-19',
      type: NotificationBusinessEventType.DOSSIER_MODIFIE_FAMILLE,
      recipients: { directionAdmins: ['dir-1'] },
      ressourceId: 'dossier-1',
      message: 'La famille a corrigé le dossier INS-2026-00042.',
    });

    expect(result).toEqual({ requested: 1, created: 1 });
    expect(notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({
        destinataireId: 'dir-1',
        type: TypeNotification.DOSSIER_MODIFIE_FAMILLE,
        // NORMALE : une correction de coordonnées n'appelle pas le même geste
        // qu'un dossier neuf à instruire.
        priorite: PrioriteNotification.NORMALE,
        ressourceId: 'dossier-1',
      }),
    );
  });
});
