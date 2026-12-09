import 'fake-indexeddb/auto';
import { runInThisContext } from 'node:vm';
import { Blob as NativeBlob } from 'node:buffer';
import Dexie from 'dexie';
import { OfflineDbService, OfflineRequest } from './offline-db.service';
import { offlineSessionScope } from './offline-request-context';

// Native structured cloning is needed by fake-indexeddb; jsdom does not expose it.
globalThis.structuredClone ??= runInThisContext('structuredClone');
Dexie.dependencies.indexedDB = indexedDB;
Dexie.dependencies.IDBKeyRange = IDBKeyRange;
const token = `header.${btoa(JSON.stringify({ sub: 'A', ecole_id: 'school-A' }))}.sig`;
const scope = offlineSessionScope(token)!;

describe('OfflineDbService — transactions et migration IndexedDB', () => {
  let db: OfflineDbService;
  let other: OfflineDbService;
  beforeEach(async () => {
    await Dexie.delete('doniso-offline');
    Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined });
    db = new OfflineDbService();
    other = new OfflineDbService();
  });
  afterEach(async () => {
    db.close();
    other.close();
    await Dexie.delete('doniso-offline');
  });

  it('conserve les pièces jointes dans la requête et uniquement les métadonnées dans le compteur', async () => {
    const blob = new NativeBlob(['certificat'], { type: 'application/pdf' });
    await db.enqueue({
      url: '/api/v1/presences/justifications',
      method: 'POST',
      body: 'null',
      headers: '{}',
      scope,
      multipart: [{ name: 'piece', value: blob as unknown as Blob, filename: 'certificat.pdf' }],
      summary: { label: 'Justificatif', eleveNom: 'Awa Koné', date: '2026-12-01' },
      operationId: 'offline-00000001',
    });
    const metadata = await db.getPendingMetadata(scope);
    expect(metadata).toHaveLength(1);
    expect(metadata[0].summary.eleveNom).toBe('Awa Koné');
    expect(metadata[0]).not.toHaveProperty('multipart');
    expect(metadata[0]).not.toHaveProperty('body');
    const stored = await db.getRequest(metadata[0].id);
    expect((stored!.multipart![0].value as Blob).size).toBe(10);
    await db.markFailed(metadata[0].id, 'Réseau indisponible');
    expect((await db.getPendingMetadata(scope))[0].lastError).toContain('Réseau');
    await db.remove(metadata[0].id);
    expect(await db.getPendingMetadata(scope)).toHaveLength(0);
    expect(await db.count()).toBe(0);
  });

  it('purge les lectures sensibles de la version 4 en conservant les saisies à synchroniser', async () => {
    const old = new Dexie('doniso-offline');
    old
      .version(4)
      .stores({
        requests: '++id, url, queuedAt, scope',
        cachedResponses: 'key, url, scope, savedAt',
        requestMetadata: 'id, scope, queuedAt',
        syncLeases: 'name',
      });
    await old
      .table('cachedResponses')
      .put({
        key: 'secret',
        url: '/api/v1/eleves/id/sante',
        body: 'données santé',
        scope,
        savedAt: Date.now(),
      });
    await old
      .table('requests')
      .add({
        url: '/api/v1/acquis',
        method: 'POST',
        body: '{}',
        headers: '{}',
        queuedAt: Date.now(),
        scope,
        retries: 0,
      });
    old.close();
    await db.open();
    expect(await db.cachedResponses.count()).toBe(0);
    expect(await db.requests.count()).toBe(1);
  });

  it('deux connexions IndexedDB ne prennent pas simultanément le verrou de synchronisation', async () => {
    let release!: () => void;
    let entered!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let runs = 0;
    const first = db.withSyncLock(async () => {
      runs++;
      entered();
      await gate;
    });
    await started;
    await other.withSyncLock(async () => {
      runs++;
    });
    expect(runs).toBe(1);
    release();
    await first;
    await other.withSyncLock(async () => {
      runs++;
    });
    expect(runs).toBe(2);
  });

  it('migre la file v3 sans perdre de saisie et crée un identifiant de rejeu stable', async () => {
    const old = new Dexie('doniso-offline');
    old.version(3).stores({
      requests: '++id, url, queuedAt, scope',
      cachedResponses: 'key, url, scope, savedAt',
    });
    await old.table('requests').add({
      url: '/api/v1/acquis',
      method: 'POST',
      body: '{"competence":"Lecture"}',
      headers: JSON.stringify({ Authorization: `Bearer ${token}` }),
      queuedAt: 1234567890123,
      retries: 2,
    });
    old.close();
    await db.open();
    const pending = await db.getPendingMetadata(scope);
    expect(pending).toHaveLength(1);
    const migrated = await db.getRequest(pending[0].id);
    expect(migrated!.operationId).toBe(`legacy-1234567890123-${pending[0].id}`);
    expect(migrated!.body).toContain('Lecture');
    expect(migrated!.retries).toBe(2);
  });
});
