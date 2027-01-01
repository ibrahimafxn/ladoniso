import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type SectionDocument = HydratedDocument<Section>;

/**
 * Séries du lycée (1ère / Tle uniquement). Voir programmes-ci.const.ts
 * pour le détail des matières et coefficients par série.
 */
export enum SerieLycee {
  A1 = 'A1',
  A2 = 'A2',
  C = 'C',
  D = 'D',
  E = 'E',
  TI = 'TI',
  TG = 'TG',
  PRO_COMPTA = 'PRO_COMPTA',
  PRO_COMMERCE = 'PRO_COMMERCE',
  PRO_SECRETARIAT = 'PRO_SECRETARIAT',
  PRO_INDUSTRIEL = 'PRO_INDUSTRIEL',
}

/**
 * Niveaux scolaires du système éducatif ivoirien (MENA-CI).
 * Couvre préscolaire → secondaire général. Utilisé par les écoles
 * multi-cycles (très fréquentes en CI : groupes scolaires privés).
 */
export enum NiveauSection {
  // ── Préscolaire / Maternelle ───────────────────────────────────────────
  NIDO = 'NIDO', // Crèche, 2-18 mois
  NIDO_PLUS = 'NIDO+', // Crèche, 18-24 mois
  TPS = 'TPS', // Toute Petite Section (2-3 ans)
  PS = 'PS', // Petite Section (3-4 ans)
  MS = 'MS', // Moyenne Section (4-5 ans)
  GS = 'GS', // Grande Section (5-6 ans)

  // ── Primaire (6 niveaux — CP1→CM2) ─────────────────────────────────────
  CP = 'CP', // Cours Préparatoire (écoles hors découpage CP1/CP2)
  CP1 = 'CP1', // Cours Préparatoire 1 (6-7 ans)
  CP2 = 'CP2', // Cours Préparatoire 2 (7-8 ans)
  CE1 = 'CE1', // Cours Élémentaire 1 (8-9 ans)
  CE2 = 'CE2', // Cours Élémentaire 2 (9-10 ans)
  CM1 = 'CM1', // Cours Moyen 1 (10-11 ans)
  CM2 = 'CM2', // Cours Moyen 2 — examen CEPE (11-12 ans)

  // ── Collège (4 niveaux — 6e→3e) ────────────────────────────────────────
  SIXIEME = '6e', // (12-13 ans)
  CINQUIEME = '5e', // (13-14 ans)
  QUATRIEME = '4e', // (14-15 ans)
  TROISIEME = '3e', // Examen BEPC (15-16 ans)

  // ── Lycée (3 niveaux — 2nde→Tle) ───────────────────────────────────────
  SECONDE = '2nde', // (16-17 ans)
  PREMIERE = '1ere', // (17-18 ans)
  TERMINALE = 'Tle', // Examen BAC (18-19 ans)

  // ── Mali — niveaux génériques à activer par profil ML ──
  ML_PREMIERE_ANNEE = '1re année',
  ML_DEUXIEME_ANNEE = '2e année',
  ML_TROISIEME_ANNEE = '3e année',
  ML_QUATRIEME_ANNEE = '4e année',
  ML_CINQUIEME_ANNEE = '5e année',
  ML_SIXIEME_ANNEE = '6e année',
  ML_SEPTIEME_ANNEE = '7e année',
  ML_HUITIEME_ANNEE = '8e année',
  ML_NEUVIEME_ANNEE = '9e année',
  ML_DIXIEME_ANNEE = '10e année',
  ML_ONZIEME_ANNEE = '11e année',
  ML_DOZIEME_ANNEE = '12e année',

  // Codes canoniques Mali (JSON curriculum)
  ML_PRESC_PS = 'ML_PRESC_PS',
  ML_PRESC_MS = 'ML_PRESC_MS',
  ML_PRESC_GS = 'ML_PRESC_GS',
  ML_FOND1_1A = 'ML_FOND1_1A',
  ML_FOND1_2A = 'ML_FOND1_2A',
  ML_FOND1_3A = 'ML_FOND1_3A',
  ML_FOND1_4A = 'ML_FOND1_4A',
  ML_FOND1_5A = 'ML_FOND1_5A',
  ML_FOND1_6A = 'ML_FOND1_6A',
  ML_FOND2_7A = 'ML_FOND2_7A',
  ML_FOND2_8A = 'ML_FOND2_8A',
  ML_FOND2_9A = 'ML_FOND2_9A',
  ML_LYCEE_10 = 'ML_LYCEE_10',
  ML_LYCEE_11 = 'ML_LYCEE_11',
  ML_LYCEE_12 = 'ML_LYCEE_12',
  ML_TECH_STI = 'ML_TECH_STI',
  ML_TECH_STG_TE = 'ML_TECH_STG_TE',
}

/** Cycle scolaire — utile pour les regroupements UI et les statistiques MENA-CI. */
export enum CycleScolaire {
  MATERNELLE = 'maternelle',
  PRIMAIRE = 'primaire',
  COLLEGE = 'college',
  LYCEE = 'lycee',
}

