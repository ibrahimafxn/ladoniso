import { CycleScolaire } from '../sections/section.schema';
import type { TypeEtablissement } from './school.schema';

export const CI_PROFILE_VERSION = 'CI-2026.1';
export function cyclesForSchool(type: TypeEtablissement): CycleScolaire[] {
  switch (type) {
    case 'prescolaire':
    case 'maternelle':
      return [CycleScolaire.MATERNELLE];
    case 'maternelle_primaire':
      return [CycleScolaire.MATERNELLE, CycleScolaire.PRIMAIRE];
    case 'primaire':
      return [CycleScolaire.PRIMAIRE];
    case 'college':
      return [CycleScolaire.COLLEGE];
    case 'lycee':
      return [CycleScolaire.LYCEE];
    case 'mixte':
      return Object.values(CycleScolaire);
  }
}
