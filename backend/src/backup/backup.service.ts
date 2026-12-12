import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection, mongo } from 'mongoose';
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomUUID,
  createHash,
} from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import {
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
  appendFile,
  open,
} from 'node:fs/promises';
import { createGunzip, createGzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { AdminAuditService } from '../admin/admin-audit.service';

/** Identité utilisée pour les entrées d'audit générées par les jobs planifiés (pas d'utilisateur humain). */
const SYSTEM_ACTOR = {
  actorEmail: 'system@doniso.ci',
  actorId: 'system-backup-cron',
  actorRoles: ['SYSTEM'],
};

interface ManifestCollection {
  name: string;
  documentCount: number;
  fileName: string;
  indexes?: Record<string, unknown>[];
  sha256?: string;
  encrypted?: boolean;
}

interface BackupManifest {
  timestamp: string;
  collections: ManifestCollection[];
  durationMs: number;
  format?: 'ejson-v2';
}

/**
 * Sauvegarde automatisée + test de restauration — comble le manque relevé
 * par l'audit de sécurité interne (AUDIT-INTERNE-2026-001, point 7) :
 * `AdminService.getOperationalReadiness()` attendait des entrées d'audit
 * `BACKUP.SUCCESS` / `RESTORE.TEST_SUCCESS` qu'aucun mécanisme ne produisait.
 *
 * Chaque collection Mongo est exportée en Extended JSON compressé (gzip natif Node,
 * pas de dépendance externe). Le test de restauration hebdomadaire relit
 * l'archive la plus récente et vérifie que chaque fichier est décompressable
 * puis réinsère les documents et index dans une base temporaire isolée — une preuve
 * d'intégrité et de restaurabilité réelle, sans risquer d'écraser une base
 * de données de production avec une restauration complète automatisée.
 */
@Injectable()
export class BackupService implements OnModuleInit {
  private readonly logger = new Logger(BackupService.name);
  private readonly backupDir: string;
  private readonly retentionDays: number;
  private readonly backupKey: Buffer | null;
  private backupInFlight: Promise<BackupManifest> | null = null;

  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly config: ConfigService,
    private readonly adminAudit: AdminAuditService,
  ) {
    this.backupDir = this.config.get<string>(
      'BACKUP_DIR',
      join(process.cwd(), 'backups'),
    );
    this.retentionDays = this.config.get<number>('BACKUP_RETENTION_DAYS', 30);
    const key = this.config.get<string>('BACKUP_ENCRYPTION_KEY');
    if (key && !/^[a-f0-9]{64}$/i.test(key))
      throw new Error(
        'BACKUP_ENCRYPTION_KEY doit être une clé hexadécimale de 256 bits',
      );
    if (this.config.get('NODE_ENV') === 'production' && !key)
      throw new Error('Production : BACKUP_ENCRYPTION_KEY obligatoire');
    this.backupKey = key ? Buffer.from(key, 'hex') : null;
  }

  async onModuleInit(): Promise<void> {
    if (this.config.get('NODE_ENV') !== 'production') return;
    await mkdir(this.backupDir, { recursive: true, mode: 0o700 });
    const probe = join(this.backupDir, `.write-check-${randomUUID()}`);
    const handle = await open(probe, 'wx', 0o600);
    try {
      await handle.writeFile('backup storage check');
      await handle.sync();
    } finally {
      await handle.close();
      await rm(probe, { force: true });
    }
  }

  /** Sauvegarde quotidienne — 01h30, hors heures de classe. */
  @Cron('30 1 * * *', { name: 'daily-backup', waitForCompletion: true })
  async runDailyBackup(): Promise<void> {
    await this.performBackup();
  }

  /** Test de restauration hebdomadaire — dimanche 04h00. */
  @Cron('0 4 * * 0', { name: 'weekly-restore-test', waitForCompletion: true })
  async runWeeklyRestoreTest(): Promise<void> {
    await this.performRestoreTest();
  }

  performBackup(): Promise<BackupManifest> {
    // Même instance : un second appel rejoint le travail en cours.
    if (this.backupInFlight) return this.backupInFlight;
    this.backupInFlight = this.performBackupWithRetry().finally(() => {
      this.backupInFlight = null;
    });
    return this.backupInFlight;
  }

  private async performBackupWithRetry(): Promise<BackupManifest> {
    const startedAt = Date.now();
    let attempt = 0;
    try {
      let manifest: BackupManifest;
      for (;;) {
        attempt++;
        try {
          manifest = await this.exportSnapshot(startedAt);
          break;
        } catch (error: unknown) {
          const details = error as { code?: number; codeName?: string };
          if (
            attempt >= 2 ||
            (details.code !== 239 && details.codeName !== 'SnapshotTooOld')
          )
            throw error;
          this.logger.warn(
            'Instantané MongoDB expiré : archive partielle supprimée, reprise complète avec un nouvel instantané (2/2).',
          );
        }
      }
      await this.pruneOldBackups();
      const totalDocuments = manifest.collections.reduce(
        (sum, c) => sum + c.documentCount,
        0,
      );
      await this.adminAudit.log({
        ...SYSTEM_ACTOR,
        action: 'BACKUP.DAILY_SUCCESS',
        targetLabel: manifest.timestamp,
        metadata: {
          collections: manifest.collections.length,
          totalDocuments,
          durationMs: manifest.durationMs,
          path: join(this.backupDir, manifest.timestamp),
          attempts: attempt,
        },
      });
      this.logger.log(
        `Sauvegarde ${manifest.timestamp} réussie : ${manifest.collections.length} collections, ${totalDocuments} documents (${manifest.durationMs} ms, ${attempt} tentative(s))`,
      );
      return manifest;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Échec de la sauvegarde après ${attempt} tentative(s) : ${message}`,
      );
      await this.adminAudit.log({
        ...SYSTEM_ACTOR,
        action: 'BACKUP.DAILY_FAILURE',
        targetLabel: new Date(startedAt).toISOString(),
        metadata: { error: message, attempts: attempt },
      });
      throw error;
    }
  }

  private async exportSnapshot(startedAt: number): Promise<BackupManifest> {
    // UUID évite les collisions entre deux sauvegardes très rapprochées.
    const timestamp = `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID()}`;
    const dir = join(this.backupDir, timestamp);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    let session: mongo.ClientSession | undefined;
    try {
      // Les index ne participent pas aux lectures snapshot : ne pas consommer
      // la fenêtre d'historique pour ces allers-retours de catalogue.
      const collections = await this.listDataCollections();
      const manifestCollections: ManifestCollection[] = [];
      for (const name of collections) {
        const indexes = await this.connection
          .db!.collection(name)
          .listIndexes()
          .toArray();
        manifestCollections.push({
          name,
          documentCount: 0,
          fileName: `${name}.ndjson.gz${this.backupKey ? '.enc' : ''}`,
          indexes,
          encrypted: !!this.backupKey,
        });
      }
      session = await this.connection.startSession({ snapshot: true });
      try {
        // Une seule session pour toutes les collections : conserver la
        // cohérence inter-collections, y compris lors d'une reprise.
        for (const col of manifestCollections) {
          col.documentCount = await this.dumpCollection(
            col.name,
            join(dir, col.fileName),
            session,
          );
        }
      } finally {
        await session.endSession();
        session = undefined;
      }
      // Empreintes et publication après la fermeture de l'instantané.
      for (const col of manifestCollections) {
        col.sha256 = await this.fileHash(join(dir, col.fileName));
      }
      const manifest: BackupManifest = {
        timestamp,
        format: 'ejson-v2',
        collections: manifestCollections,
        durationMs: Date.now() - startedAt,
      };
      await writeFile(
        join(dir, 'manifest.json'),
        JSON.stringify(manifest, null, 2),
        {
          encoding: 'utf-8',
          mode: 0o600,
        },
      );
      return manifest;
    } catch (error: unknown) {
      // Ne jamais laisser une archive partielle passer pour restaurable.
      await rm(dir, { recursive: true, force: true });
      throw error;
    } finally {
      if (session) await session.endSession();
    }
  }

  async performRestoreTest(): Promise<void> {
    const startedAt = Date.now();
    const latestDir = await this.findLatestBackupDir();
    if (!latestDir) {
      this.logger.warn(
        'Test de restauration ignoré : aucune sauvegarde disponible.',
      );
      return;
    }

    try {
      const manifestRaw = await readFile(
        join(latestDir, 'manifest.json'),
        'utf-8',
      );
      const manifest = JSON.parse(manifestRaw) as BackupManifest;

      if (manifest.format !== 'ejson-v2')
        throw new Error(
          'Ancienne archive JSON : intégrité uniquement, pas de preuve de restauration BSON.',
        );
      const restoreName = `doniso_restore_test_${randomUUID().replace(/-/g, '')}`;
      const target = this.connection.useDb(restoreName, { useCache: false });
      let createdForTest = false;
      try {
        if ((await target.db!.listCollections().toArray()).length)
          throw new Error('La base de restauration doit être vide');
        createdForTest = true;
        for (const col of manifest.collections) {
          if (
            !/^[a-zA-Z0-9_.-]+$/.test(col.name) ||
            col.name.startsWith('system.') ||
            col.fileName !==
              `${col.name}.ndjson.gz${col.encrypted ? '.enc' : ''}`
          )
            throw new Error('Manifeste de sauvegarde invalide');
          const file = join(latestDir, col.fileName);
          if (!col.sha256 || (await this.fileHash(file)) !== col.sha256)
            throw new Error(`Empreinte invalide : ${col.name}`);
          await target.db!.createCollection(col.name);
          const collection = target.db!.collection(col.name);
          let batch: Record<string, unknown>[] = [];
          for await (const document of this.readDocuments(
            file,
            !!col.encrypted,
          )) {
            batch.push(document);
            if (batch.length >= 500) {
              await collection.insertMany(batch);
              batch = [];
            }
          }
          if (batch.length) await collection.insertMany(batch);
          const actualCount = await collection.countDocuments();
          if (actualCount !== col.documentCount)
            throw new Error(
              `Incohérence sur la collection "${col.name}" : ${actualCount} documents, ${col.documentCount} attendus`,
            );
          for (const index of col.indexes ?? []) {
            const { key, v: _version, ns: _namespace, ...options } = index;
            if (options.name === '_id_') continue;
            await collection.createIndex(
              key as mongo.IndexSpecification,
              options,
            );
          }
        }
      } finally {
        // Only this randomly named, explicitly created test database is dropped.
        if (createdForTest) await target.dropDatabase();
        await (
          this.connection as Connection & {
            removeDb(name: string): Promise<void>;
          }
        ).removeDb(restoreName);
      }

      const durationMs = Date.now() - startedAt;
      await this.adminAudit.log({
        ...SYSTEM_ACTOR,
        action: 'RESTORE.TEST_SUCCESS',
        targetLabel: manifest.timestamp,
        metadata: { collections: manifest.collections.length, durationMs },
      });
      this.logger.log(
        `Test de restauration réussi sur la sauvegarde ${manifest.timestamp}`,
      );
    } catch (err) {
      const message = (err as Error).message;
      this.logger.error(`Échec du test de restauration : ${message}`);
      await this.adminAudit.log({
        ...SYSTEM_ACTOR,
        action: 'RESTORE.TEST_FAILURE',
        targetLabel: latestDir,
        metadata: { error: message },
      });
    }
  }

  private async listDataCollections(): Promise<string[]> {
    const db = this.connection.db;
    if (!db) throw new Error('Connexion MongoDB indisponible');
    const collections = await db.listCollections().toArray();
    return collections
      .map((c) => c.name)
      .filter((name) => !name.startsWith('system.'))
      .sort();
  }

  private async dumpCollection(
    name: string,
    filePath: string,
    session: mongo.ClientSession,
  ): Promise<number> {
    const db = this.connection.db;
    if (!db) throw new Error('Connexion MongoDB indisponible');
    const cursor = db.collection(name).find({}, { batchSize: 500, session });
    let count = 0;

    async function* toNdjsonLines() {
      // Regrouper les lignes évite un passage dans gzip/chiffrement par document.
      let lines: string[] = [];
      let bytes = 0;
      for await (const doc of cursor) {
        count++;
        const line = mongo.BSON.EJSON.stringify(doc, { relaxed: false }) + '\n';
        lines.push(line);
        bytes += Buffer.byteLength(line);
        if (bytes >= 256 * 1024) {
          yield lines.join('');
          lines = [];
          bytes = 0;
        }
      }
      if (lines.length) yield lines.join('');
    }

    try {
      if (this.backupKey) {
        const iv = randomBytes(12);
        const cipher = createCipheriv('aes-256-gcm', this.backupKey, iv);
        const output = createWriteStream(filePath, { mode: 0o600 });
        output.write(Buffer.concat([Buffer.from('DNS2'), iv]));
        await pipeline(
          Readable.from(toNdjsonLines()),
          createGzip({ level: 1 }),
          cipher,
          output,
        );
        await appendFile(filePath, cipher.getAuthTag());
      } else {
        await pipeline(
          Readable.from(toNdjsonLines()),
          createGzip({ level: 1 }),
          createWriteStream(filePath, { mode: 0o600 }),
        );
      }
    } finally {
      await cursor.close();
    }

    return count;
  }

  private async fileHash(path: string): Promise<string> {
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(path)) hash.update(chunk);
    return hash.digest('hex');
  }

  private async *readDocuments(
    path: string,
    encrypted: boolean,
  ): AsyncGenerator<Record<string, unknown>> {
    const gunzip = createGunzip();
    let completion: Promise<void>;
    if (encrypted) {
      if (!this.backupKey) throw new Error('Clé de sauvegarde absente');
      const handle = await open(path, 'r');
      const info = await handle.stat();
      const header = Buffer.alloc(16),
        tag = Buffer.alloc(16);
      try {
        await handle.read(header, 0, 16, 0);
        await handle.read(tag, 0, 16, info.size - 16);
      } finally {
        await handle.close();
      }
      if (header.subarray(0, 4).toString() !== 'DNS2')
        throw new Error('Format chiffré inconnu');
      const decipher = createDecipheriv(
        'aes-256-gcm',
        this.backupKey,
        header.subarray(4),
      );
      decipher.setAuthTag(tag);
      completion = pipeline(
        createReadStream(path, { start: 16, end: info.size - 17 }),
        decipher,
        gunzip,
      );
    } else {
      completion = pipeline(createReadStream(path), gunzip);
    }
    // Attach a rejection handler immediately; consumption below propagates errors.
    void completion.catch(() => undefined);
    let leftover = '';
    const decoder = new StringDecoder('utf8');
    for await (const chunk of gunzip) {
      leftover += decoder.write(chunk as Buffer);
      const lines = leftover.split('\n');
      leftover = lines.pop() ?? '';
      for (const line of lines)
        if (line.trim())
          yield mongo.BSON.EJSON.parse(line, { relaxed: false }) as Record<
            string,
            unknown
          >;
    }
    leftover += decoder.end();
    if (leftover.trim())
      yield mongo.BSON.EJSON.parse(leftover, { relaxed: false }) as Record<
        string,
        unknown
      >;
    await completion;
  }

  private async findLatestBackupDir(): Promise<string | null> {
    try {
      const entries = await readdir(this.backupDir, { withFileTypes: true });
      const dirs = entries
        .filter((e) => e.isDirectory())
        .map((e) => e.name)
        .sort();
      for (const name of dirs.reverse()) {
        const candidate = join(this.backupDir, name);
        try {
          if ((await stat(join(candidate, 'manifest.json'))).isFile())
            return candidate;
        } catch {
          /* archive incomplète */
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  private async pruneOldBackups(): Promise<void> {
    try {
      const entries = await readdir(this.backupDir, { withFileTypes: true });
      const cutoff = Date.now() - this.retentionDays * 24 * 60 * 60 * 1000;
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const dirPath = join(this.backupDir, entry.name);
        const info = await stat(dirPath);
        if (info.mtimeMs < cutoff) {
          await rm(dirPath, { recursive: true, force: true });
          this.logger.log(`Sauvegarde expirée supprimée : ${entry.name}`);
        }
      }
    } catch (err) {
      this.logger.warn(
        `Purge des anciennes sauvegardes ignorée : ${(err as Error).message}`,
      );
    }
  }
}