/** Mapping niveau → cycle. Source unique de vérité pour la classification. */
export const NIVEAU_TO_CYCLE: Record<NiveauSection, CycleScolaire> = {
  [NiveauSection.NIDO]: CycleScolaire.MATERNELLE,
  [NiveauSection.NIDO_PLUS]: CycleScolaire.MATERNELLE,
  [NiveauSection.TPS]: CycleScolaire.MATERNELLE,
  [NiveauSection.PS]: CycleScolaire.MATERNELLE,
  [NiveauSection.MS]: CycleScolaire.MATERNELLE,
  [NiveauSection.GS]: CycleScolaire.MATERNELLE,
  [NiveauSection.CP]: CycleScolaire.PRIMAIRE,
  [NiveauSection.CP1]: CycleScolaire.PRIMAIRE,
  [NiveauSection.CP2]: CycleScolaire.PRIMAIRE,
  [NiveauSection.CE1]: CycleScolaire.PRIMAIRE,
  [NiveauSection.CE2]: CycleScolaire.PRIMAIRE,
  [NiveauSection.CM1]: CycleScolaire.PRIMAIRE,
  [NiveauSection.CM2]: CycleScolaire.PRIMAIRE,
  [NiveauSection.SIXIEME]: CycleScolaire.COLLEGE,
  [NiveauSection.CINQUIEME]: CycleScolaire.COLLEGE,
  [NiveauSection.QUATRIEME]: CycleScolaire.COLLEGE,
  [NiveauSection.TROISIEME]: CycleScolaire.COLLEGE,
  [NiveauSection.SECONDE]: CycleScolaire.LYCEE,
  [NiveauSection.PREMIERE]: CycleScolaire.LYCEE,
  [NiveauSection.TERMINALE]: CycleScolaire.LYCEE,
  [NiveauSection.ML_PREMIERE_ANNEE]: CycleScolaire.PRIMAIRE,
  [NiveauSection.ML_DEUXIEME_ANNEE]: CycleScolaire.PRIMAIRE,
  [NiveauSection.ML_TROISIEME_ANNEE]: CycleScolaire.PRIMAIRE,
  [NiveauSection.ML_QUATRIEME_ANNEE]: CycleScolaire.PRIMAIRE,
  [NiveauSection.ML_CINQUIEME_ANNEE]: CycleScolaire.PRIMAIRE,
  [NiveauSection.ML_SIXIEME_ANNEE]: CycleScolaire.PRIMAIRE,
  [NiveauSection.ML_SEPTIEME_ANNEE]: CycleScolaire.COLLEGE,
  [NiveauSection.ML_HUITIEME_ANNEE]: CycleScolaire.COLLEGE,
  [NiveauSection.ML_NEUVIEME_ANNEE]: CycleScolaire.COLLEGE,
  [NiveauSection.ML_DIXIEME_ANNEE]: CycleScolaire.LYCEE,
  [NiveauSection.ML_ONZIEME_ANNEE]: CycleScolaire.LYCEE,
  [NiveauSection.ML_DOZIEME_ANNEE]: CycleScolaire.LYCEE,
  [NiveauSection.ML_PRESC_PS]: CycleScolaire.MATERNELLE,
  [NiveauSection.ML_PRESC_MS]: CycleScolaire.MATERNELLE,
  [NiveauSection.ML_PRESC_GS]: CycleScolaire.MATERNELLE,
  [NiveauSection.ML_FOND1_1A]: CycleScolaire.PRIMAIRE,
  [NiveauSection.ML_FOND1_2A]: CycleScolaire.PRIMAIRE,
  [NiveauSection.ML_FOND1_3A]: CycleScolaire.PRIMAIRE,
  [NiveauSection.ML_FOND1_4A]: CycleScolaire.PRIMAIRE,
  [NiveauSection.ML_FOND1_5A]: CycleScolaire.PRIMAIRE,
  [NiveauSection.ML_FOND1_6A]: CycleScolaire.PRIMAIRE,
  [NiveauSection.ML_FOND2_7A]: CycleScolaire.COLLEGE,
  [NiveauSection.ML_FOND2_8A]: CycleScolaire.COLLEGE,
  [NiveauSection.ML_FOND2_9A]: CycleScolaire.COLLEGE,
  [NiveauSection.ML_LYCEE_10]: CycleScolaire.LYCEE,
  [NiveauSection.ML_LYCEE_11]: CycleScolaire.LYCEE,
  [NiveauSection.ML_LYCEE_12]: CycleScolaire.LYCEE,
  [NiveauSection.ML_TECH_STI]: CycleScolaire.LYCEE,
  [NiveauSection.ML_TECH_STG_TE]: CycleScolaire.LYCEE,
};

@Schema({ timestamps: true })
export class Section {
  @Prop({ type: Types.ObjectId, default: null })
  localId?: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  ecoleId: Types.ObjectId;

  @Prop({ required: true })
  nom: string; // ex: "PS A", "MS Baobab"

  @Prop({ type: String, required: true, enum: NiveauSection })
  niveau: NiveauSection;

  /**
   * Série du lycée — uniquement pour 1ère et Tle. `null` ou absent sinon.
   * Une « classe » côté CI = (niveau, série), ex: "Tle C", "1ère A2".
   */
  @Prop({ type: String, enum: SerieLycee, default: null })
  serie?: SerieLycee | null;

  @Prop({ type: Types.ObjectId, default: null })
  enseignantId: Types.ObjectId | null;

  @Prop({ min: 1, max: 80, default: 25 })
  capacite: number;

  @Prop({ required: true })
  anneeScol: string; // "2025-2026"

  @Prop({ default: true })
  active: boolean;

  @Prop({ type: Boolean, default: false })
  bulletinNotesPrimaire?: boolean;

  @Prop({ type: Number, default: 0 })
  affectationVersion: number;
}

export const SectionSchema = SchemaFactory.createForClass(Section);
SectionSchema.index({ ecoleId: 1, enseignantId: 1, anneeScol: 1, active: 1 });
SectionSchema.index({ ecoleId: 1, anneeScol: 1 });
SectionSchema.index({ ecoleId: 1, anneeScol: 1, active: 1 });
SectionSchema.index({ ecoleId: 1, nom: 1, anneeScol: 1 }, { unique: true });
SectionSchema.index({ ecoleId: 1, niveau: 1, serie: 1, anneeScol: 1 });
