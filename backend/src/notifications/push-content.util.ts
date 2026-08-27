import { PrioriteNotification, TypeNotification } from './notification.schema';

/**
 * Titre neutralisé pour les canaux push (FCM, Web Push).
 *
 * Le titre brut peut contenir le prénom de l'enfant ou un intitulé
 * sensible — sur l'écran de verrouillage il est lisible par quiconque
 * tient le téléphone. On tronque à 80 caractères et on remplace par
 * un libellé générique si la priorité est URGENTE.
 */
export function neutralPushTitle(
  titre: string,
  priorite: PrioriteNotification,
): string {
  if (priorite === PrioriteNotification.URGENTE) return 'Alerte Doniso';
  return titre.slice(0, 80);
}

/**
 * Corps neutralisé pour les canaux push.
 *
 * Certains types transportent des données nominatives (absence avec
 * prénom, message avec extrait, incident avec détail). On remplace
 * par un libellé générique pour ces types sensibles ; le reste est
 * simplement tronqué à 120 caractères.
 */
export function neutralPushBody(corps: string, type: TypeNotification): string {
  switch (type) {
    case TypeNotification.ABSENCE_ENREGISTREE:
    case TypeNotification.RETARD_ENREGISTRE:
    case TypeNotification.SORTIE_ENREGISTREE:
    case TypeNotification.JUSTIFICATION_DEMANDEE:
      return 'Une information de présence est disponible dans Doniso.';
    case TypeNotification.INCIDENT_SECURITE:
    case TypeNotification.ACCES_SENSIBLE:
    case TypeNotification.ALERTE_ACCES:
      return 'Une information urgente est disponible dans Doniso.';
    case TypeNotification.NOUVEAU_MESSAGE:
      return 'Vous avez reçu un nouveau message école.';
    case TypeNotification.PHOTO_GALERIE_AJOUTEE:
      return 'De nouvelles photos sont disponibles dans la galerie.';
    case TypeNotification.VALIDATION_REQUISE:
      return 'Une validation est en attente dans Doniso.';
    default:
      return corps.slice(0, 120);
  }
}
