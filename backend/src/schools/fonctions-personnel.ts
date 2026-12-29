import { BadRequestException } from '@nestjs/common';
import type { Model } from 'mongoose';
import { Role } from '../common/enums/roles.enum';
import { rolesNonAttribuables } from '../common/roles-policy';
import type { SchoolDocument } from './school.schema';

export interface FonctionPersonnel {
  code: string;
  libelle: string;
  groupe: string;
}

// Les fonctions décrivent un poste. Elles ne sont jamais des permissions JWT.
export async function verifierFonctionPersonnel(
  schools: Model<SchoolDocument> | undefined,
  ecoleId: string | null,
  roles: Role[],
  code: string,
) {
  if (!schools || !ecoleId || !roles.length || roles.includes(Role.PARENT) ||
      rolesNonAttribuables(roles, false).length ||
      !await schools.exists({ _id: ecoleId, 'fonctionsPersonnel.code': code })) {
    throw new BadRequestException('Fonction indisponible pour ce compte ou cet établissement.');
  }
}
