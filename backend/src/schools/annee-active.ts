import { currentSchoolYear } from '../common/school-year';
import { effectiveCycles } from './country-profile';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { Model } from 'mongoose';
import type { School, SchoolDocument } from './school.schema';

export function anneeActive(
  school: Pick<School, 'anneeScolaireActive' | 'anneesScolaires'>,
) {
  const configured =
    school.anneeScolaireActive?.trim() ||
    school.anneesScolaires?.find((a) => a.statut === 'active')?.code;
  return configured || currentSchoolYear();
}

export async function contexteScolaire(
  model: Model<SchoolDocument>,
  ecoleId: string,
) {
  const school = await model
    .findById(ecoleId)
    .select('anneeScolaireActive anneesScolaires typeEtablissement cycles cpEnDeuxAns pays')
    .lean()
    .exec();
  if (!school) throw new NotFoundException('Établissement introuvable');
  const pays = (school.pays ?? 'CI').trim().toUpperCase();
  return {
    active: anneeActive(school),
    type: school.typeEtablissement,
    cycles: pays === 'ML'
      ? (school.cycles?.length
          ? school.cycles
          : ['fondamental_1', 'fondamental_2'])
      : effectiveCycles(school),
    cpEnDeuxAns: school.cpEnDeuxAns,
    pays,
  };
}

export function verifierAnneeInscription(annee: string, active: string) {
  if (annee !== active)
    throw new BadRequestException({
      code: 'ANNEE_SCOLAIRE_INACTIVE',
      anneeActive: active,
      message: `L’inscription pour ${annee} est indisponible. L’année active de l’école est ${active}.`,
    });
}
