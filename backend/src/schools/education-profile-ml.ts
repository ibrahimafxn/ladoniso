import { BadRequestException } from '@nestjs/common';
import { NiveauSection } from '../sections/section.schema';

export const ML_EDUCATION_PROFILE_VERSION = 'ML-2026.1';

export const ML_CYCLES = [
  'prescolaire',
  'fondamental_1',
  'fondamental_2',
  'secondaire_general',
  'secondaire_technique',
  'formation_professionnelle',
] as const;
export type MlCycle = (typeof ML_CYCLES)[number];

export const ML_NIVEAUX_PAR_CYCLE: Record<MlCycle, NiveauSection[]> = {
  prescolaire: [
    NiveauSection.ML_PRESC_PS,
    NiveauSection.ML_PRESC_MS,
    NiveauSection.ML_PRESC_GS,
  ],
  fondamental_1: [
    NiveauSection.ML_FOND1_1A,
    NiveauSection.ML_FOND1_2A,
    NiveauSection.ML_FOND1_3A,
    NiveauSection.ML_FOND1_4A,
    NiveauSection.ML_FOND1_5A,
    NiveauSection.ML_FOND1_6A,
  ],
  fondamental_2: [
    NiveauSection.ML_FOND2_7A,
    NiveauSection.ML_FOND2_8A,
    NiveauSection.ML_FOND2_9A,
  ],
  secondaire_general: [
    NiveauSection.ML_LYCEE_10,
    NiveauSection.ML_LYCEE_11,
    NiveauSection.ML_LYCEE_12,
  ],
  secondaire_technique: [
    NiveauSection.ML_TECH_STI,
    NiveauSection.ML_TECH_STG_TE,
  ],
  formation_professionnelle: [],
};

export function mlCycleDeNiveau(niveau: NiveauSection): MlCycle | null {
  return ML_CYCLES.find((cycle) =>
    ML_NIVEAUX_PAR_CYCLE[cycle].includes(niveau),
  ) ?? null;
}

export function validerReferentielMl(
  cycles: readonly string[],
  niveaux: readonly NiveauSection[],
): void {
  if (!cycles.length)
    throw new BadRequestException('Sélectionnez au moins un cycle Mali.');
  if (cycles.some((cycle) => !ML_CYCLES.includes(cycle as MlCycle)))
    throw new BadRequestException(
      'Cycle malien inconnu ou incompatible avec le profil ML.',
    );
  for (const niveau of niveaux) {
    const cycle = mlCycleDeNiveau(niveau);
    if (!cycle || !cycles.includes(cycle))
      throw new BadRequestException(
        `Niveau malien hors des cycles sélectionnés : ${niveau}.`,
      );
  }
  if (cycles.includes('formation_professionnelle'))
    throw new BadRequestException(
      'Les parcours CAP/BT Mali doivent être validés avant activation.',
    );
}
