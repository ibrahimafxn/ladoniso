import { mkdtemp, rm, readFile, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BackupService } from './backup.service';

function makeConnection(data: Record<string, unknown[]>) {
  const restored = new Map<string, unknown[]>();
  return {
    startSession: async () => ({ endSession: async () => undefined }),
    useDb: () => ({
      db: {
        listCollections: () => ({ toArray: async () => [] }),
        createCollection: async (name: string) => {
          restored.set(name, []);
        },
        collection: (name: string) => ({
          insertMany: async (rows: unknown[]) => {
            restored.get(name)!.push(...rows);
          },
          createIndex: async () => 'index',
          countDocuments: async () => restored.get(name)!.length,
        }),
      },
      dropDatabase: async () => {
        restored.clear();
      },
    }),
    removeDb: async () => undefined,
    db: {
      listCollections: () => ({
        toArray: async () => Object.keys(data).map((name) => ({ name })),
      }),
      collection: (name: string) => ({
        find: () => ({
          [Symbol.asyncIterator]: async function* () {
            yield* data[name];
          },
          close: async () => undefined,
        }),
        listIndexes: () => ({
          toArray: async () => [{ key: { _id: 1 }, name: '_id_' }],
        }),
      }),
    },
  };
}

function makeConfig(values: Record<string, unknown>) {
  return {
    get: (key: string, fallback?: unknown) => values[key] ?? fallback,
  };
}

