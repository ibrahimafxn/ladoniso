import type { CreateSchoolPayload } from '../../core/services/admin-api.service';

export interface SchoolPilot {
  label: string;
  parcours: string;
  fiche: CreateSchoolPayload & { logoCatalogue: string; creationKey: string };
}

/** Sources publiques uniquement. Aucun élève, compte, tarif ou effectif fictif. */
export const SCHOOL_PILOTS: readonly SchoolPilot[] = [
  {
    label: 'COSSEF',
    parcours: 'Préscolaire · Fondamental 1 et 2 · Français et anglais',
    fiche: {
      creationKey: '2453b97f-92b4-4c79-8520-9c2eda82b526',
      nom: 'COSSEF — Complexe scolaire bilingue Sékou Fofana',
      pays: 'ML',
      ville: 'Bamako',
      adresse: 'Kalaban-Coro, Bamako',
      telephone: '+22376752429',
      whatsappNumero: '+22376752429',
      adminEmail: 'direction@cossef.com',
      typeEtablissement: 'mixte',
      cycles: ['prescolaire', 'fondamental_1', 'fondamental_2'],
      anneeScolaire: '2026-2027',
      isDemo: true,
      reporterInvitation: true,
      logoCatalogue: 'cossef',
      theme: { preset: 'cossef' },
      allowedThemePresets: ['standard-doniso', 'cossef'],
    },
  },
];
