import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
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
        find: () => data[name],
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
});
