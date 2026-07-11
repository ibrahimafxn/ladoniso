import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { createHash } from 'crypto';
import {
  JournalAcces,
  JournalAccesDocument,
  ActionLog,
  categorieOf,
  GENESIS_HASH,
} from './journal-acces.schema';
import { AdminAudit, AdminAuditDocument } from '../admin/admin-audit.schema';

export interface AuditContext {
  userId: string;
  userEmail?: string;
  ecoleId: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  impersonated?: boolean;
  impersonationSessionId?: string | null;
  impersonatedByUserId?: string | null;
  impersonatedByEmail?: string | null;
  impersonatedByRoles?: string[];
}

export interface AuditContextFull {
  userId: string;
  userEmail?: string;
  ecoleId: string;
  resourceId?: string;
  details?: string;
  ipAddress?: string;
  userAgent?: string;
  impersonated?: boolean;
  impersonationSessionId?: string | null;
  impersonatedByUserId?: string | null;
  impersonatedByEmail?: string | null;
  impersonatedByRoles?: string[];
}

@Injectable()
export class LogsService {
  constructor(
    @InjectModel(JournalAcces.name)
    private journalModel: Model<JournalAccesDocument>,
    @InjectModel(AdminAudit.name)
    private adminAuditModel: Model<AdminAuditDocument>,
  ) {}

  async log(
    action: ActionLog,
    ressource: string,
    ctx: AuditContext,
  ): Promise<void> {
    let ecoleObjectId: Types.ObjectId;
    try {
      ecoleObjectId = new Types.ObjectId(ctx.ecoleId);
    } catch {
      return;
    }
    const timestamp = new Date();
    const prevHash = await this.getLastHash(ecoleObjectId);
    const categorie = categorieOf(action);
    const currentHash = LogsService.computeHash(prevHash, {
      action,
      ressource,
      userId: ctx.userId,
      ecoleId: ecoleObjectId.toString(),
      timestamp,
      resourceId: null,
      details: null,
      impersonationSessionId: ctx.impersonationSessionId ?? null,
      impersonatedByUserId: ctx.impersonatedByUserId ?? null,
      impersonatedByEmail: ctx.impersonatedByEmail ?? null,
    });
    await this.journalModel.create({
      ecoleId: ecoleObjectId,
      userId: ctx.userId,
      userEmail: ctx.userEmail ?? null,
      action,
      ressource,
      ipAddress: ctx.ipAddress ?? null,
      userAgent: ctx.userAgent ?? null,
      impersonated: ctx.impersonated ?? false,
      impersonationSessionId: ctx.impersonationSessionId ?? null,
      impersonatedByUserId: ctx.impersonatedByUserId ?? null,
      impersonatedByEmail: ctx.impersonatedByEmail ?? null,
      impersonatedByRoles: ctx.impersonatedByRoles ?? [],
      alerteGeneree: false,
      timestamp,
      categorie,
      prevHash,
      currentHash,
    });
  }

  async logAudit(
    action: ActionLog,
    ressource: string,
    ctx: AuditContextFull,
  ): Promise<void> {
    let ecoleObjectId: Types.ObjectId;
    try {
      ecoleObjectId = new Types.ObjectId(ctx.ecoleId);
    } catch {
      return;
    }
    const timestamp = new Date();
    const prevHash = await this.getLastHash(ecoleObjectId);
    const categorie = categorieOf(action);
    const currentHash = LogsService.computeHash(prevHash, {
      action,
      ressource,
      userId: ctx.userId,
      ecoleId: ecoleObjectId.toString(),
      timestamp,
      resourceId: ctx.resourceId ?? null,
      details: ctx.details ?? null,
      impersonationSessionId: ctx.impersonationSessionId ?? null,
      impersonatedByUserId: ctx.impersonatedByUserId ?? null,
      impersonatedByEmail: ctx.impersonatedByEmail ?? null,
    });
    await this.journalModel.create({
      ecoleId: ecoleObjectId,
      userId: ctx.userId,
      userEmail: ctx.userEmail ?? null,
      action,
      ressource,
      resourceId: ctx.resourceId ?? null,
      details: ctx.details ?? null,
      ipAddress: ctx.ipAddress ?? null,
      userAgent: ctx.userAgent ?? null,
      impersonated: ctx.impersonated ?? false,
      impersonationSessionId: ctx.impersonationSessionId ?? null,
      impersonatedByUserId: ctx.impersonatedByUserId ?? null,
      impersonatedByEmail: ctx.impersonatedByEmail ?? null,
      impersonatedByRoles: ctx.impersonatedByRoles ?? [],
      alerteGeneree: false,
      timestamp,
      categorie,
      prevHash,
      currentHash,
    });
  }

