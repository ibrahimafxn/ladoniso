import { Injectable } from '@nestjs/common';
import { PrioriteNotification, TypeNotification } from './notification.schema';
import { NotificationsService } from './notifications.service';

export enum NotificationBusinessEventType {
  PRESENCE_ENREGISTREE = 'PRESENCE_ENREGISTREE',
  ABSENCE_ENREGISTREE = 'ABSENCE_ENREGISTREE',
  RETARD_ENREGISTRE = 'RETARD_ENREGISTRE',
  SORTIE_ENREGISTREE = 'SORTIE_ENREGISTREE',
  JUSTIFICATION_DEMANDEE = 'JUSTIFICATION_DEMANDEE',
  NOUVEAU_MESSAGE = 'NOUVEAU_MESSAGE',
  EVENEMENT_AJOUTE = 'EVENEMENT_AJOUTE',
  JOURNAL_VIE_PUBLIE = 'JOURNAL_VIE_PUBLIE',
  GALERIE_PUBLICATION = 'GALERIE_PUBLICATION',
  DEVOIR_AJOUTE = 'DEVOIR_AJOUTE',
  NOUVEAU_ACQUIS = 'NOUVEAU_ACQUIS',
  BULLETIN_PUBLIE = 'BULLETIN_PUBLIE',
  PAIEMENT_ECHEANCE = 'PAIEMENT_ECHEANCE',
  PAIEMENT_CONFIRME = 'PAIEMENT_CONFIRME',
  INCIDENT_SECURITE = 'INCIDENT_SECURITE',
  APPEL_NON_FAIT = 'APPEL_NON_FAIT',
  VALIDATION_REQUISE = 'VALIDATION_REQUISE',
  ALERTE_DECROCHAGE = 'ALERTE_DECROCHAGE',
  INCIDENT_TECHNIQUE = 'INCIDENT_TECHNIQUE',
  SIGE_SYNC_ECHEC = 'SIGE_SYNC_ECHEC',
  ECOLE_SILENCIEUSE = 'ECOLE_SILENCIEUSE',
  RAPPORT_DISPONIBLE = 'RAPPORT_DISPONIBLE',
  ACCES_SENSIBLE = 'ACCES_SENSIBLE',
  /** Dossier déposé sur le portail — destiné à la DIRECTION. */
  DOSSIER_DEPOSE = 'DOSSIER_DEPOSE',
  /** Dossier corrigé par la famille depuis son portail — vers la DIRECTION. */
  DOSSIER_MODIFIE_FAMILLE = 'DOSSIER_MODIFIE_FAMILLE',
  /** Admission prononcée et classe affectée — destiné à la FAMILLE. */
  DOSSIER_INSCRIT = 'DOSSIER_INSCRIT',
}

export interface NotificationSubject {
  eleveId?: string;
  elevePrenom?: string;
  eleveNom?: string;
  classeId?: string;
  classeLibelle?: string;
  ecoleNom?: string;
}

export interface NotificationRecipients {
  parents?: string[];
  enseignants?: string[];
  surveillants?: string[];
  directionAdmins?: string[];
  platformAdmins?: string[];
  institutionnels?: string[];
}

export interface NotificationBusinessEvent {
  ecoleId: string;
  eventId: string;
  type: NotificationBusinessEventType;
  recipients: NotificationRecipients;
  subject?: NotificationSubject;
  ressourceId?: string;
  occurredAt?: Date | string;
  message?: string;
}

export interface NotificationRulesDispatchResult {
  requested: number;
  created: number;
}

interface NotificationRuleTarget {
  audience: keyof NotificationRecipients;
  type: TypeNotification;
  priorite: PrioriteNotification;
  titre: string;
  corps: string;
  ressourceId?: string;
}

@Injectable()
export class NotificationRulesService {
  constructor(private readonly notifications: NotificationsService) {}

  async dispatch(
    event: NotificationBusinessEvent,
  ): Promise<NotificationRulesDispatchResult> {
    const targets = this.targetsFor(event);
    const requests = targets.flatMap((target) =>
      this.unique(event.recipients[target.audience] ?? []).map((userId) => ({
        target,
        userId,
      })),
    );

    let created = 0;
    await Promise.all(
      requests.map(async ({ target, userId }) => {
        const notification = await this.notifications.create({
          ecoleId: event.ecoleId,
          destinataireId: userId,
          type: target.type,
          priorite: target.priorite,
          titre: target.titre,
          corps: target.corps,
          ressourceId:
            target.ressourceId ?? event.ressourceId ?? event.subject?.eleveId,
          dedupeKey: this.dedupeKey(event, target, userId),
        });
        if (notification) created += 1;
      }),
    );

    return { requested: requests.length, created };
  }

