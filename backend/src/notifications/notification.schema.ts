import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type NotificationDocument = HydratedDocument<Notification>;

export enum TypeNotification {
  NOUVEAU_MESSAGE = 'NOUVEAU_MESSAGE',
  PRESENCE_ENREGISTREE = 'PRESENCE_ENREGISTREE',
  ABSENCE_ENREGISTREE = 'ABSENCE_ENREGISTREE',
  RETARD_ENREGISTRE = 'RETARD_ENREGISTRE',
  SORTIE_ENREGISTREE = 'SORTIE_ENREGISTREE',
  JUSTIFICATION_DEMANDEE = 'JUSTIFICATION_DEMANDEE',
  PHOTO_AJOUTEE = 'PHOTO_AJOUTEE',
  PHOTO_GALERIE_AJOUTEE = 'PHOTO_GALERIE_AJOUTEE',
  EVENEMENT_AJOUTE = 'EVENEMENT_AJOUTE',
  DEVOIR_AJOUTE = 'DEVOIR_AJOUTE',
  NOUVEAU_ACQUIS = 'NOUVEAU_ACQUIS',
  BULLETIN_PUBLIE = 'BULLETIN_PUBLIE',
  PAIEMENT_ECHEANCE = 'PAIEMENT_ECHEANCE',
  PAIEMENT_CONFIRME = 'PAIEMENT_CONFIRME',
  APPEL_NON_FAIT = 'APPEL_NON_FAIT',
  VALIDATION_REQUISE = 'VALIDATION_REQUISE',
  ALERTE_DECROCHAGE = 'ALERTE_DECROCHAGE',
  INCIDENT_SECURITE = 'INCIDENT_SECURITE',
  INCIDENT_TECHNIQUE = 'INCIDENT_TECHNIQUE',
  SIGE_SYNC_ECHEC = 'SIGE_SYNC_ECHEC',
  ECOLE_SILENCIEUSE = 'ECOLE_SILENCIEUSE',
  RAPPORT_DISPONIBLE = 'RAPPORT_DISPONIBLE',
  ACCES_SENSIBLE = 'ACCES_SENSIBLE',
  CONSENTEMENT_EXPIRE = 'CONSENTEMENT_EXPIRE',
  EXPORT_DISPONIBLE = 'EXPORT_DISPONIBLE',
  ALERTE_ACCES = 'ALERTE_ACCES',
  DOSSIER_DEPOSE = 'DOSSIER_DEPOSE',
  DOSSIER_MODIFIE_FAMILLE = 'DOSSIER_MODIFIE_FAMILLE',
  DOSSIER_INSCRIT = 'DOSSIER_INSCRIT',
}

export enum PrioriteNotification {
  NORMALE = 'NORMALE',
  IMPORTANTE = 'IMPORTANTE',
  URGENTE = 'URGENTE',
}

@Schema({ timestamps: { createdAt: 'createdAt', updatedAt: false } })
export class Notification {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  destinataireId: Types.ObjectId;

  @Prop({ required: true, enum: TypeNotification })
  type: TypeNotification;

  @Prop({
    required: true,
    enum: PrioriteNotification,
    default: PrioriteNotification.NORMALE,
  })
  priorite: PrioriteNotification;

  @Prop({ required: true })
  titre: string;

  @Prop({ required: true })
  corps: string;

  @Prop({ type: Types.ObjectId, default: null })
  ressourceId: Types.ObjectId | null; // id de l'entité concernée (message, élève…)

  @Prop({ type: String, default: null, index: true })
  dedupeKey: string | null;

  @Prop({ default: false })
  lue: boolean;

  @Prop({ type: Date, required: true, index: { expireAfterSeconds: 0 } })
  expireAt: Date; // TTL 90 jours
}

export const NotificationSchema = SchemaFactory.createForClass(Notification);
NotificationSchema.index({ ecoleId: 1, destinataireId: 1, createdAt: -1 });
NotificationSchema.index({ ecoleId: 1, destinataireId: 1, lue: 1 });
NotificationSchema.index(
  { ecoleId: 1, destinataireId: 1, dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } },
);
