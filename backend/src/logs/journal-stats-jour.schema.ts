import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type JournalStatsJourDocument = HydratedDocument<JournalStatsJour>;

/**
 * Compteur d'une action (ou d'un module) sur une journée.
 */
@Schema({ _id: false })
export class CompteurLibelle {
  @Prop({ required: true })
  cle: string;

  @Prop({ required: true })
  count: number;
}

/**
 * Activité d'un utilisateur sur une journée. Stockée EXHAUSTIVEMENT (pas de
 * top-N) : le classement et le décompte d'utilisateurs distincts se font à la
 * lecture, sur la période demandée. Tronquer ici fausserait les deux dès que
 * la période dépasse un jour.
 */
@Schema({ _id: false })
export class ActiviteUtilisateurJour {
  @Prop({ required: true })
  userId: string;

  @Prop({ type: String, default: null })
  userEmail: string | null;

  @Prop({ type: [String], default: [] })
  roles: string[];

  @Prop({ required: true })
  evenements: number;

  @Prop({ required: true })
  connexions: number;

  @Prop({ required: true })
  derniereActivite: Date;
}

/**
 * Pré-agrégat journalier du journal d'audit, par établissement.
 *
 * `LogsService.stats()` scannait toute la période à chaque affichage du
 * tableau de bord. Sur une collection qui encaisse désormais l'intégralité
 * des lectures, ce scan croît linéairement avec le trafic. Les journées
 * révolues sont donc figées ici une fois pour toutes ; seule la journée en
 * cours est encore calculée à la volée.
 */
@Schema({ collection: 'journal_stats_jour', timestamps: true })
export class JournalStatsJour {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  /** Jour au format `YYYY-MM-DD`, fuseau de l'établissement. */
  @Prop({ required: true })
  jour: string;

  @Prop({ required: true, default: 0 })
  evenements: number;

  @Prop({ required: true, default: 0 })
  echecs: number;

  @Prop({ required: true, default: 0 })
  connexions: number;

  @Prop({ required: true, default: 0 })
  connexionsEchouees: number;

  /** 24 cases, index = heure. */
  @Prop({ type: [Number], default: () => new Array<number>(24).fill(0) })
  parHeure: number[];

  @Prop({ type: [CompteurLibelle], default: [] })
  actions: CompteurLibelle[];

  @Prop({ type: [CompteurLibelle], default: [] })
  modules: CompteurLibelle[];

  @Prop({ type: [CompteurLibelle], default: [] })
  echecsParAction: CompteurLibelle[];

  @Prop({ type: [ActiviteUtilisateurJour], default: [] })
  utilisateurs: ActiviteUtilisateurJour[];

  @Prop({ type: Date, default: () => new Date() })
  calculeLe: Date;
}

export const JournalStatsJourSchema =
  SchemaFactory.createForClass(JournalStatsJour);

// Un seul pré-agrégat par établissement et par jour — l'unicité rend le
// recalcul (rattrapage) idempotent.
JournalStatsJourSchema.index({ ecoleId: 1, jour: 1 }, { unique: true });
