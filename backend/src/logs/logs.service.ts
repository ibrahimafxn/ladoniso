import { markDomainLog } from './audit-request';
import { csvCell, JournalFilters, schoolJournalFilter } from './school-journal';
import { PayloadTooLargeException } from '@nestjs/common';
import { actionFilter, displayEntry } from './audit-actions';
import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { createHash } from 'crypto';
import {
  JournalAcces,
  JournalAccesDocument,
  ActionLog,
  AuditCategorie,
  CONSULTATION_TTL_DAYS,
  categorieOf,
  GENESIS_HASH,
} from './journal-acces.schema';
import { AdminAudit, AdminAuditDocument } from '../admin/admin-audit.schema';
import { LogsRollupService } from './logs-rollup.service';
import type { StatsUsage } from './stats-usage.type';

// Réexport : de nombreux appelants importent ce type depuis le service.
export type { StatsUsage } from './stats-usage.type';

export interface AuditContext {
  userId: string;
  userEmail?: string;
  roles?: string[];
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
  roles?: string[];
  ecoleId: string;
  resourceId?: string;
  details?: string;
  method?: string;
  statusCode?: number;
  success?: boolean;
  durationMs?: number;
  module?: string | null;
  ipAddress?: string;
  userAgent?: string;
  impersonated?: boolean;
  impersonationSessionId?: string | null;
  impersonatedByUserId?: string | null;
  impersonatedByEmail?: string | null;
  impersonatedByRoles?: string[];
}

/**
 * Contexte d'une consultation (lecture GET). Volontairement plus permissif
 * que `AuditContextFull` : `ecoleId` peut être absent (acteur plateforme ou
 * institutionnel), l'entrée reste alors rattachée à aucun tenant.
 */
export interface ConsultationContext {
  userId: string;
  userEmail?: string | null;
  roles?: string[];
  ecoleId?: string | null;
  ressource: string;
  resourceId?: string | null;
  module?: string | null;
  method?: string;
  statusCode?: number;
  success?: boolean;
  durationMs?: number;
  ipAddress?: string | null;
  userAgent?: string | null;
  impersonated?: boolean;
  impersonationSessionId?: string | null;
  impersonatedByUserId?: string | null;
  impersonatedByEmail?: string | null;
  impersonatedByRoles?: string[];
}

/** Taille max du tampon de consultations avant vidage forcé. */
const CONSULTATION_BUFFER_MAX = 200;
/** Délai de vidage du tampon de consultations (ms). */
const CONSULTATION_FLUSH_MS = 5_000;

@Injectable()
export class LogsService implements OnModuleDestroy {
  constructor(
    @InjectModel(JournalAcces.name)
    private journalModel: Model<JournalAccesDocument>,
    @InjectModel(AdminAudit.name)
    private adminAuditModel: Model<AdminAuditDocument>,
    private readonly rollups: LogsRollupService,
  ) {}

  // ── Chaîne de hachage : sérialisation par tenant ─────────────────────────
  /**
   * `getLastHash()` puis `create()` ne sont pas atomiques : deux écritures
   * concurrentes sur la même école liraient le même `prevHash` et casseraient
   * la chaîne. On sérialise donc les écritures chaînées par tenant.
   *
   * Limite connue : la garantie est **intra-processus**. Un déploiement
   * multi-instance nécessiterait un verrou distribué (ou une transaction avec
   * relecture) — hors périmètre de ce lot, tracé dans l'ADR-0001.
   */
  private readonly chainLocks = new Map<string, Promise<unknown>>();

  private serializeByTenant<T>(
    key: string,
    task: () => Promise<T>,
  ): Promise<T> {
    const previous = this.chainLocks.get(key) ?? Promise.resolve();
    const next = previous.then(task, task);
    const guarded = next.catch(() => undefined);
    this.chainLocks.set(key, guarded);
    void guarded.then(() => {
      if (this.chainLocks.get(key) === guarded) this.chainLocks.delete(key);
    });
    return next;
  }