  private targetsFor(
    event: NotificationBusinessEvent,
  ): NotificationRuleTarget[] {
    const child = this.childLabel(event);
    const date = this.dateLabel(event);
    const message = event.message?.trim();

    switch (event.type) {
      case NotificationBusinessEventType.PRESENCE_ENREGISTREE:
        return [
          {
            audience: 'parents',
            type: TypeNotification.PRESENCE_ENREGISTREE,
            priorite: PrioriteNotification.NORMALE,
            titre: `Présence enregistrée — ${child}`,
            corps: message ?? `${child} est bien présent à l'école.`,
          },
        ];
      case NotificationBusinessEventType.ABSENCE_ENREGISTREE:
        return [
          {
            audience: 'parents',
            type: TypeNotification.ABSENCE_ENREGISTREE,
            priorite: PrioriteNotification.URGENTE,
            titre: `Absence enregistrée — ${child}`,
            corps:
              message ??
              `Une absence a été enregistrée pour ${child} le ${date}.`,
          },
        ];
      case NotificationBusinessEventType.RETARD_ENREGISTRE:
        return [
          {
            audience: 'parents',
            type: TypeNotification.RETARD_ENREGISTRE,
            priorite: PrioriteNotification.IMPORTANTE,
            titre: `Retard signalé — ${child}`,
            corps: message ?? `Un retard a été signalé pour ${child}.`,
          },
        ];
      case NotificationBusinessEventType.SORTIE_ENREGISTREE:
        return [
          {
            audience: 'parents',
            type: TypeNotification.SORTIE_ENREGISTREE,
            priorite: PrioriteNotification.IMPORTANTE,
            titre: `Sortie enregistrée — ${child}`,
            corps:
              message ??
              `Une sortie de l'école a été enregistrée pour ${child}.`,
          },
        ];
      case NotificationBusinessEventType.JUSTIFICATION_DEMANDEE:
        return [
          {
            audience: 'parents',
            type: TypeNotification.JUSTIFICATION_DEMANDEE,
            priorite: PrioriteNotification.IMPORTANTE,
            titre: `Justification demandée — ${child}`,
            corps: message ?? `L'école attend une justification pour ${child}.`,
          },
        ];
      case NotificationBusinessEventType.NOUVEAU_MESSAGE:
        return [
          {
            audience: 'parents',
            type: TypeNotification.NOUVEAU_MESSAGE,
            priorite: PrioriteNotification.NORMALE,
            titre: 'Nouveau message',
            corps: message ?? 'Vous avez reçu un nouveau message école.',
          },
          {
            audience: 'enseignants',
            type: TypeNotification.NOUVEAU_MESSAGE,
            priorite: PrioriteNotification.NORMALE,
            titre: 'Nouveau message',
            corps: message ?? 'Vous avez reçu un nouveau message.',
          },
          {
            audience: 'directionAdmins',
            type: TypeNotification.NOUVEAU_MESSAGE,
            priorite: PrioriteNotification.NORMALE,
            titre: 'Nouveau message',
            corps: message ?? 'Vous avez reçu un nouveau message.',
          },
        ];
      case NotificationBusinessEventType.EVENEMENT_AJOUTE:
        return [
          {
            audience: 'parents',
            type: TypeNotification.EVENEMENT_AJOUTE,
            priorite: PrioriteNotification.NORMALE,
            titre: 'Nouvel événement agenda',
            corps:
              message ?? 'Un nouvel événement est disponible dans l’agenda.',
          },
        ];
      case NotificationBusinessEventType.JOURNAL_VIE_PUBLIE:
        return [
          {
            audience: 'parents',
            type: TypeNotification.PHOTO_AJOUTEE,
            priorite: PrioriteNotification.NORMALE,
            titre: 'Nouvelle publication classe',
            corps: message ?? 'Une publication de classe est disponible.',
          },
        ];
      case NotificationBusinessEventType.GALERIE_PUBLICATION:
        return [
          {
            audience: 'parents',
            type: TypeNotification.PHOTO_GALERIE_AJOUTEE,
            priorite: PrioriteNotification.NORMALE,
            titre: 'Nouvelles photos dans la galerie',
            corps:
              message ??
              'De nouvelles photos sont disponibles dans la galerie.',
          },
        ];
      case NotificationBusinessEventType.DEVOIR_AJOUTE:
        return [
          {
            audience: 'parents',
            type: TypeNotification.DEVOIR_AJOUTE,
            priorite: PrioriteNotification.NORMALE,
            titre: 'Nouveau devoir',
            corps:
              message ?? 'Un devoir ou une activité maison est disponible.',
          },
        ];
      case NotificationBusinessEventType.NOUVEAU_ACQUIS:
        return [
          {
            audience: 'parents',
            type: TypeNotification.NOUVEAU_ACQUIS,
            priorite: PrioriteNotification.NORMALE,
            titre: `Nouvel acquis — ${child}`,
            corps: message ?? `${child} a validé un nouvel acquis.`,
          },
        ];
      case NotificationBusinessEventType.BULLETIN_PUBLIE:
        return [
          {
            audience: 'parents',
            type: TypeNotification.BULLETIN_PUBLIE,
            priorite: PrioriteNotification.IMPORTANTE,
            titre: `Bulletin disponible — ${child}`,
            corps: message ?? `Un bulletin est disponible pour ${child}.`,
          },
        ];
      case NotificationBusinessEventType.PAIEMENT_ECHEANCE:
        return [
          {
            audience: 'parents',
            type: TypeNotification.PAIEMENT_ECHEANCE,
            priorite: PrioriteNotification.IMPORTANTE,
            titre: 'Échéance de paiement',
            corps: message ?? 'Une échéance de paiement approche.',
          },
        ];
      case NotificationBusinessEventType.PAIEMENT_CONFIRME:
        return [
          {
            audience: 'parents',
            type: TypeNotification.PAIEMENT_CONFIRME,
            priorite: PrioriteNotification.NORMALE,
            titre: 'Paiement confirmé',
            corps: message ?? 'Votre paiement a été confirmé.',
          },
        ];
      case NotificationBusinessEventType.INCIDENT_SECURITE:
        return [
          {
            audience: 'parents',
            type: TypeNotification.INCIDENT_SECURITE,
            priorite: PrioriteNotification.URGENTE,
            titre: `Alerte école — ${child}`,
            corps:
              message ?? 'Une information urgente est disponible dans Donisô.',
          },
          {
            audience: 'surveillants',
            type: TypeNotification.INCIDENT_SECURITE,
            priorite: PrioriteNotification.URGENTE,
            titre: 'Alerte sécurité',
            corps: message ?? 'Une vérification est demandée.',
          },
          {
            audience: 'directionAdmins',
            type: TypeNotification.INCIDENT_SECURITE,
            priorite: PrioriteNotification.URGENTE,
            titre: 'Alerte sécurité école',
            corps:
              message ?? 'Un incident de sécurité demande votre attention.',
          },
        ];
      case NotificationBusinessEventType.APPEL_NON_FAIT:
        return [
          {
            audience: 'enseignants',
            type: TypeNotification.APPEL_NON_FAIT,
            priorite: PrioriteNotification.IMPORTANTE,
            titre: 'Appel à compléter',
            corps: message ?? "L'appel de présence doit être complété.",
          },
          {
            audience: 'directionAdmins',
            type: TypeNotification.APPEL_NON_FAIT,
            priorite: PrioriteNotification.IMPORTANTE,
            titre: 'Appel manquant',
            corps: message ?? "Une classe n'a pas encore complété son appel.",
          },
        ];
      case NotificationBusinessEventType.DOSSIER_DEPOSE:
        return [
          {
            audience: 'directionAdmins',
            type: TypeNotification.DOSSIER_DEPOSE,
            priorite: PrioriteNotification.IMPORTANTE,
            titre: 'Nouveau dossier à instruire',
            corps: message ?? `Un dossier vient d'être déposé pour ${child}.`,
          },
        ];
      case NotificationBusinessEventType.DOSSIER_MODIFIE_FAMILLE:
        return [
          {
            audience: 'directionAdmins',
            /*
             * NORMALE, et non IMPORTANTE : une correction de coordonnées
             * n'appelle pas le même geste qu'un dossier neuf à instruire.
             * L'inflation d'alertes importantes finit par les rendre toutes
             * ignorables.
             */
            type: TypeNotification.DOSSIER_MODIFIE_FAMILLE,
            priorite: PrioriteNotification.NORMALE,
            titre: 'Dossier corrigé par la famille',
            corps: message ?? `La famille de ${child} a corrigé son dossier.`,
          },
        ];
      case NotificationBusinessEventType.DOSSIER_INSCRIT:
        return [
          {
            audience: 'parents',
            type: TypeNotification.DOSSIER_INSCRIT,
            priorite: PrioriteNotification.IMPORTANTE,
            titre: `Inscription confirmée — ${child}`,
            corps: message ?? `${child} est inscrit(e) pour la rentrée.`,
          },
        ];
      case NotificationBusinessEventType.VALIDATION_REQUISE:
        return [
          {
            audience: 'directionAdmins',
            type: TypeNotification.VALIDATION_REQUISE,
            priorite: PrioriteNotification.IMPORTANTE,
            titre: 'Validation requise',
            corps: message ?? 'Un élément attend une validation direction.',
          },
        ];
      case NotificationBusinessEventType.ALERTE_DECROCHAGE:
        return [
          {
            audience: 'enseignants',
            type: TypeNotification.ALERTE_DECROCHAGE,
            priorite: PrioriteNotification.IMPORTANTE,
            titre: `Alerte suivi — ${child}`,
            corps: message ?? `Un signal de suivi est détecté pour ${child}.`,
          },
          {
            audience: 'directionAdmins',
            type: TypeNotification.ALERTE_DECROCHAGE,
            priorite: PrioriteNotification.IMPORTANTE,
            titre: 'Alerte décrochage',
            corps: message ?? 'Un signal de décrochage demande instruction.',
          },
        ];
      case NotificationBusinessEventType.INCIDENT_TECHNIQUE:
        return [
          {
            audience: 'platformAdmins',
            type: TypeNotification.INCIDENT_TECHNIQUE,
            priorite: PrioriteNotification.URGENTE,
            titre: 'Incident technique',
            corps: message ?? 'Un incident technique demande une intervention.',
          },
        ];
      case NotificationBusinessEventType.SIGE_SYNC_ECHEC:
        return [
          {
            audience: 'platformAdmins',
            type: TypeNotification.SIGE_SYNC_ECHEC,
            priorite: PrioriteNotification.IMPORTANTE,
            titre: 'Synchronisation SIGE échouée',
            corps: message ?? 'Une synchronisation SIGE a échoué.',
          },
          {
            audience: 'institutionnels',
            type: TypeNotification.SIGE_SYNC_ECHEC,
            priorite: PrioriteNotification.IMPORTANTE,
            titre: 'Qualité donnée SIGE',
            corps:
              message ?? 'Une anomalie de synchronisation SIGE est détectée.',
          },
        ];
      case NotificationBusinessEventType.ECOLE_SILENCIEUSE:
        return [
          {
            audience: 'institutionnels',
            type: TypeNotification.ECOLE_SILENCIEUSE,
            priorite: PrioriteNotification.IMPORTANTE,
            titre: 'École silencieuse',
            corps: message ?? 'Une école ne remonte plus de données récentes.',
          },
        ];
      case NotificationBusinessEventType.RAPPORT_DISPONIBLE:
        return [
          {
            audience: 'directionAdmins',
            type: TypeNotification.RAPPORT_DISPONIBLE,
            priorite: PrioriteNotification.NORMALE,
            titre: 'Rapport disponible',
            corps: message ?? 'Un rapport est disponible.',
          },
          {
            audience: 'institutionnels',
            type: TypeNotification.RAPPORT_DISPONIBLE,
            priorite: PrioriteNotification.NORMALE,
            titre: 'Rapport disponible',
            corps: message ?? 'Un rapport institutionnel est disponible.',
          },
        ];
      case NotificationBusinessEventType.ACCES_SENSIBLE:
        return [
          {
            audience: 'directionAdmins',
            type: TypeNotification.ACCES_SENSIBLE,
            priorite: PrioriteNotification.IMPORTANTE,
            titre: 'Accès sensible',
            corps: message ?? 'Un accès sensible a été journalisé.',
          },
          {
            audience: 'platformAdmins',
            type: TypeNotification.ACCES_SENSIBLE,
            priorite: PrioriteNotification.IMPORTANTE,
            titre: 'Accès sensible',
            corps: message ?? 'Un accès sensible a été journalisé.',
          },
        ];
    }
  }

  private childLabel(event: NotificationBusinessEvent): string {
    const firstName = event.subject?.elevePrenom?.trim();
    const lastName = event.subject?.eleveNom?.trim();
    return [firstName, lastName].filter(Boolean).join(' ') || "l'élève";
  }

  private dateLabel(event: NotificationBusinessEvent): string {
    const value = event.occurredAt ? new Date(event.occurredAt) : new Date();
    if (Number.isNaN(value.getTime())) return "aujourd'hui";
    return value.toLocaleDateString('fr-FR');
  }

  private dedupeKey(
    event: NotificationBusinessEvent,
    target: NotificationRuleTarget,
    userId: string,
  ): string {
    return ['rule', event.type, event.eventId, target.audience, userId].join(
      ':',
    );
  }

  private unique(values: string[]): string[] {
    return [...new Set(values.filter(Boolean))];
  }
}
