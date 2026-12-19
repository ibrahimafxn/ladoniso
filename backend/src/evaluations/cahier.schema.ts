import { Schema, Types } from 'mongoose';
export interface Lecon {
  ecoleId: Types.ObjectId;
  sectionId: Types.ObjectId;
  auteur: Types.ObjectId;
  date: string;
  matiere: string;
  titre: string;
  objectif: string;
  contenu: string;
  devoir: string;
  echeance: string;
  support: string;
}
export interface Copie {
  ecoleId: Types.ObjectId;
  leconId: Types.ObjectId;
  eleveId: Types.ObjectId;
  reponse: string;
  remise: Date;
  correction: string;
  corrigePar?: Types.ObjectId;
}
const ref = { type: Schema.Types.ObjectId, required: true };
export const LeconSchema = new Schema<Lecon>(
  {
    ecoleId: ref,
    sectionId: ref,
    auteur: ref,
    date: { type: String, required: true },
    matiere: String,
    titre: String,
    objectif: String,
    contenu: String,
    devoir: String,
    echeance: String,
    support: String,
  },
  { timestamps: true },
);
LeconSchema.index({ ecoleId: 1, sectionId: 1, date: -1 });
export const CopieSchema = new Schema<Copie>(
  {
    ecoleId: ref,
    leconId: ref,
    eleveId: ref,
    reponse: String,
    remise: Date,
    correction: { type: String, default: '' },
    corrigePar: Schema.Types.ObjectId,
  },
  { timestamps: true },
);
CopieSchema.index({ ecoleId: 1, leconId: 1, eleveId: 1 }, { unique: true });