  // ── Tampon des consultations ────────────────────────────────────────────
  private readonly consultationBuffer: Record<string, unknown>[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;

  async onModuleDestroy(): Promise<void> {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    await this.flushConsultations();
  }

  async log(
    action: ActionLog,
    ressource: string,
    ctx: AuditContext,
  ): Promise<void> {
    markDomainLog(action, ctx);
    return this.appendChained(action, ressource, {
      userId: ctx.userId,
      userEmail: ctx.userEmail,
      roles: ctx.roles,
      ecoleId: ctx.ecoleId,
      ipAddress: ctx.ipAddress ?? undefined,
      userAgent: ctx.userAgent ?? undefined,
      impersonated: ctx.impersonated,
      impersonationSessionId: ctx.impersonationSessionId,
      impersonatedByUserId: ctx.impersonatedByUserId,
      impersonatedByEmail: ctx.impersonatedByEmail,
      impersonatedByRoles: ctx.impersonatedByRoles,
    });
  }

  async logAudit(
    action: ActionLog,
    ressource: string,
    ctx: AuditContextFull,
  ): Promise<void> {
    markDomainLog(action, ctx);
    return this.appendChained(action, ressource, ctx);
  }

  /**
   * Écrit une entrée chaînée (mutations et accès sensibles). Sérialisée par
   * tenant pour garantir l'intégrité de la chaîne.
   */
  private async appendChained(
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
    const ecoleKey = ecoleObjectId.toString();
    await this.serializeByTenant(ecoleKey, async () => {
      const timestamp = new Date();
      const prevHash = await this.getLastHash(ecoleObjectId);
      const categorie = categorieOf(action);
      const currentHash = LogsService.computeHash(prevHash, {
        action,
        ressource,
        userId: ctx.userId,
        ecoleId: ecoleKey,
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
        roles: ctx.roles ?? [],
        action,
        ressource,
        resourceId: ctx.resourceId ?? null,
        details: ctx.details ?? null,
        method: ctx.method ?? null,
        statusCode: ctx.statusCode ?? null,
        success: ctx.success ?? true,
        durationMs: ctx.durationMs ?? null,
        module: ctx.module ?? null,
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
        expiresAt: null,
        prevHash,
        currentHash,
      });
    });
  }

  // ── Consultations (lectures GET) ────────────────────────────────────────
  /**
   * Enfile une consultation. Non bloquant et volontairement **hors chaîne de
   * hachage** : le volume des lectures (plusieurs ordres de grandeur au-dessus
   * des mutations) rendrait la sérialisation par tenant intenable, et une
   * lecture n'altère aucune donnée — la valeur probante recherchée porte sur
   * les écritures. Les lectures de données sensibles restent chaînées via les
   * actions ACCESS_* (`log()`).
   *
   * Les entrées sont écrites par lots (`insertMany`) : jusqu'à
   * `CONSULTATION_FLUSH_MS` de consultations peuvent être perdues si le
   * processus s'arrête brutalement — compromis assumé pour cette catégorie.
   */
  logConsultation(ctx: ConsultationContext): void {
    let ecoleObjectId: Types.ObjectId | null = null;
    if (ctx.ecoleId) {
      try {
        ecoleObjectId = new Types.ObjectId(ctx.ecoleId);
      } catch {
        ecoleObjectId = null;
      }
    }
    const timestamp = new Date();
    this.consultationBuffer.push({
      ecoleId: ecoleObjectId,
      userId: ctx.userId,
      userEmail: ctx.userEmail ?? null,
      roles: ctx.roles ?? [],
      action: ActionLog.READ,
      ressource: ctx.ressource,
      resourceId: ctx.resourceId ?? null,
      details: null,
      method: ctx.method ?? 'GET',
      statusCode: ctx.statusCode ?? null,
      success: ctx.success ?? true,
      durationMs: ctx.durationMs ?? null,
      module: ctx.module ?? null,
      ipAddress: ctx.ipAddress ?? null,
      userAgent: ctx.userAgent ?? null,
      impersonated: ctx.impersonated ?? false,
      impersonationSessionId: ctx.impersonationSessionId ?? null,
      impersonatedByUserId: ctx.impersonatedByUserId ?? null,
      impersonatedByEmail: ctx.impersonatedByEmail ?? null,
      impersonatedByRoles: ctx.impersonatedByRoles ?? [],
      alerteGeneree: false,
      timestamp,
      categorie: AuditCategorie.CONSULTATION,
      expiresAt: new Date(
        timestamp.getTime() + CONSULTATION_TTL_DAYS * 86_400_000,
      ),
      prevHash: null,
      currentHash: null,
    });

    if (this.consultationBuffer.length >= CONSULTATION_BUFFER_MAX) {
      void this.flushConsultations();
      return;
    }
    if (!this.flushTimer) {
      this.flushTimer = setTimeout(() => {
        this.flushTimer = null;
        void this.flushConsultations();
      }, CONSULTATION_FLUSH_MS);
      this.flushTimer.unref?.();
    }
  }

  /** Vide le tampon de consultations. Ne lève jamais. */
  async flushConsultations(): Promise<void> {
    if (this.consultationBuffer.length === 0) return;
    const batch = this.consultationBuffer.splice(
      0,
      this.consultationBuffer.length,
    );
    const insertMany = (
      this.journalModel as unknown as {
        insertMany?: (docs: unknown[], opts: unknown) => Promise<unknown>;
      }
    ).insertMany;
    if (typeof insertMany !== 'function') return;
    try {
      await insertMany.call(this.journalModel, batch, { ordered: false });
    } catch (err) {
      console.error('[LogsService] échec écriture consultations :', err);
    }
  }

  /**
   * Récupère le `currentHash` de la dernière entrée CHAÎNÉE du tenant
   * (ecoleId) afin de l'utiliser comme `prevHash` de la nouvelle entrée.
   * Les consultations sont exclues : elles ne portent pas de hash.
   * Retourne le hash GENESIS si le tenant n'a pas encore d'entrée ou si la
   * dernière entrée est pré-migration (currentHash nul).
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
      .call(this.journalModel, {
        ecoleId,
        // `$in` plutôt que `$ne` : sur ce chemin chaud (chaque mutation), un
        // `$ne` sur la 2e clé empêche l'index {ecoleId, categorie, timestamp}
        // de servir le tri et déclenche un tri en mémoire.
        categorie: { $in: [AuditCategorie.STANDARD, AuditCategorie.DISI] },
      })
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
   * Les consultations (catégorie `consultation`) sont exclues du périmètre :
   * elles sont écrites hors chaîne par conception.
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
    const filter: Record<string, unknown> = {
      categorie: { $ne: AuditCategorie.CONSULTATION },
    };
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

  async exportSchoolJournal(ecoleId: string, filters: JournalFilters) {
    const limit = 10000;
    const entries = await this.journalModel.find(schoolJournalFilter(ecoleId, filters))
      .select('timestamp userId userEmail roles action method ressource categorie module statusCode success impersonated')
      .sort({ timestamp: -1, _id: -1 }).limit(limit + 1).lean().exec();
    if (entries.length > limit) {
      throw new PayloadTooLargeException('Plus de 10 000 opérations. Réduisez la période.');
    }
    const header = 'operationId;horodatageUTC;acteurId;acteurEmail;roles;action;categorie;module;methode;statutHTTP;resultat;incarnation';
    const rows = entries.map(entry => {
      const shown = displayEntry(entry);
      const action = 'resolvedAction' in shown ? shown.resolvedAction : shown.action;
      return [entry._id, entry.timestamp.toISOString(), entry.userId, entry.userEmail,
        entry.roles?.join('|'), action, entry.categorie, entry.module, entry.method, entry.statusCode,
        entry.success === true ? 'Succès' : entry.success === false ? 'Échec' : 'Inconnu',
        entry.impersonated === true ? 'Oui' : 'Non'].map(csvCell).join(';');
    });
    return { count: rows.length, csv: '\uFEFF' + [header, ...rows].join('\r\n') };
  }

  async findAll(
    ecoleId: string,
    filters: JournalFilters & { page?: number; limit?: number } = {},
  ) {
    const { page = 1, limit = 50 } = filters;
    const filter = schoolJournalFilter(ecoleId, filters);

    const [items, total] = await Promise.all([
      this.journalModel
        .find(filter)
        .sort({ timestamp: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      this.journalModel.countDocuments(filter).exec(),
    ]);

    return {
      items: items.map(displayEntry),
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
    };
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
    return {
      items,
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
    };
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
    return {
      items,
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  /**
   * Statistiques d'usage d'un établissement sur une période : qui se connecte,
   * quand, et quelles actions sont réalisées.
   *
   * Lit les pré-agrégats journaliers (`journal_stats_jour`) pour les journées
   * closes, et ne calcule à la volée que la journée en cours. Auparavant toute
   * la période était scannée à chaque affichage — un coût qui croît avec le
   * trafic, désormais que la collection encaisse aussi toutes les lectures.
   */
  async stats(
    ecoleId: string,
    filters: { from?: Date; to?: Date } = {},
  ): Promise<StatsUsage> {
    const periode = {
      from: filters.from?.toISOString() ?? null,
      to: filters.to?.toISOString() ?? null,
    };
    let ecoleObjectId: Types.ObjectId;
    try {
      ecoleObjectId = new Types.ObjectId(ecoleId);
    } catch {
      return LogsRollupService.fusionner([], periode);
    }

    const aujourdHui = LogsRollupService.jourDe(new Date());
    // Sans borne basse explicite, on se limite aux 90 derniers jours : c'est
    // la durée de vie des consultations, au-delà la période n'est de toute
    // façon plus comparable.
    const jourDebut = LogsRollupService.jourDe(
      filters.from ?? new Date(Date.now() - 90 * 86_400_000),
    );
    const jourFin = LogsRollupService.jourDe(filters.to ?? new Date());

    // Journées closes : pré-agrégats figés. Une journée est close dès qu'elle
    // précède la journée courante.
    const jourFinFige =
      jourFin < aujourdHui
        ? jourFin
        : LogsRollupService.jourDe(new Date(Date.now() - 86_400_000));

    const rollups =
      jourDebut <= jourFinFige
        ? await this.rollups.assurerJours(ecoleObjectId, jourDebut, jourFinFige)
        : [];

    // Journée en cours : calculée à la volée, en respectant les bornes
    // horaires demandées par l'appelant.
    if (jourDebut <= aujourdHui && aujourdHui <= jourFin) {
      const debutJour = new Date(`${aujourdHui}T00:00:00.000Z`);
      const finJour = new Date(`${aujourdHui}T23:59:59.999Z`);
      const partiel = await this.rollups.calculerPlage(
        ecoleObjectId,
        aujourdHui,
        filters.from && filters.from > debutJour ? filters.from : debutJour,
        filters.to && filters.to < finJour ? filters.to : finJour,
      );
      if (partiel.evenements > 0) rollups.push(partiel);
    }

    return LogsRollupService.fusionner(rollups, periode);
  }

  async exportDisi(
    filters: {
      ecoleId?: string;
      action?: string;
      categorie?: string;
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
    if (filters.action)
      Object.assign(journalFilter, actionFilter(filters.action));
    if (filters.categorie) journalFilter.categorie = filters.categorie;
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
      roles: item.roles ?? [],
      action: item.action,
      categorie: item.categorie ?? null,
      ecoleId: item.ecoleId?.toString?.() ?? null,
      ressource: item.ressource,
      resourceId: item.resourceId ?? null,
      details: item.details ?? null,
      methode: item.method ?? null,
      statut: item.statusCode ?? null,
      succes: item.success ?? true,
      dureeMs: item.durationMs ?? null,
      module: item.module ?? null,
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
        categorie: 'disi',
        ecoleId: null,
        ressource: item.targetLabel,
        resourceId: item.targetId ?? null,
        details: JSON.stringify(item.metadata ?? {}),
        methode: null,
        statut: null,
        succes: true,
        dureeMs: null,
        module: null,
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
        format: 'DONISO-DISI-AUDIT-v2',
        generatedAt: new Date().toISOString(),
        filters: {
          ecoleId: filters.ecoleId ?? null,
          action: filters.action ?? null,
          categorie: filters.categorie ?? null,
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
      'categorie',
      'ecoleId',
      'ressource',
      'resourceId',
      'details',
      'methode',
      'statut',
      'succes',
      'dureeMs',
      'module',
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
