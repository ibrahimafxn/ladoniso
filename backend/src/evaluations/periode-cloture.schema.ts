import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { Trimestre } from './evaluation.schema';

export type PeriodeClotureDocument = HydratedDocument<PeriodeCloture>;

/**
 * Marque un trimestre comme clôturé pour une école/année scolaire donnée.
 * La présence d'un document = trimestre verrouillé : plus aucune note ne peut
 * être créée ou corrigée tant qu'un DIRECTEUR/ADMIN ne l'a pas rouvert.
 */
@Schema({ timestamps: true, collection: 'periodes_cloture' })
export class PeriodeCloture {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ required: true })
  anneeScol: string;

  @Prop({ type: String, required: true, enum: Trimestre })
  trimestre: Trimestre;

  @Prop({ type: Types.ObjectId, required: true })
  clotureParUserId: Types.ObjectId;
}

export const PeriodeClotureSchema =
  SchemaFactory.createForClass(PeriodeCloture);

PeriodeClotureSchema.index(
  { ecoleId: 1, anneeScol: 1, trimestre: 1 },
  { unique: true },
);
