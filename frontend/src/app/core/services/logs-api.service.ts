import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export type AuditCategorie = 'standard' | 'disi' | 'consultation';

/**
 * Une entrée du journal. Les champs marqués optionnels ont été introduits
 * avec l'enrichissement de l'audit : les entrées antérieures ne les portent
 * pas, et l'API les lit en `.lean()` — les valeurs par défaut du schéma
 * Mongoose ne s'appliquent donc pas à la relecture.
 */
export interface JournalEntry {
  _id: string;
  userId: string;
  userEmail: string | null;
  roles?: string[];
  action: string;
  resolvedAction?: string;
  ressource: string;
  resourceId: string | null;
  details: string | null;
  method?: string | null;
  statusCode?: number | null;
  success?: boolean;
  impersonated?: boolean;
  durationMs?: number | null;
  module?: string | null;
  categorie?: AuditCategorie;
  ipAddress: string | null;
  timestamp: string;
}

export type VerbeCrud = 'creation' | 'lecture' | 'modification' | 'suppression' | 'autre';

/** Statistiques d'usage renvoyées par GET /logs/:ecoleId/stats. */
export interface StatsUsage {
  periode: { from: string | null; to: string | null };
  totaux: {
    evenements: number;
    utilisateursActifs: number;
    connexions: number;
    connexionsEchouees: number;
    echecs: number;
  };
  connexionsParJour: Array<{ jour: string; reussies: number; echouees: number }>;
  connexionsParHeure: Array<{ heure: number; count: number }>;
  utilisateurs: Array<{
    userId: string;
    userEmail: string | null;
    roles: string[];
    evenements: number;
    connexions: number;
    derniereActivite: string;
  }>;
  crud: Record<VerbeCrud, number>;
  actions: Array<{ action: string; count: number }>;
  modules: Array<{ module: string; count: number }>;
  echecs: Array<{ action: string; count: number }>;
}

export interface JournalPage {
  items: JournalEntry[];
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export type AuditDisiFormat = 'json' | 'csv';

export interface JournalFilters {
  action?: string;
  userId?: string;
  categorie?: string;
  module?: string;
  success?: boolean;
  from?: string;
  to?: string;
}

@Injectable({ providedIn: 'root' })
export class LogsApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/logs`;

  private filterParams(opts: JournalFilters) {
    let params = new HttpParams();
    if (opts.action) params = params.set('action', opts.action);
    if (opts.userId) params = params.set('userId', opts.userId);
    if (opts.categorie) params = params.set('categorie', opts.categorie);
    if (opts.module) params = params.set('module', opts.module);
    if (opts.success !== undefined) params = params.set('success', String(opts.success));
    if (opts.from) params = params.set('from', opts.from);
    if (opts.to) params = params.set('to', opts.to);
    return params;
  }

  getAll(ecoleId: string, opts: JournalFilters & { page?: number; limit?: number } = {}) {
    const params = this.filterParams(opts)
      .set('page', String(opts.page ?? 1))
      .set('limit', String(opts.limit ?? 50));
    return this.http.get<JournalPage>(`${this.base}/${ecoleId}`, { params });
  }

  exportSchool(ecoleId: string, filters: JournalFilters) {
    return this.http.get(`${this.base}/${ecoleId}/export`, {
      params: this.filterParams(filters),
      responseType: 'blob',
    });
  }

  /** Statistiques d'usage de l'établissement sur une période. */
  getStats(ecoleId: string, opts: { from?: string; to?: string } = {}) {
    let params = new HttpParams();
    if (opts.from) params = params.set('from', opts.from);
    if (opts.to) params = params.set('to', opts.to);
    return this.http.get<StatsUsage>(`${this.base}/${ecoleId}/stats`, {
      params,
    });
  }

  getSchoolLogs(
    ecoleId: string,
    opts: {
      page?: number;
      limit?: number;
      action?: string;
      userId?: string;
      from?: string;
      to?: string;
    } = {},
  ) {
    return this.getAll(ecoleId, opts);
  }

  auditDisiUrl(
    format: AuditDisiFormat,
    opts: { from?: string; to?: string; action?: string; ecoleId?: string } = {},
  ) {
    let params = new HttpParams().set('format', format);
    if (opts.from) params = params.set('from', opts.from);
    if (opts.to) params = params.set('to', opts.to);
    if (opts.action) params = params.set('action', opts.action);
    if (opts.ecoleId) params = params.set('ecoleId', opts.ecoleId);
    return `${this.base}/export/disi?${params.toString()}`;
  }

  async telechargerAuditDisi(
    format: AuditDisiFormat,
    token: string,
    opts: { from?: string; to?: string; action?: string; ecoleId?: string } = {},
  ) {
    const res = await fetch(this.auditDisiUrl(format, opts), {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error(`Export DISI refusé : ${res.status}`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `audit-disi-${new Date().toISOString().slice(0, 10)}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }
}
