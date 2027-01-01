import { BadRequestException } from '@nestjs/common';
import { isISO8601 } from 'class-validator';
import { Types } from 'mongoose';
import { AuditCategorie } from './journal-acces.schema';
import { actionFilter } from './audit-actions';

export interface JournalFilters {
  action?: string;
  userId?: string;
  categorie?: string;
  module?: string;
  success?: boolean;
  from?: Date;
  to?: Date;
}

function bound(raw: unknown, end: boolean) {
  if (raw === undefined || raw === '') return undefined;
  if (
    typeof raw !== 'string' ||
    !isISO8601(raw, { strict: true }) ||
    !/^\d{4}-\d{2}-\d{2}(?:T.+(?:Z|[+-]\d{2}:\d{2}))?$/.test(raw)
  ) {
    throw new BadRequestException('Date du journal invalide.');
  }
  const date = new Date(
    raw.length === 10 && end ? raw + 'T23:59:59.999Z' : raw,
  );
  if (!Number.isFinite(date.getTime()))
    throw new BadRequestException('Date du journal invalide.');
  return date;
}

export function journalPeriod(from?: string, to?: string) {
  const start = bound(from, false);
  const end = bound(to, true);
  if (start && end && start > end)
    throw new BadRequestException('Période inversée.');
  return { from: start, to: end };
}

export function journalFilters(query: Record<string, string>): JournalFilters {
  const { action, userId, categorie, module, success, from, to } = query;
  for (const value of [action, userId, categorie, module, success]) {
    if (
      value !== undefined &&
      (typeof value !== 'string' || value.length > 256)
    ) {
      throw new BadRequestException('Filtre du journal invalide.');
    }
  }
  if (
    categorie &&
    !Object.values(AuditCategorie).includes(categorie as AuditCategorie)
  )
    throw new BadRequestException('Catégorie invalide.');
  if (success && success !== 'false' && success !== 'true')
    throw new BadRequestException('Résultat invalide.');
  return {
    action,
    userId,
    categorie,
    module,
    success: success ? success === 'true' : undefined,
    ...journalPeriod(from, to),
  };
}

export function schoolJournalFilter(
  ecoleId: string,
  filters: JournalFilters,
): Record<string, unknown> {
  const { action, userId, categorie, module, success, from, to } = filters;
  return {
    ecoleId: new Types.ObjectId(ecoleId),
    ...(action ? actionFilter(action) : {}),
    ...(userId ? { userId } : {}),
    ...(categorie ? { categorie } : {}),
    ...(module ? { module } : {}),
    ...(success !== undefined ? { success } : {}),
    ...(from || to
      ? {
          timestamp: {
            ...(from ? { $gte: from } : {}),
            ...(to ? { $lte: to } : {}),
          },
        }
      : {}),
  };
}

// Une cellule par valeur, y compris si un libellé ressemble à une formule de tableur.
export function csvCell(value: unknown): string {
  const text = String(value ?? '').replace(/[\r\n\t]/g, ' ');
  const safe = /^\s*[=+@-]/.test(text) ? "'" + text : text;
  return '"' + safe.replace(/"/g, '""') + '"';
}
