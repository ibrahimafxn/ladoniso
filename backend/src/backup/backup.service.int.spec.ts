import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createConnection, Connection, Types, mongo } from 'mongoose';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BackupService } from './backup.service';

describe('Sauvegarde chiffrée et vraie restauration isolée', () => {
  jest.setTimeout(120_000);
  let replica: MongoMemoryReplSet | undefined;
  let connection: Connection;
  let directory: string;
  beforeAll(async () => {
    replica = await MongoMemoryReplSet.create({
      replSet: { count: 1 },
      instanceOpts: [{ ip: '127.0.0.1', launchTimeout: 60_000 }],
    });
    const uri = replica.getUri('backup_source');
    if (!uri.startsWith('mongodb://127.0.0.1:'))
      throw new Error('Base non locale');
    connection = await createConnection(uri).asPromise();
    directory = await mkdtemp(join(tmpdir(), 'doniso-backup-integration-'));
  });
  afterAll(async () => {
    await connection?.close();
    await replica?.stop();
    if (directory) await rm(directory, { recursive: true, force: true });
  });
  it('restaure les ObjectId, dates, décimaux et index sans toucher à la source', async () => {
    const source = connection.db!.collection('eleves');
    const id = new Types.ObjectId(),
      date = new Date('2020-03-01T00:00:00Z');
    await source.insertOne({
      _id: id,
      nom: 'Élève confidentiel',
      naissance: date,
      montant: mongo.Decimal128.fromString('12.50'),
      code: 'A1',
    });
    // Plusieurs lots de curseur et plusieurs blocs de 256 Kio, avec UTF-8.
    await source.insertMany(
      Array.from({ length: 5000 }, (_, index) => ({
        code: `B${index}`,
        nom: 'Élève — données de test '.repeat(20),
      })),
    );
    await source.createIndex({ code: 1 }, { unique: true });
    const audit = jest.fn(async () => undefined);
    const values: Record<string, unknown> = {
      BACKUP_DIR: directory,
      BACKUP_ENCRYPTION_KEY: 'a53bf170e8c4269d'.repeat(4),
    };
    const service = new BackupService(
      connection,
      {
        get: (name: string, fallback?: unknown) => values[name] ?? fallback,
      } as never,
      { log: audit } as never,
    );
    const original = connection.useDb.bind(connection);
    let inspected = false;
    jest.spyOn(connection, 'useDb').mockImplementation((name, options) => {
      expect(name).toMatch(/^doniso_restore_test_/);
      const target = original(name, options);
      const drop = target.dropDatabase.bind(target);
      jest.spyOn(target, 'dropDatabase').mockImplementation(async () => {
        const restored = await target
          .db!.collection('eleves')
          .findOne({ _id: id });
        expect(restored!.naissance).toBeInstanceOf(Date);
        expect(restored!.montant.toString()).toBe('12.50');
        const indexes = await target
          .db!.collection('eleves')
          .listIndexes()
          .toArray();
        expect(
          indexes.some((index) => index.unique && index.key.code === 1),
        ).toBe(true);
        inspected = true;
        return drop();
      });
      return target;
    });
    const manifest = await service.performBackup();
    const bytes = await readFile(
      join(directory, manifest.timestamp, manifest.collections[0].fileName),
    );
    expect(bytes.subarray(0, 4).toString()).toBe('DNS2');
    expect(bytes.includes(Buffer.from('confidentiel'))).toBe(false);
    await service.performRestoreTest();
    expect(inspected).toBe(true);
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'RESTORE.TEST_SUCCESS' }),
    );
    expect(await source.countDocuments()).toBe(5001);
    expect(
      (
        await connection.getClient().db('admin').admin().listDatabases()
      ).databases.some((db) => db.name.startsWith('doniso_restore_test_')),
    ).toBe(false);
  });
});
