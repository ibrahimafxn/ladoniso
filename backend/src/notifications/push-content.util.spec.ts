import { PrioriteNotification, TypeNotification } from './notification.schema';
import { neutralPushBody, neutralPushTitle } from './push-content.util';

describe('push-content.util', () => {
  it('masque le détail nominatif des événements scolaires sensibles', () => {
    const sensitiveTypes = [
      TypeNotification.PRESENCE_ENREGISTREE,
      TypeNotification.ABSENCE_ENREGISTREE,
      TypeNotification.RETARD_ENREGISTRE,
      TypeNotification.SORTIE_ENREGISTREE,
      TypeNotification.JUSTIFICATION_DEMANDEE,
      TypeNotification.NOUVEAU_ACQUIS,
      TypeNotification.BULLETIN_PUBLIE,
      TypeNotification.ALERTE_DECROCHAGE,
      TypeNotification.DOSSIER_DEPOSE,
      TypeNotification.DOSSIER_MODIFIE_FAMILLE,
      TypeNotification.DOSSIER_INSCRIT,
      TypeNotification.PAIEMENT_ECHEANCE,
      TypeNotification.PAIEMENT_CONFIRME,
      TypeNotification.INCIDENT_SECURITE,
    ];

    for (const type of sensitiveTypes) {
      const title = neutralPushTitle(PrioriteNotification.IMPORTANTE, type);
      const body = neutralPushBody(type);
      expect(title).not.toMatch(/Awa|Coulibaly|125000|absence depuis/i);
      expect(body).not.toMatch(/Awa|Coulibaly|125000|absence depuis/i);
      expect(body).toContain('DONISO');
    }
  });

  it('utilise un titre générique pour toute priorité urgente', () => {
    for (const type of Object.values(TypeNotification)) {
      expect(neutralPushTitle(PrioriteNotification.URGENTE, type)).toBe(
        'Alerte DONISO',
      );
    }
  });

  it('conserve des catégories utiles sans exposer le contenu métier brut', () => {
    expect(
      neutralPushTitle(
        PrioriteNotification.NORMALE,
        TypeNotification.NOUVEAU_MESSAGE,
      ),
    ).toBe('Nouveau message');
    expect(neutralPushBody(TypeNotification.NOUVEAU_MESSAGE)).toBe(
      'Vous avez reçu un nouveau message dans DONISO.',
    );

    expect(
      neutralPushTitle(
        PrioriteNotification.IMPORTANTE,
        TypeNotification.PAIEMENT_ECHEANCE,
      ),
    ).toBe('Paiement');
    expect(neutralPushBody(TypeNotification.PAIEMENT_ECHEANCE)).toBe(
      'Une information de paiement est disponible dans DONISO.',
    );
  });
});
