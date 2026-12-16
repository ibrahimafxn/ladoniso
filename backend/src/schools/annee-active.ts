import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { Model } from 'mongoose';
import type { School, SchoolDocument } from './school.schema';

export function anneeActive(
  school: Pick<School, 'anneeScolaireActive' | 'anneesScolaires'>,
) {
  const configured =
    school.anneeScolaireActive ||
    school.anneesScolaires?.find((a) => a.statut === 'active')?.code;
  if (configured) return configured;
  const now = new Date();
  const debut = now.getFullYear() - (now.getMonth() < 8 ? 1 : 0);
  return `${debut}-${debut + 1}`;
}

export async function contexteScolaire(
  model: Model<SchoolDocument>,
  ecoleId: string,
) {
  const school = await model
    .findById(ecoleId)
    .select('anneeScolaireActive anneesScolaires typeEtablissement')
    .lean()
    .exec();
  if (!school) throw new NotFoundException('Établissement introuvable');
  return { active: anneeActive(school), type: school.typeEtablissement };
}

export function verifierAnneeInscription(annee: string, active: string) {
  if (annee !== active)
    throw new BadRequestException({
      code: 'ANNEE_SCOLAIRE_INACTIVE',
      anneeActive: active,
      message: `L’inscription pour ${annee} est indisponible. L’année active de l’école est ${active}.`,
    });
}
