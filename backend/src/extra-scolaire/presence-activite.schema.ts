import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type PresenceActiviteExtraScolaireDocument =
  HydratedDocument<PresenceActiviteExtraScolaire>;

export enum StatutPresenceActivite {
  PRESENT = 'present',
  ABSENT = 'absent',
  JUSTIFIE = 'justifie',
}

/**
 * Présence signée par le responsable d'une activité extra-scolaire, pour une
 * séance (date). Distinct du module `presences` (verrouillé sur les sessions
 * MATIN/APRES_MIDI de la classe) : une activité a son propre rythme
 * (`ActiviteExtraScolaire.creneaux`), une seule présence par élève et par
 * jour de séance suffit donc — pas de notion de session ici.
 */
@Schema({ timestamps: true, collection: 'presences_activites_extra_scolaires' })
export class PresenceActiviteExtraScolaire {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  activiteId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, index: true, ref: 'Eleve' })
  eleveId: Types.ObjectId;

  @Prop({ required: true })
  date: Date;

  @Prop({ type: String, required: true, enum: StatutPresenceActivite })
  statut: StatutPresenceActivite;

  @Prop({ type: String, default: null, trim: true })
  note: string | null;

  /** userId du responsable qui a signé cette présence. */
  @Prop({ required: true })
  saisiPar: string;
}

export const PresenceActiviteExtraScolaireSchema = SchemaFactory.createForClass(
  PresenceActiviteExtraScolaire,
);

PresenceActiviteExtraScolaireSchema.index({
  ecoleId: 1,
  activiteId: 1,
  date: -1,
});
// Unicité : un seul statut par élève par activité par séance (date).
PresenceActiviteExtraScolaireSchema.index(
  { activiteId: 1, eleveId: 1, date: 1 },
  { unique: true },
);
