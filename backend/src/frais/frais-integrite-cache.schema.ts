import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type FraisIntegriteCacheDocument = HydratedDocument<FraisIntegriteCache>;

/**
 * Dernier résultat connu de `verifyFraisIntegrity`, par école et année
 * scolaire. Évite de recalculer la réconciliation complète (scan de tous
 * les `Frais` + agrégat de tous les `Paiement`) à chaque chargement du
 * dashboard recouvrement — le signal d'intégrité n'a besoin d'être exact
 * qu'à quelques minutes près, une dérive n'y survenant que par intervention
 * hors du chemin applicatif (script, correction manuelle en base).
 */
@Schema({ collection: 'frais_integrite_cache' })
export class FraisIntegriteCache {
  @Prop({ type: Types.ObjectId, required: true })
  ecoleId: Types.ObjectId;

  @Prop({ required: true })
  anneeScol: string;

  @Prop({ required: true })
  fiable: boolean;

  @Prop({ required: true, min: 0 })
  anomaliesDetectees: number;

  @Prop({ required: true })
  verifieLe: Date;
}

export const FraisIntegriteCacheSchema =
  SchemaFactory.createForClass(FraisIntegriteCache);
FraisIntegriteCacheSchema.index({ ecoleId: 1, anneeScol: 1 }, { unique: true });