describe('BackupService', () => {
  let backupDir: string;
  let auditLog: jest.Mock;

  beforeEach(async () => {
    backupDir = await mkdtemp(join(tmpdir(), 'doniso-backup-test-'));
    auditLog = jest.fn().mockResolvedValue(undefined);
  });

  afterEach(async () => {
    await rm(backupDir, { recursive: true, force: true });
  });

  it('sauvegarde chaque collection en NDJSON compressé et écrit un manifeste', async () => {
    const connection = makeConnection({
      eleves: [
        { _id: '1', nom: 'Traoré' },
        { _id: '2', nom: 'Koné' },
      ],
      users: [{ _id: 'u1', email: 'a@doniso.ci' }],
    });
    const service = new BackupService(
      connection as never,
      makeConfig({ BACKUP_DIR: backupDir }) as never,
      { log: auditLog } as never,
    );

    const manifest = await service.performBackup();

    expect(manifest.collections).toHaveLength(2);
    expect(
      manifest.collections.find((c) => c.name === 'eleves')?.documentCount,
    ).toBe(2);
    expect(
      manifest.collections.find((c) => c.name === 'users')?.documentCount,
    ).toBe(1);
    expect(auditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'BACKUP.DAILY_SUCCESS',
        metadata: expect.objectContaining({
          collections: 2,
          totalDocuments: 3,
        }),
      }),
    );

    const manifestOnDisk = JSON.parse(
      await readFile(
        join(backupDir, manifest.timestamp, 'manifest.json'),
        'utf-8',
      ),
    );
    expect(manifestOnDisk.collections).toHaveLength(2);
  });

  it('valide une sauvegarde saine lors du test de restauration', async () => {
    const connection = makeConnection({
      eleves: [{ _id: '1' }, { _id: '2' }, { _id: '3' }],
    });
    const service = new BackupService(
      connection as never,
      makeConfig({ BACKUP_DIR: backupDir }) as never,
      { log: auditLog } as never,
    );

    await service.performBackup();
    auditLog.mockClear();
    await service.performRestoreTest();

    expect(auditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'RESTORE.TEST_SUCCESS' }),
    );
  });

  it('signale un échec si le nombre de documents relus diffère du manifeste', async () => {
    const connection = makeConnection({ eleves: [{ _id: '1' }, { _id: '2' }] });
    const service = new BackupService(
      connection as never,
      makeConfig({ BACKUP_DIR: backupDir }) as never,
      { log: auditLog } as never,
    );

    const manifest = await service.performBackup();
    // Corrompt le manifeste pour simuler une incohérence détectée au test de restauration.
    const manifestPath = join(backupDir, manifest.timestamp, 'manifest.json');
    const corrupted = JSON.parse(await readFile(manifestPath, 'utf-8'));
    corrupted.collections[0].documentCount = 99;
    await writeFile(manifestPath, JSON.stringify(corrupted), 'utf-8');

    auditLog.mockClear();
    await service.performRestoreTest();

    expect(auditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'RESTORE.TEST_FAILURE' }),
    );
  });

  it("ignore le test de restauration si aucune sauvegarde n'existe", async () => {
    const service = new BackupService(
      makeConnection({}) as never,
      makeConfig({ BACKUP_DIR: join(backupDir, 'inexistant') }) as never,
      { log: auditLog } as never,
    );

    await service.performRestoreTest();

    expect(auditLog).not.toHaveBeenCalled();
  });
  function serviceFor(connection: ReturnType<typeof makeConnection>) {
    return new BackupService(
      connection as never,
      makeConfig({
        BACKUP_DIR: backupDir,
        BACKUP_ENCRYPTION_KEY: 'a'.repeat(64),
      }) as never,
      { log: auditLog } as never,
    );
  }

  it('recommence toutes les collections avec une nouvelle session après SnapshotTooOld', async () => {
    const connection = makeConnection({ a: [{ _id: 'a' }], b: [{ _id: 'b' }] });
    const sessions: { endSession: jest.Mock }[] = [];
    jest.spyOn(connection, 'startSession').mockImplementation(async () => {
      const session = { endSession: jest.fn(async () => undefined) };
      sessions.push(session);
      return session;
    });
    const original = connection.db.collection;
    const reads: string[] = [];
    let failed = false;
    jest.spyOn(connection.db, 'collection').mockImplementation((name) => ({
      ...original(name),
      find: () => ({
        [Symbol.asyncIterator]: async function* () {
          reads.push(name);
          yield { _id: name };
          if (name === 'b' && !failed) {
            failed = true;
            throw Object.assign(new Error('Read timestamp too old'), {
              code: 239,
              codeName: 'SnapshotTooOld',
            });
          }
        },
        close: async () => undefined,
      }),
    }));
    const result = await serviceFor(connection).performBackup();
    expect(reads).toEqual(['a', 'b', 'a', 'b']);
    expect(sessions).toHaveLength(2);
    expect(sessions.every((s) => s.endSession.mock.calls.length === 1)).toBe(
      true,
    );
    expect(await readdir(backupDir)).toEqual([result.timestamp]);
    expect(auditLog).toHaveBeenCalledTimes(1);
    expect(auditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'BACKUP.DAILY_SUCCESS',
        metadata: expect.objectContaining({ attempts: 2 }),
      }),
    );
    await serviceFor(connection).performRestoreTest();
    expect(auditLog).toHaveBeenLastCalledWith(
      expect.objectContaining({ action: 'RESTORE.TEST_SUCCESS' }),
    );
  });

  it('borne les reprises et supprime toutes les archives partielles après échec persistant', async () => {
    const connection = makeConnection({ a: [] });
    const close = jest.fn(async () => undefined);
    const original = connection.db.collection('a');
    jest.spyOn(connection.db, 'collection').mockReturnValue({
      ...original,
      find: () => ({
        [Symbol.asyncIterator]: async function* () {
          yield { _id: 'partial' };
          throw Object.assign(new Error('snapshot expired'), { code: 239 });
        },
        close,
      }),
    });
    await expect(serviceFor(connection).performBackup()).rejects.toThrow(
      'snapshot expired',
    );
    expect(close).toHaveBeenCalledTimes(2);
    expect(await readdir(backupDir)).toEqual([]);
    expect(auditLog).toHaveBeenCalledTimes(1);
    expect(auditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'BACKUP.DAILY_FAILURE',
        metadata: expect.objectContaining({ attempts: 2 }),
      }),
    );
  });

  it('ne reprend pas une erreur différente et libère le verrou pour un prochain essai', async () => {
    const connection = makeConnection({ a: [{ _id: 'a' }] });
    const original = connection.startSession;
    const start = jest
      .spyOn(connection, 'startSession')
      .mockRejectedValueOnce(new Error('permission denied'));
    start.mockImplementationOnce(original);
    const service = serviceFor(connection);
    await expect(service.performBackup()).rejects.toThrow('permission denied');
    expect(start).toHaveBeenCalledTimes(1);
    expect(await readdir(backupDir)).toEqual([]);
    await expect(service.performBackup()).resolves.toMatchObject({
      format: 'ejson-v2',
    });
    expect(start).toHaveBeenCalledTimes(2);
  });

  it('partage la même sauvegarde entre deux appels concurrents', async () => {
    const connection = makeConnection({ a: [{ _id: 'a' }] });
    const start = jest.spyOn(connection, 'startSession');
    const service = serviceFor(connection);
    const first = service.performBackup();
    const second = service.performBackup();
    expect(first).toBe(second);
    const [a, b] = await Promise.all([first, second]);
    expect(a.timestamp).toBe(b.timestamp);
    expect(start).toHaveBeenCalledTimes(1);
    expect(auditLog).toHaveBeenCalledTimes(1);
    expect(await readdir(backupDir)).toEqual([a.timestamp]);
  });

  it('charge le catalogue avant de démarrer la session snapshot', async () => {
    const connection = makeConnection({ a: [{ _id: 'a' }], b: [{ _id: 'b' }] });
    const start = jest.spyOn(connection, 'startSession');
    const original = connection.db.collection;
    const list = jest.fn(async () => {
      expect(start).not.toHaveBeenCalled();
      return [{ key: { _id: 1 }, name: '_id_' }];
    });
    jest.spyOn(connection.db, 'collection').mockImplementation((name) => ({
      ...original(name),
      listIndexes: () => ({ toArray: list }),
    }));
    await serviceFor(connection).performBackup();
    expect(list).toHaveBeenCalledTimes(2);
    expect(start).toHaveBeenCalledTimes(1);
  });
});
