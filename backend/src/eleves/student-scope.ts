import type { Model, Types } from 'mongoose';
import type { EleveDocument } from './eleve.schema';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { SectionAccessService } from '../sections/section-access.service';

/** Sous-ensemble d'un élève suffisant pour le contrôle de périmètre. */
export interface EleveScopeFields {
  ecoleId: Types.ObjectId;
  sectionId?: Types.ObjectId | null;
  actif?: boolean;
  parentIdsRevoques?: Types.ObjectId[];
  parentIds?: Types.ObjectId[];
}

export interface ScopedCaller {
  userId: string;
  roles: string[];
}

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

/** null laisse le filtre école seul en vigueur. Une liste vide refuse toute classe. */
export function assertStudentSection(
  sectionId: Types.ObjectId | null | undefined,
  allowedIds: readonly string[] | null,
) {
  if (allowedIds === null) return {};
  if (!sectionId || !allowedIds.includes(sectionId.toString())) {
    throw new ForbiddenException('Accès refusé : élève hors de votre périmètre de section');
  }
  return { sectionId };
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
  return assertStudentSection(student.sectionId, ids);
}

/**
 * Charge uniquement les champs d’autorisation, sans mettre en cache une décision.
 * La classe réelle sert au dossier. Le filtre de lecture reste vide pour les archives
 * accessibles aux parents et à la direction.
 */
export async function loadStudentScope(
  students: Model<EleveDocument>,
  access: Pick<SectionAccessService, 'getSectionIdsForUser'>,
  studentId: string,
  school: string,
  caller: ScopedCaller,
  year?: string,
) {
  const student = await students.findById(studentId).select(STUDENT_SCOPE_FIELDS).lean().exec();
  if (!student) throw new NotFoundException('Élève introuvable');
  const filter = await checkStudentScope(student, caller, school, access, year);
  return { sectionId: student.sectionId?.toString() ?? null, filter };
}