  /**
   * Récupère le `currentHash` de la dernière entrée du tenant (ecoleId) afin
   * de l'utiliser comme `prevHash` de la nouvelle entrée. Retourne le hash
   * GENESIS si le tenant n'a pas encore d'entrée ou si la dernière entrée
   * est pré-migration (currentHash nul).
   */
  private async getLastHash(ecoleId: Types.ObjectId): Promise<string> {
    const findOne = (
      this.journalModel as unknown as {
        findOne?: (filter: unknown) => {
          sort: (s: unknown) => {
            lean: () => {
              exec: () => Promise<{ currentHash?: string | null } | null>;
            };
          };
        };
      }
    ).findOne;
    if (typeof findOne !== 'function') return GENESIS_HASH;
    const last = await findOne
      .call(this.journalModel, { ecoleId })
      .sort({ timestamp: -1 })
      .lean()
      .exec();
    return last?.currentHash ?? GENESIS_HASH;
  }

  /**
   * Hash SHA-256 d'un payload d'audit chaîné. Toute mutation a posteriori
   * d'un champ signifiant casse la chaîne et est détectée par `verifyChain`.
   */
  static computeHash(
    prevHash: string,
    entry: {
      action: string;
      ressource: string;
      userId: string;
      ecoleId: string;
      timestamp: Date;
      resourceId?: string | null;
      details?: string | null;
      impersonationSessionId?: string | null;
      impersonatedByUserId?: string | null;
      impersonatedByEmail?: string | null;
    },
  ): string {
    const basePayload = [
      prevHash,
      entry.action,
      entry.ressource,
      entry.userId,
      entry.ecoleId,
      entry.timestamp.toISOString(),
      entry.resourceId ?? '',
      entry.details ?? '',
    ];
    const hasImpersonation = Boolean(
      entry.impersonationSessionId ||
      entry.impersonatedByUserId ||
      entry.impersonatedByEmail,
    );
    const payload = [
      ...basePayload,
      ...(hasImpersonation
        ? [
            entry.impersonationSessionId ?? '',
            entry.impersonatedByUserId ?? '',
            entry.impersonatedByEmail ?? '',
          ]
        : []),
    ].join('|');
    return createHash('sha256').update(payload).digest('hex');
  }

