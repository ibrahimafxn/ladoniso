import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type PeriodeFermetureDocument = HydratedDocument<PeriodeFermeture>;

export enum TypeFermeture {
  VACANCES = 'VACANCES',
  JOUR_FERIE = 'JOUR_FERIE',
  PONT = 'PONT',
  FERMETURE_EXCEPTIONNELLE = 'FERMETURE_EXCEPTIONNELLE',
}

export enum OrigineFermeture {
  SAISIE_DIRECTION = 'SAISIE_DIRECTION',
  CALENDRIER_NATIONAL = 'CALENDRIER_NATIONAL',
}

/**
 * Source de vérité des congés/vacances d'une école (ADR-013). Consommée par
 * les modules présences/météo pour répondre à « ce jour est-il un jour
 * d'école ? » ; projetée automatiquement vers Evenement(type=CONGE) pour
 * conserver l'affichage/notifications agenda existants.
 */
@Schema({ timestamps: true, collection: 'calendrier_scolaire' })
export class PeriodeFermeture {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ required: true })
  anneeScolaireCode: string;

  @Prop({ required: true })
  libelle: string;

  @Prop({ required: true, enum: TypeFermeture })
  type: TypeFermeture;

  @Prop({ required: true })
  dateDebut: Date;

  @Prop({ required: true })
  dateFin: Date;

  @Prop({ default: false })
  recurrenceAnnuelle: boolean;

  // Renseigné uniquement sur une période recréée automatiquement (cf.
  // CalendrierScolaireService.projeterRecurrences) : référence la période
  // d'origine dont elle est la projection sur l'année scolaire suivante.
  // Sert de clé d'idempotence — évite de la recréer à chaque passage du cron.
  @Prop({ type: Types.ObjectId, default: null, index: true })
  recreeDepuisId: Types.ObjectId | null;

  @Prop({ default: true })
  excluPresences: boolean;

  @Prop({ default: true })
  visibleAgenda: boolean;

  @Prop({
    required: true,
    enum: OrigineFermeture,
    default: OrigineFermeture.SAISIE_DIRECTION,
  })
  origine: OrigineFermeture;

  // Référence l'Evenement projeté pour l'agenda, afin de propager
  // modification/suppression sans dupliquer la logique de saisie.
  @Prop({ type: Types.ObjectId, default: null })
  evenementId: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, required: true })
  creePar: Types.ObjectId;
}

export const PeriodeFermetureSchema =
  SchemaFactory.createForClass(PeriodeFermeture);
PeriodeFermetureSchema.index({ ecoleId: 1, dateDebut: 1, dateFin: 1 });
