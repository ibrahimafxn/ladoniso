import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Model, Types } from 'mongoose';

export interface EcoleScope {
  ecoleId: Types.ObjectId;
}

export function requireEcoleId(ecoleId: string | null | undefined): string {
  const normalized = ecoleId?.trim();
  if (!normalized) {
    throw new ForbiddenException('Aucune école associée à ce compte');
  }
  return normalized;
}

export function ecoleObjectId(
  ecoleId: string | null | undefined,
): Types.ObjectId {
  const normalized = requireEcoleId(ecoleId);
  if (!Types.ObjectId.isValid(normalized)) {
    throw new ForbiddenException('École invalide dans la session');
  }
  return new Types.ObjectId(normalized);
}

export function scopedByEcole<T extends Record<string, unknown>>(
  ecoleId: string | null | undefined,
  filter?: T,
): T & EcoleScope {
  return {
    ...(filter ?? {}),
    ecoleId: ecoleObjectId(ecoleId),
  } as T & EcoleScope;
}

export function toObjectId(
  id: string,
  label = 'Ressource',
): Types.ObjectId {
  if (!Types.ObjectId.isValid(id)) {
    throw new NotFoundException(`${label} introuvable`);
  }
  return new Types.ObjectId(id);
}

/**
 * Cloisonnement d'une ressource indexée par son identifiant propre.
 *
 * ── Pourquoi cette primitive existe ─────────────────────────────────────────
 * Le `TenantGuard` ne sait vérifier qu'un `ecoleId` EXPLICITEMENT présent dans
 * la requête (query, body, params). Toute route dont la clé est l'identifiant
 * d'une ressource (`PATCH /emploi-du-temps/:id`, `GET /schools/:id`, …) le
 * traverse donc sans le moindre contrôle : le guard est déclaré sur le
 * contrôleur, il paraît protéger la route, mais il n'a rien à comparer.
 *
 * La protection réelle incombe alors au service — et plusieurs l'avaient
 * oubliée, chacun à sa façon. Centraliser la règle ici évite que chaque module
 * en réimplémente une variante (c'est la divergence entre modules qui a ouvert
 * les fuites cross-tenant).
 *
 * ── Fail-closed ─────────────────────────────────────────────────────────────
 * Un `ecoleId` absent REFUSE l'accès au lieu de sauter la vérification. Un
 * contrôle qui s'évapore quand son entrée manque n'est pas un contrôle : c'est
 * précisément ainsi qu'on ouvre une faille en croyant la fermer.
 */
export async function assertOwnedByEcole<T>(
  model: Model<T>,
  id: string,
  ecoleId: string | null | undefined,
  label = 'Ressource',
): Promise<void> {
  const tenantEcoleId = requireEcoleId(ecoleId);
  const resourceId = toObjectId(id, label);

  const doc = await model.findById(resourceId).select('ecoleId').lean().exec();

  if (!doc) throw new NotFoundException(`${label} introuvable`);

  const proprietaire = (doc as { ecoleId?: unknown }).ecoleId;
  if (!proprietaire || proprietaire.toString() !== tenantEcoleId) {
    throw new ForbiddenException('Accès refusé : école non autorisée');
  }
}
