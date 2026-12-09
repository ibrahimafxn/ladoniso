import { PrioriteNotification, TypeNotification } from './notification.schema';

/**
 * Contenu des notifications système (écran verrouillé).
 *
 * La notification in-app conserve le titre et le corps métier complets. Les
 * canaux push, eux, ne doivent jamais exposer le prénom d'un enfant, un motif
 * d'absence, un montant, un incident ou une autre donnée scolaire sensible à
 * une personne qui tient simplement le téléphone.
 */
export function neutralPushTitle(
  priorite: PrioriteNotification,
  type: TypeNotification,
): string {
  if (priorite === PrioriteNotification.URGENTE) return 'Alerte DONISO';

  switch (type) {
    case TypeNotification.NOUVEAU_MESSAGE:
      return 'Nouveau message';
    case TypeNotification.PRESENCE_ENREGISTREE:
    case TypeNotification.ABSENCE_ENREGISTREE:
    case TypeNotification.RETARD_ENREGISTRE:
    case TypeNotification.SORTIE_ENREGISTREE:
    case TypeNotification.JUSTIFICATION_DEMANDEE:
    case TypeNotification.APPEL_NON_FAIT:
      return 'Vie scolaire';
    case TypeNotification.PHOTO_AJOUTEE:
    case TypeNotification.PHOTO_GALERIE_AJOUTEE:
      return 'Nouvelle publication';
    case TypeNotification.EVENEMENT_AJOUTE:
      return 'Agenda';
    case TypeNotification.DEVOIR_AJOUTE:
    case TypeNotification.NOUVEAU_ACQUIS:
    case TypeNotification.ALERTE_DECROCHAGE:
      return 'Suivi scolaire';
    case TypeNotification.BULLETIN_PUBLIE:
      return 'Bulletin disponible';
    case TypeNotification.PAIEMENT_ECHEANCE:
    case TypeNotification.PAIEMENT_CONFIRME:
      return 'Paiement';
    case TypeNotification.VALIDATION_REQUISE:
      return 'Validation requise';
    case TypeNotification.INCIDENT_SECURITE:
    case TypeNotification.ACCES_SENSIBLE:
    case TypeNotification.ALERTE_ACCES:
      return 'Sécurité DONISO';
    case TypeNotification.DOSSIER_DEPOSE:
    case TypeNotification.DOSSIER_MODIFIE_FAMILLE:
    case TypeNotification.DOSSIER_INSCRIT:
      return 'Inscription';
    case TypeNotification.CONSENTEMENT_EXPIRE:
      return 'Consentement';
    case TypeNotification.EXPORT_DISPONIBLE:
      return 'Export disponible';
    case TypeNotification.INCIDENT_TECHNIQUE:
    case TypeNotification.SIGE_SYNC_ECHEC:
    case TypeNotification.ECOLE_SILENCIEUSE:
    case TypeNotification.RAPPORT_DISPONIBLE:
      return 'Information DONISO';
    default:
      return 'Notification DONISO';
  }
}

/**
 * Le corps push est volontairement générique. Le détail complet reste dans
 * DONISO après authentification et n'est donc jamais recopié sur l'écran de
 * verrouillage.
 */
export function neutralPushBody(type: TypeNotification): string {
  switch (type) {
    case TypeNotification.NOUVEAU_MESSAGE:
      return 'Vous avez reçu un nouveau message dans DONISO.';
    case TypeNotification.PRESENCE_ENREGISTREE:
    case TypeNotification.ABSENCE_ENREGISTREE:
    case TypeNotification.RETARD_ENREGISTRE:
    case TypeNotification.SORTIE_ENREGISTREE:
    case TypeNotification.JUSTIFICATION_DEMANDEE:
    case TypeNotification.APPEL_NON_FAIT:
      return 'Une information de vie scolaire est disponible dans DONISO.';
    case TypeNotification.PHOTO_AJOUTEE:
    case TypeNotification.PHOTO_GALERIE_AJOUTEE:
      return 'Une nouvelle publication est disponible dans DONISO.';
    case TypeNotification.EVENEMENT_AJOUTE:
      return 'Une information d’agenda est disponible dans DONISO.';
    case TypeNotification.DEVOIR_AJOUTE:
    case TypeNotification.NOUVEAU_ACQUIS:
    case TypeNotification.BULLETIN_PUBLIE:
    case TypeNotification.ALERTE_DECROCHAGE:
      return 'Une information de suivi scolaire est disponible dans DONISO.';
    case TypeNotification.PAIEMENT_ECHEANCE:
    case TypeNotification.PAIEMENT_CONFIRME:
      return 'Une information de paiement est disponible dans DONISO.';
    case TypeNotification.INCIDENT_SECURITE:
    case TypeNotification.ACCES_SENSIBLE:
    case TypeNotification.ALERTE_ACCES:
      return 'Une information de sécurité est disponible dans DONISO.';
    case TypeNotification.DOSSIER_DEPOSE:
    case TypeNotification.DOSSIER_MODIFIE_FAMILLE:
    case TypeNotification.DOSSIER_INSCRIT:
      return 'Une information d’inscription est disponible dans DONISO.';
    case TypeNotification.VALIDATION_REQUISE:
      return 'Une validation est en attente dans DONISO.';
    case TypeNotification.CONSENTEMENT_EXPIRE:
      return 'Une action concernant un consentement est disponible dans DONISO.';
    case TypeNotification.EXPORT_DISPONIBLE:
      return 'Un export est disponible dans DONISO.';
    case TypeNotification.INCIDENT_TECHNIQUE:
    case TypeNotification.SIGE_SYNC_ECHEC:
    case TypeNotification.ECOLE_SILENCIEUSE:
    case TypeNotification.RAPPORT_DISPONIBLE:
      return 'Une information institutionnelle est disponible dans DONISO.';
    default:
      return 'Une nouvelle information est disponible dans DONISO.';
  }
}
