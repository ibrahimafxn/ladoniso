import { Injectable } from '@angular/core';
import Dexie, { Table } from 'dexie';
import { offlineSessionScope, newOfflineOperationId } from './offline-request-context';

export interface OfflineSummary {
  label: string;
  eleveId?: string;
  eleveNom?: string;
  date?: string;
}
export interface OfflineRequest {
  id?: number;
  url: string;
  method: string;
  body: string;
  headers: string;
  queuedAt: number;
  retries: number;
  scope?: string;
  operationId?: string;
  multipart?: { name: string; value: string | Blob; filename?: string }[];
  lastError?: string;
  summary?: OfflineSummary;
}
export interface OfflineMetadata {
  id: number;
  scope: string;
  queuedAt: number;
  lastError?: string;
  summary: OfflineSummary;
}
export interface OfflineCachedResponse {
  key: string;
  url: string;
  scope: string;
  body: string;
  status: number;
  statusText: string;
  savedAt: number;
}
export function requestScope(item: OfflineRequest): string | null {
  if (item.scope) return item.scope;
  try {
    return offlineSessionScope(
      JSON.parse(item.headers).Authorization?.replace(/^Bearer /, '') ?? null,
    );
  } catch {
    return null;
  }
}
export function requestMetadata(item: OfflineRequest): OfflineMetadata {
  return {
    id: item.id!,
    scope: requestScope(item) ?? 'unidentified',
    queuedAt: item.queuedAt,
    lastError: item.lastError,
    summary: item.summary ?? {
      label: item.url.includes('/justifications')
        ? "Justificatif d'absence"
        : item.url.includes('/pointage')
          ? 'Pointage'
          : item.url.includes('/acquis')
            ? 'Évaluation'
            : 'Appréciation',
    },
  };
}

@Injectable({ providedIn: 'root' })
export class OfflineDbService extends Dexie {
  requests!: Table<OfflineRequest, number>;
  requestMetadata!: Table<OfflineMetadata, number>;
  syncLeases!: Table<{ name: string; owner: string; expiresAt: number }, string>;
  cachedResponses!: Table<OfflineCachedResponse, string>;
  constructor() {
    super('doniso-offline');
    this.version(1).stores({ requests: '++id, url, queuedAt' });
    this.version(2).stores({
      requests: '++id, url, queuedAt',
      cachedResponses: 'key, url, scope, savedAt',
    });
    this.version(3).stores({
      requests: '++id, url, queuedAt, scope',
      cachedResponses: 'key, url, scope, savedAt',
    });
    this.version(4)
      .stores({
        requests: '++id, url, queuedAt, scope',
        cachedResponses: 'key, url, scope, savedAt',
        requestMetadata: 'id, scope, queuedAt',
        syncLeases: 'name',
      })
      .upgrade(async (tx) => {
        const metadata: OfflineMetadata[] = [];
        await tx
          .table<OfflineRequest>('requests')
          .toCollection()
          .modify((item) => {
            item.operationId ??= `legacy-${item.queuedAt}-${item.id}`;
            metadata.push(requestMetadata(item));
          });
        if (metadata.length) await tx.table('requestMetadata').bulkPut(metadata);
      });
    // Purger les anciennes lectures générales, y compris les données sensibles
    // mises en cache avant l'introduction de la liste de routes autorisées.
    this.version(5)
      .stores({
        requests: '++id, url, queuedAt, scope',
        cachedResponses: 'key, url, scope, savedAt',
        requestMetadata: 'id, scope, queuedAt',
        syncLeases: 'name',
      })
      .upgrade((tx) => tx.table('cachedResponses').clear());
  }
  async enqueue(req: Omit<OfflineRequest, 'id' | 'retries' | 'queuedAt'>): Promise<void> {
    await this.transaction('rw', this.requests, this.requestMetadata, async () => {
      const item: OfflineRequest = { ...req, retries: 0, queuedAt: Date.now() };
      item.id = await this.requests.add(item);
      await this.requestMetadata.put(requestMetadata(item));
    });
  }
  async getAll(): Promise<OfflineRequest[]> {
    return this.requests.orderBy('queuedAt').toArray();
  }
  async getRequest(id: number): Promise<OfflineRequest | undefined> {
    return this.requests.get(id);
  }
  async getPendingMetadata(scope: string): Promise<OfflineMetadata[]> {
    return this.requestMetadata.where('scope').equals(scope).sortBy('queuedAt');
  }
  async remove(id: number): Promise<void> {
    await this.transaction('rw', this.requests, this.requestMetadata, async () => {
      await this.requests.delete(id);
      await this.requestMetadata.delete(id);
    });
  }
  async markFailed(id: number, message: string): Promise<void> {
    await this.transaction('rw', this.requests, this.requestMetadata, async () => {
      const item = await this.requests.get(id);
      if (!item) return;
      item.retries++;
      item.lastError = message;
      await this.requests.put(item);
      await this.requestMetadata.put(requestMetadata(item));
    });
  }
  async count(): Promise<number> {
    return this.requests.count();
  }
  async clear(): Promise<void> {
    await this.transaction('rw', this.requests, this.requestMetadata, async () => {
      await this.requests.clear();
      await this.requestMetadata.clear();
    });
  }

  /** Shared by browser tabs and PWA windows; backend receipts also prevent repeats. */
  async withSyncLock(work: () => Promise<void>): Promise<void> {
    if (navigator.locks) {
      await navigator.locks.request('doniso-offline-sync', { ifAvailable: true }, async (lock) => {
        if (lock) await work();
      });
      return;
    }
    const owner = newOfflineOperationId();
    const name = 'sync';
    const acquired = await this.transaction('rw', this.syncLeases, async () => {
      const existing = await this.syncLeases.get(name);
      if (existing && existing.expiresAt > Date.now()) return false;
      await this.syncLeases.put({ name, owner, expiresAt: Date.now() + 60_000 });
      return true;
    });
    if (!acquired) return;
    const renew = setInterval(() => {
      void this.transaction('rw', this.syncLeases, async () => {
        if ((await this.syncLeases.get(name))?.owner === owner)
          await this.syncLeases.put({ name, owner, expiresAt: Date.now() + 60_000 });
      }).catch(() => undefined);
    }, 15_000);
    try {
      await work();
    } finally {
      clearInterval(renew);
      await this.transaction('rw', this.syncLeases, async () => {
        if ((await this.syncLeases.get(name))?.owner === owner) await this.syncLeases.delete(name);
      });
    }
  }
  async putCachedResponse(response: OfflineCachedResponse): Promise<void> {
    await this.cachedResponses.put(response);
  }
  async getCachedResponse(key: string): Promise<OfflineCachedResponse | undefined> {
    return this.cachedResponses.get(key);
  }
  async clearCachedResponses(scope?: string): Promise<void> {
    if (!scope) {
      await this.cachedResponses.clear();
      return;
    }
    await this.cachedResponses.where('scope').equals(scope).delete();
  }
}