  /**
   * Vérifie l'intégrité de la chaîne d'audit d'un tenant (ou globalement).
   * Pour chaque entrée, recalcule le hash attendu à partir de `prevHash`
   * et compare au `currentHash` stocké. Détecte aussi les ruptures
   * (entrée N dont `prevHash` ne correspond pas au `currentHash` de N-1).
   *
   * Les entrées pré-migration (currentHash null) sont comptées dans
   * `legacyEntries` mais n'invalident pas la chaîne — la chaîne reprend
   * à la première entrée chaînée.
   */
  async verifyChain(
    filters: {
      ecoleId?: string;
      from?: Date;
      to?: Date;
    } = {},
  ): Promise<{
    ok: boolean;
    verifiedAt: string;
    period: { from: string | null; to: string | null };
    ecoleId: string | null;
    totalEntries: number;
    legacyEntries: number;
    brokenEntries: Array<{ id: string; reason: string; timestamp: string }>;
    format: string;
  }> {
    const filter: Record<string, unknown> = {};
    if (filters.ecoleId) filter.ecoleId = new Types.ObjectId(filters.ecoleId);
    const ts: { $gte?: Date; $lte?: Date } = {};
    if (filters.from) ts.$gte = filters.from;
    if (filters.to) ts.$lte = filters.to;
    if (filters.from || filters.to) filter.timestamp = ts;

    const entries = await this.journalModel
      .find(filter)
      .sort({ ecoleId: 1, timestamp: 1 })
      .lean<
        Array<{
          _id: Types.ObjectId;
          ecoleId: Types.ObjectId;
          action: string;
          ressource: string;
          userId: string;
          timestamp: Date;
          resourceId?: string | null;
          details?: string | null;
          impersonationSessionId?: string | null;
          impersonatedByUserId?: string | null;
          impersonatedByEmail?: string | null;
          prevHash?: string | null;
          currentHash?: string | null;
        }>
      >()
      .exec();

    const broken: Array<{ id: string; reason: string; timestamp: string }> = [];
    let legacy = 0;
    const lastHashByEcole = new Map<string, string>();

    for (const e of entries) {
      const ecoleKey = e.ecoleId?.toString?.() ?? 'unknown';
      if (!e.currentHash) {
        legacy++;
        continue;
      }
      const expectedPrev = lastHashByEcole.get(ecoleKey) ?? GENESIS_HASH;
      if (
        e.prevHash &&
        e.prevHash !== expectedPrev &&
        e.prevHash !== GENESIS_HASH
      ) {
        broken.push({
          id: e._id.toString(),
          reason: `prevHash divergent (attendu ${expectedPrev.slice(0, 12)}…, lu ${e.prevHash.slice(0, 12)}…)`,
          timestamp: e.timestamp.toISOString(),
        });
      }
      const recomputed = LogsService.computeHash(e.prevHash ?? GENESIS_HASH, {
        action: e.action,
        ressource: e.ressource,
        userId: e.userId,
        ecoleId: ecoleKey,
        timestamp: e.timestamp,
        resourceId: e.resourceId ?? null,
        details: e.details ?? null,
        impersonationSessionId: e.impersonationSessionId ?? null,
        impersonatedByUserId: e.impersonatedByUserId ?? null,
        impersonatedByEmail: e.impersonatedByEmail ?? null,
      });
      if (recomputed !== e.currentHash) {
        broken.push({
          id: e._id.toString(),
          reason: `currentHash recalculé diverge (attendu ${recomputed.slice(0, 12)}…, lu ${e.currentHash.slice(0, 12)}…)`,
          timestamp: e.timestamp.toISOString(),
        });
      }
      lastHashByEcole.set(ecoleKey, e.currentHash);
    }

    return {
      ok: broken.length === 0,
      verifiedAt: new Date().toISOString(),
      period: {
        from: filters.from?.toISOString() ?? null,
        to: filters.to?.toISOString() ?? null,
      },
      ecoleId: filters.ecoleId ?? null,
      totalEntries: entries.length,
      legacyEntries: legacy,
      brokenEntries: broken,
      format: 'DONISO-AUDIT-CHAIN-v1',
    };
  }

  async findAll(
    ecoleId: string,
    filters: {
      action?: string;
      userId?: string;
      from?: Date;
      to?: Date;
      page?: number;
      limit?: number;
    } = {},
  ) {
    const { action, userId, from, to, page = 1, limit = 50 } = filters;

    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
    };

    if (action) {
      filter.action = action;
    }
    if (userId) {
      filter.userId = userId;
    }
    if (from || to) {
      const tsFilter: { $gte?: Date; $lte?: Date } = {};
      if (from) tsFilter.$gte = from;
      if (to) tsFilter.$lte = to;
      filter['timestamp'] = tsFilter;
    }

