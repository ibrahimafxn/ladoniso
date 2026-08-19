import type { VerbeCrud } from './journal-acces.schema';

export type { VerbeCrud };

/**
 * Statistiques d'usage d'un établissement sur une période.
 *
 * Type isolé dans son propre fichier : il est produit par `LogsRollupService`
 * et exposé par `LogsService`, et le laisser dans l'un des deux créerait un
 * cycle d'import entre eux.
 */
export interface StatsUsage {
  periode: { from: string | null; to: string | null };
  totaux: {
    evenements: number;
    utilisateursActifs: number;
    connexions: number;
    connexionsEchouees: number;
    echecs: number;
  };
  connexionsParJour: Array<{
    jour: string;
    reussies: number;
    echouees: number;
  }>;
  connexionsParHeure: Array<{ heure: number; count: number }>;
  utilisateurs: Array<{
    userId: string;
    userEmail: string | null;
    roles: string[];
    evenements: number;
    connexions: number;
    derniereActivite: string;
  }>;
  crud: Record<VerbeCrud, number>;
  actions: Array<{ action: string; count: number }>;
  modules: Array<{ module: string; count: number }>;
  echecs: Array<{ action: string; count: number }>;
}
