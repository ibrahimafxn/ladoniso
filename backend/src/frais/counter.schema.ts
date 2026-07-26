import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type CounterDocument = HydratedDocument<Counter>;

/**
 * Compteur atomique générique (par clé), utilisé pour générer des séquences
 * sans race condition (ex. numéroRecu) — un `countDocuments()` post-hoc se
 * désynchronise dès qu'un document est supprimé (cf. `deleteFrais`), et peut
 * réémettre un numéro déjà attribué.
 */
@Schema({ collection: 'counters' })
export class Counter {
  @Prop({ required: true, unique: true })
  _id: string;

  @Prop({ required: true, default: 0 })
  seq: number;
}

export const CounterSchema = SchemaFactory.createForClass(Counter);
