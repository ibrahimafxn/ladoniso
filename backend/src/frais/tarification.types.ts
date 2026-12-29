import { CATEGORIES_SCOLARITE, NIVEAUX_INSCRIPTION } from '../common/niveaux-scolaires';
import { ML_NIVEAUX_PAR_CYCLE } from '../schools/education-profile-ml';
import type { NiveauSection } from '../sections/section.schema';

const niveauxMali = Object.values(ML_NIVEAUX_PAR_CYCLE).flat()
  .filter((code): code is Extract<NiveauSection, `ML_${string}`> => code.startsWith('ML_'));
export const NIVEAUX_TARIFAIRES = [...NIVEAUX_INSCRIPTION, ...niveauxMali] as const;
export type NiveauTarifaire = `${(typeof NIVEAUX_TARIFAIRES)[number]}`;

export const PLANS_PAIEMENT = ['MENSUEL', 'TRIMESTRIEL', 'ANNUEL'] as const;
export type PlanPaiement = (typeof PLANS_PAIEMENT)[number];

export const CATEGORIES_TARIFAIRES = CATEGORIES_SCOLARITE;
export type CategorieTarifaire = (typeof CATEGORIES_TARIFAIRES)[number];

export const FORMULES_TARIFAIRES = [
  'BEBE_MOINS_12_MOIS_SANS_CANTINE',
  'BEBE_12_MOIS_PLUS_AVEC_CANTINE',
  'DEMI_JOURNEE_SANS_CANTINE',
  'JOURNEE_COMPLETE_CANTINE',
] as const;
export type FormuleTarifaire = (typeof FORMULES_TARIFAIRES)[number];

export const TYPES_DEMANDE_FINANCIERS = [
  'INSCRIPTION',
  'REINSCRIPTION',
] as const;
export type TypeDemandeFinancier = (typeof TYPES_DEMANDE_FINANCIERS)[number];

export const MOYENS_PAIEMENT_FINANCIERS = [
  'ESPECES',
  'MOBILE_MONEY',
  'ORANGE_MONEY',
  'MTN_MONEY',
  'WAVE',
  'VIREMENT',
  'CHEQUE',
  'CINETPAY',
  'PAYDUNYA',
] as const;
export type MoyenPaiementFinancier =
  (typeof MOYENS_PAIEMENT_FINANCIERS)[number];

export const SOURCES_FRAIS = [
  'MANUEL',
  'ENGAGEMENT_FINANCIER',
  'PENALITE_POINTAGE',
  'IMPORT',
  'DOSSIER_ACCEPTATION',
] as const;
export type SourceFrais = (typeof SOURCES_FRAIS)[number];

export const STATUTS_GRILLE_TARIFAIRE = [
  'BROUILLON',
  'PUBLIEE',
  'ARCHIVEE',
] as const;
export type StatutGrilleTarifaire = (typeof STATUTS_GRILLE_TARIFAIRE)[number];

export const STATUTS_ENGAGEMENT_FINANCIER = [
  'BROUILLON',
  'SIGNE',
  'GENERE',
  'ANNULE',
] as const;
export type StatutEngagementFinancier =
  (typeof STATUTS_ENGAGEMENT_FINANCIER)[number];

export const STATUTS_FOYER = ['ACTIF', 'A_VERIFIER', 'ARCHIVE'] as const;
export type StatutFoyer = (typeof STATUTS_FOYER)[number];

// Compatibilité des intégrations historiques.
export const NIVEAUX_LADONISO = NIVEAUX_INSCRIPTION;
export type NiveauLadoniso = NiveauTarifaire;

export interface EcheanceTarifaire {
  code: string;
  libelle: string;
  montant: number;
  dateLimite: string;
  periodeDebut?: string | null;
  periodeFin?: string | null;
}

export interface RemiseTarifaireCalculee {
  type: 'FRATRIE';
  montant: number;
  justification: string;
}

export interface LigneEcheancierCalculee {
  code: string;
  typeFrais: 'INSCRIPTION' | 'MENSUALITE' | 'PENALITE' | 'AUTRE';
  libelle: string;
  montantBrut: number;
  remises: RemiseTarifaireCalculee[];
  montantNet: number;
  dateEcheance: Date | null;
  periodeDebut: Date | null;
  periodeFin: Date | null;
}
