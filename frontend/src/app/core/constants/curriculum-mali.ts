import type { NiveauSection } from '../services/sections-api.service';
import * as curriculumMlJson from '../../../assets/data/doniso_mali_curriculum.json';

interface MaliSubject {
  code: string;
  name: string;
  isRequired: boolean;
  isRegionalChoice?: boolean;
  evaluationType: string;
  weeklyHours?: number;
  coefficient?: number;
}

interface MaliDomain {
  code: string;
  name: string;
  order: number;
  subjects: MaliSubject[];
}

interface MaliLevel {
  code: string;
  name: string;
  shortName: string;
  order: number;
  age?: number;
  subCycle: string;
  domains: MaliDomain[];
  curriculumNote?: string;
}

interface MaliCurriculum {
  metadata: {
    countryCode: string;
    countryName: string;
    educationSystem: string;
    version: string;
    description: string;
    validationStatus: string;
    supportedNationalLanguages: Array<{ code: string; name: string }>;
  };
  cycles: Array<{
    code: string;
    name: string;
    shortName: string;
    order: number;
    ageRange: string;
    diplomas?: string[];
    levels: MaliLevel[];
  }>;
}

const curriculum: MaliCurriculum =
  (curriculumMlJson as { default?: MaliCurriculum }).default ?? curriculumMlJson;

export const CURRICULUM_ML = {
  ...curriculum,
  cycles: curriculum.cycles.map(cycle => ({
    ...cycle,
    levels: cycle.levels.map(level => ({ ...level, code: level.code as NiveauSection })),
  })),
};
