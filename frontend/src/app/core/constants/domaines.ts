export interface DomaineOption {
  value: string;
  label: string;
  color: string;
}

// Domaines du programme officiel MENA Côte d'Ivoire — Éducation Préscolaire
export const DOMAINES_MATERNELLE: DomaineOption[] = [
  {
    value: 'Développement personnel et social',
    label: 'Développement personnel et social',
    color: '#f97316',
  },
  { value: 'Communication et Langage', label: 'Communication et Langage', color: '#4f46e5' },
  {
    value: 'Éveil mathématique et logique',
    label: 'Éveil mathématique et logique',
    color: '#f59e0b',
  },
  {
    value: "Découverte de l'environnement",
    label: "Découverte de l'environnement",
    color: '#10b981',
  },
  {
    value: 'Éducation physique et motricité',
    label: 'Éducation physique et motricité',
    color: '#0891b2',
  },
  {
    value: 'Expression et création artistiques',
    label: 'Expression et création artistiques',
    color: '#7c3aed',
  },
];

// Programme officiel MENA CI — Primaire (CP1 → CM2)
export const DOMAINES_PRIMAIRE: DomaineOption[] = [
  { value: 'Français', label: 'Français', color: '#4f46e5' },
  { value: 'Mathématiques', label: 'Mathématiques', color: '#f59e0b' },
  { value: 'Sciences et Technologie', label: 'Sciences et Technologie', color: '#10b981' },
  { value: 'Histoire-Géographie', label: 'Histoire-Géographie', color: '#0891b2' },
  { value: 'EDHC', label: 'EDHC', color: '#f97316' },
  { value: 'EPS', label: 'Éducation physique et sportive (EPS)', color: '#0d9488' },
  { value: 'AEC', label: "Activités d'expression et de création (AEC)", color: '#7c3aed' },
];

// Programme MENA CI — Collège (6e → 3e)
export const DOMAINES_COLLEGE: DomaineOption[] = [
  { value: 'Français', label: 'Français', color: '#4f46e5' },
  { value: 'Mathématiques', label: 'Mathématiques', color: '#f59e0b' },
  {
    value: 'Sciences de la vie et de la Terre',
    label: 'Sciences de la vie et de la Terre',
    color: '#10b981',
  },
  { value: 'Physique-Chimie', label: 'Physique-Chimie', color: '#06b6d4' },
  { value: 'Histoire-Géographie', label: 'Histoire-Géographie', color: '#0891b2' },
  { value: 'Éducation civique et morale', label: 'Éducation civique et morale', color: '#f97316' },
  { value: 'Anglais', label: 'Anglais', color: '#dc2626' },
  { value: 'Espagnol / Allemand', label: 'Espagnol / Allemand', color: '#b91c1c' },
  {
    value: 'Éducation physique et sportive',
    label: 'Éducation physique et sportive',
    color: '#0d9488',
  },
  { value: 'Arts plastiques', label: 'Arts plastiques', color: '#7c3aed' },
  { value: 'Éducation musicale', label: 'Éducation musicale', color: '#a855f7' },
  { value: 'Technologie', label: 'Technologie', color: '#64748b' },
];

// Programme MENA CI — Lycée (2nde → Tle)
export const DOMAINES_LYCEE: DomaineOption[] = [
  { value: 'Français / Philosophie', label: 'Français / Philosophie', color: '#4f46e5' },
  { value: 'Mathématiques', label: 'Mathématiques', color: '#f59e0b' },
  {
    value: 'Sciences de la vie et de la Terre',
    label: 'Sciences de la vie et de la Terre',
    color: '#10b981',
  },
  { value: 'Physique-Chimie', label: 'Physique-Chimie', color: '#06b6d4' },
  { value: 'Histoire-Géographie', label: 'Histoire-Géographie', color: '#0891b2' },
  { value: 'Anglais', label: 'Anglais', color: '#dc2626' },
  { value: 'Espagnol / Allemand', label: 'Espagnol / Allemand', color: '#b91c1c' },
  { value: 'Économie', label: 'Économie', color: '#0d9488' },
  { value: 'Comptabilité', label: 'Comptabilité', color: '#15803d' },
  { value: 'Informatique', label: 'Informatique', color: '#64748b' },
  {
    value: 'Éducation physique et sportive',
    label: 'Éducation physique et sportive',
    color: '#16a34a',
  },
  { value: 'Arts plastiques', label: 'Arts plastiques', color: '#7c3aed' },
];

import type { CycleScolaire } from '../services/sections-api.service';

export const DOMAINES_PAR_CYCLE: Record<CycleScolaire, DomaineOption[]> = {
  maternelle: DOMAINES_MATERNELLE,
  primaire: DOMAINES_PRIMAIRE,
  college: DOMAINES_COLLEGE,
  lycee: DOMAINES_LYCEE,
};
