import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type BreachIncidentDocument = HydratedDocument<BreachIncident>;

export const BREACH_GRAVITES = [
  'FAIBLE',
  'MODEREE',
  'ELEVEE',
  'CRITIQUE',
] as const;
export type BreachGravite = (typeof BREACH_GRAVITES)[number];

export const BREACH_STATUTS = [
  'OUVERTE',
  'ARTCI_NOTIFIEE',
  'PERSONNES_NOTIFIEES',
  'CLOTUREE',
] as const;
export type BreachStatut = (typeof BREACH_STATUTS)[number];

/**
 * Incident de violation de données à caractère personnel — comble le manque
 * relevé par l'audit de sécurité interne (AUDIT-INTERNE-2026-001, point 6) :
 * aucun mécanisme technique de notification sous 72h (loi 2013-450) n'existait.
 * `echeanceArtci` = déclaration + 72h ; un job planifié (voir
 * BreachNotificationService.checkOverdueDeadlines) alerte si l'échéance est
 * dépassée sans notification effective à l'ARTCI.
 */
@Schema({ timestamps: true, collection: 'incidents_violation' })
export class BreachIncident {
  /** École concernée, ou `null` si l'incident est plateforme / multi-écoles. */
  @Prop({ type: String, default: null, index: true })
  ecoleId: string | null;

  @Prop({ required: true })
  description: string;

  @Prop({ type: String, required: true, enum: BREACH_GRAVITES })
  gravite: BreachGravite;

  @Prop({ type: [String], default: [] })
  categoriesDonnees: string[];

  @Prop({ type: Number, default: null })
  personnesAffecteesEstimation: number | null;

  @Prop({ required: true })
  declarePar: string;

  @Prop({ required: true })
  declareParId: string;

  @Prop({ required: true })
  declareLe: Date;

  /** Échéance légale de notification ARTCI : déclaration + 72 heures. */
  @Prop({ required: true, index: true })
  echeanceArtci: Date;

  @Prop({ type: Date, default: null })
  artciNotifieeLe: Date | null;

  @Prop({ type: Date, default: null })
  personnesNotifieesLe: Date | null;

  /** Évite de renvoyer l'alerte d'escalade à chaque passage du job horaire. */
  @Prop({ type: Boolean, default: false })
  alerteRetardEnvoyee: boolean;

  @Prop({
    type: String,
    required: true,
    enum: BREACH_STATUTS,
    default: 'OUVERTE',
  })
  statut: BreachStatut;

  @Prop({ type: String, default: null })
  mesuresCorrectives: string | null;

  @Prop({ type: Date, default: null })
  clotureeLe: Date | null;
}

export const BreachIncidentSchema =
  SchemaFactory.createForClass(BreachIncident);
BreachIncidentSchema.index({ declareLe: -1 });
