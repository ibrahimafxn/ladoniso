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
  // `_id` porte déjà un index unique implicite : ajouter `unique: true` ici
  // fait échouer la construction d'index au démarrage (Mongoose refuse un
  // second index unique sur `_id`) et polluait les logs à chaque test/boot.
  @Prop({ required: true })
  _id: string;

  @Prop({ required: true, default: 0 })
  seq: number;
}

export const CounterSchema = SchemaFactory.createForClass(Counter);