    const [items, total] = await Promise.all([
      this.journalModel
        .find(filter)
        .sort({ timestamp: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      this.journalModel.countDocuments(filter).exec(),
    ]);

    return { items, total, page, limit };
  }

  async findByEcole(ecoleId: string, page = 1, limit = 50) {
    const filter = { ecoleId: new Types.ObjectId(ecoleId) };
    const [items, total] = await Promise.all([
      this.journalModel
        .find(filter)
        .sort({ timestamp: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      this.journalModel.countDocuments(filter).exec(),
    ]);
    return { items, total, page, limit };
  }

  async findByUser(ecoleId: string, userId: string, page = 1, limit = 50) {
    const filter = { ecoleId: new Types.ObjectId(ecoleId), userId };
    const [items, total] = await Promise.all([
      this.journalModel
        .find(filter)
        .sort({ timestamp: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      this.journalModel.countDocuments(filter).exec(),
    ]);
    return { items, total, page, limit };
  }

  async exportDisi(
    filters: {
      ecoleId?: string;
      action?: string;
      from?: Date;
      to?: Date;
      limit?: number;
    } = {},
  ) {
    const limit = Math.min(Math.max(filters.limit ?? 5000, 1), 20_000);
    const timestamp: { $gte?: Date; $lte?: Date } = {};
    if (filters.from) timestamp.$gte = filters.from;
    if (filters.to) timestamp.$lte = filters.to;

    const journalFilter: Record<string, unknown> = {};
    if (filters.ecoleId)
      journalFilter.ecoleId = new Types.ObjectId(filters.ecoleId);
    if (filters.action) journalFilter.action = filters.action;
    if (filters.from || filters.to) journalFilter.timestamp = timestamp;

    const adminFilter: Record<string, unknown> = {};
    if (filters.action)
      adminFilter.action = { $regex: '^' + this.escapeRegex(filters.action) };
    if (filters.from || filters.to) adminFilter.createdAt = timestamp;

    const [journal, admin] = await Promise.all([
      this.journalModel
        .find(journalFilter)
        .sort({ timestamp: -1 })
        .limit(limit)
        .lean()
        .exec(),
      this.adminAuditModel
        .find(adminFilter)
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean()
        .exec(),
    ]);

    const journalItems = journal.map((item) => ({
      source: 'journal_acces',
      horodatage: item.timestamp,
      acteurId: item.userId,
      acteurEmail: item.userEmail,
      roles: [],
      action: item.action,
      ecoleId: item.ecoleId?.toString?.() ?? null,
      ressource: item.ressource,
      resourceId: item.resourceId ?? null,
      details: item.details ?? null,
      ip: item.ipAddress ?? null,
      userAgent: item.userAgent ?? null,
    }));

    const adminItems = admin.map((item) => {
      const withTimestamps = item as typeof item & { createdAt?: Date };
      return {
        source: 'admin_audit',
        horodatage: withTimestamps.createdAt ?? new Date(0),
        acteurId: item.actorId,
        acteurEmail: item.actorEmail,
        roles: item.actorRoles ?? [],
        action: item.action,
        ecoleId: null,
        ressource: item.targetLabel,
        resourceId: item.targetId ?? null,
        details: JSON.stringify(item.metadata ?? {}),
        ip: item.ip ?? null,
        userAgent: item.userAgent ?? null,
      };
    });

    const items = [...journalItems, ...adminItems]
      .sort(
        (a, b) =>
          new Date(b.horodatage).getTime() - new Date(a.horodatage).getTime(),
      )
      .slice(0, limit);

    return {
      meta: {
        format: 'DONISO-DISI-AUDIT-v1',
        generatedAt: new Date().toISOString(),
        filters: {
          ecoleId: filters.ecoleId ?? null,
          action: filters.action ?? null,
          from: filters.from?.toISOString() ?? null,
          to: filters.to?.toISOString() ?? null,
          limit,
        },
        total: items.length,
      },
      items,
    };
  }

  toDisiCsv(payload: Awaited<ReturnType<LogsService['exportDisi']>>): string {
    const headers = [
      'source',
      'horodatage',
      'acteurId',
      'acteurEmail',
      'roles',
      'action',
      'ecoleId',
      'ressource',
      'resourceId',
      'details',
      'ip',
      'userAgent',
    ];
    const escape = (v: unknown): string => {
      const value = Array.isArray(v) ? v.join('|') : v;
      const s = value === null || value === undefined ? '' : String(value);
      return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return (
      '﻿' +
      [
        headers.join(';'),
        ...payload.items.map((row) =>
          headers
            .map((h) => escape((row as Record<string, unknown>)[h]))
            .join(';'),
        ),
      ].join('\n')
    );
  }

  private escapeRegex(input: string): string {
    return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
