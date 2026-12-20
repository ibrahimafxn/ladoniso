import type { Types } from 'mongoose';
import { ForbiddenException } from '@nestjs/common';
import type { EleveScopeFields, ScopedCaller } from './eleve-access.service';
import type { SectionAccessService } from '../sections/section-access.service';

// Projection commune aux contrôles sur le dossier et les modules pédagogiques.
export const STUDENT_SCOPE_FIELDS = 'ecoleId sectionId actif parentIds parentIdsRevoques';

/** Une révocation explicite prévaut même sur un rattachement ancien. */
export function parentLinkFilter(id: Types.ObjectId) {
  return { parentIds: id, parentIdsRevoques: { $ne: id } };
}

export function linkedParents<T>(student: {
  parentIds?: T[];
  parentIdsRevoques?: unknown[];
}): T[] {
  const revoked = new Set((student.parentIdsRevoques ?? []).map(String));
  return (student.parentIds ?? []).filter((id) => id != null && !revoked.has(String(id)));
}

/** Vérifie un dossier déjà chargé et borne les lectures pédagogiques à sa classe. */
export async function checkStudentScope(
  student: EleveScopeFields,
  caller: ScopedCaller,
  school: string | undefined,
  access: Pick<SectionAccessService, 'getSectionIdsForUser'>,
  year?: string,
) {
  if (!school) throw new ForbiddenException('Aucune école associée à ce compte');
  if (student.ecoleId.toString() !== school) {
    throw new ForbiddenException('Accès refusé : école non autorisée');
  }
  if (caller.roles.includes('PARENT') &&
      (student.parentIdsRevoques?.some((id) => id.toString() === caller.userId) ||
       !student.parentIds?.some((id) => id.toString() === caller.userId))) {
    throw new ForbiddenException('Accès refusé : élève hors périmètre parent');
  }
  const ids = await access.getSectionIdsForUser(
    caller.userId, caller.roles, school, ...(year === undefined ? [] : [year]),
  );
  if (ids === null) return {};
  if (student.actif === false) {
    throw new ForbiddenException('Élève inactif : accès pédagogique refusé');
  }
  const id = student.sectionId;
  if (!id || !ids.includes(id.toString())) {
    throw new ForbiddenException('Accès refusé : élève hors de votre périmètre de section');
  }
  return { sectionId: id };
}
