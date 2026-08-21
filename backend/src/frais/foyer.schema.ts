import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { STATUTS_FOYER } from './tarification.types';
import type { StatutFoyer } from './tarification.types';

export type FoyerDocument = HydratedDocument<Foyer>;

@Schema({ _id: false })
export class HistoriqueRattachementFoyer {
  @Prop({ type: String, required: true, enum: ['RATTACHE', 'DETACHE'] })
  action: 'RATTACHE' | 'DETACHE';

  @Prop({ type: Types.ObjectId, default: null })
  eleveId: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, default: null })
  responsableId: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, required: true })
  par: Types.ObjectId;

  @Prop({ type: String, default: null })
  motif: string | null;

  @Prop({ type: Date, default: Date.now })
  le: Date;
}

@Schema({ timestamps: true, collection: 'foyers' })
export class Foyer {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  nomAffichage: string;

  @Prop({ type: [Types.ObjectId], default: [], index: true })
  responsableIds: Types.ObjectId[];

  @Prop({ type: [Types.ObjectId], default: [], index: true })
  eleveIds: Types.ObjectId[];

  @Prop({
    type: String,
    required: true,
    enum: STATUTS_FOYER,
    default: 'ACTIF',
    index: true,
  })
  statut: StatutFoyer;

  @Prop({ type: Types.ObjectId, default: null })
  creeDepuisDossierId: Types.ObjectId | null;

  @Prop({ type: [HistoriqueRattachementFoyer], default: [] })
  historiqueRattachements: HistoriqueRattachementFoyer[];
}

export const FoyerSchema = SchemaFactory.createForClass(Foyer);

FoyerSchema.index({ ecoleId: 1, responsableIds: 1 });
FoyerSchema.index({ ecoleId: 1, eleveIds: 1 });
FoyerSchema.index({ ecoleId: 1, statut: 1, nomAffichage: 1 });
