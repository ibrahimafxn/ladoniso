import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { createReadStream, createWriteStream } from 'node:fs';
import {
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { createGunzip, createGzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { join } from 'node:path';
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
}

interface BackupManifest {
  timestamp: string;
  collections: ManifestCollection[];
  durationMs: number;
}

/**
 * Sauvegarde automatisée + test de restauration — comble le manque relevé
 * par l'audit de sécurité interne (AUDIT-INTERNE-2026-001, point 7) :
 * `AdminService.getOperationalReadiness()` attendait des entrées d'audit
 * `BACKUP.SUCCESS` / `RESTORE.TEST_SUCCESS` qu'aucun mécanisme ne produisait.
 *
 * Chaque collection Mongo est exportée en NDJSON compressé (gzip natif Node,
 * pas de dépendance externe). Le test de restauration hebdomadaire relit
 * l'archive la plus récente et vérifie que chaque fichier est décompressable
 * et que son nombre de documents correspond au manifeste — une preuve
 * d'intégrité et de restaurabilité réelle, sans risquer d'écraser une base
 * de données de production avec une restauration complète automatisée.
 */
@Injectable()
export class BackupService {
  private readonly logger = new Logger(BackupService.name);
  private readonly backupDir: string;
  private readonly retentionDays: number;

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
  }

  /** Sauvegarde quotidienne — 01h30, hors heures de classe. */
  @Cron('30 1 * * *')
  async runDailyBackup(): Promise<void> {
    await this.performBackup();
  }

  /** Test de restauration hebdomadaire — dimanche 04h00. */
  @Cron('0 4 * * 0')
  async runWeeklyRestoreTest(): Promise<void> {
    await this.performRestoreTest();
  }

  async performBackup(): Promise<BackupManifest> {
    const startedAt = Date.now();
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dir = join(this.backupDir, timestamp);
    await mkdir(dir, { recursive: true });

    try {
      const collections = await this.listDataCollections();
      const manifestCollections: ManifestCollection[] = [];

      for (const name of collections) {
        const fileName = `${name}.ndjson.gz`;
        const documentCount = await this.dumpCollection(
          name,
          join(dir, fileName),
        );
        manifestCollections.push({ name, documentCount, fileName });
      }

      const durationMs = Date.now() - startedAt;
      const manifest: BackupManifest = {
        timestamp,
        collections: manifestCollections,
        durationMs,
      };
      await writeFile(
        join(dir, 'manifest.json'),
        JSON.stringify(manifest, null, 2),
        'utf-8',
      );

      await this.pruneOldBackups();

      const totalDocuments = manifestCollections.reduce(
        (sum, c) => sum + c.documentCount,
        0,
      );
      await this.adminAudit.log({
        ...SYSTEM_ACTOR,
        action: 'BACKUP.DAILY_SUCCESS',
        targetLabel: timestamp,
        metadata: {
          collections: manifestCollections.length,
          totalDocuments,
          durationMs,
          path: dir,
        },
      });
      this.logger.log(
        `Sauvegarde ${timestamp} réussie : ${manifestCollections.length} collections, ${totalDocuments} documents (${durationMs} ms)`,
      );
      return manifest;
    } catch (err) {
      const message = (err as Error).message;
      this.logger.error(`Échec de la sauvegarde ${timestamp} : ${message}`);
      await this.adminAudit.log({
        ...SYSTEM_ACTOR,
        action: 'BACKUP.DAILY_FAILURE',
        targetLabel: timestamp,
        metadata: { error: message },
      });
      throw err;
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

      for (const col of manifest.collections) {
        const actualCount = await this.countNdjsonGzipLines(
          join(latestDir, col.fileName),
        );
        if (actualCount !== col.documentCount) {
          throw new Error(
            `Incohérence sur la collection "${col.name}" : ${actualCount} document(s) relu(s), ${col.documentCount} attendu(s)`,
          );
        }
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
    if (!db) return [];
    const collections = await db.listCollections().toArray();
    return collections
      .map((c) => c.name)
      .filter((name) => !name.startsWith('system.'))
      .sort();
  }

  private async dumpCollection(
    name: string,
    filePath: string,
  ): Promise<number> {
    const db = this.connection.db;
    if (!db) return 0;
    const cursor = db.collection(name).find({}, { batchSize: 500 });
    let count = 0;

    async function* toNdjsonLines() {
      for await (const doc of cursor) {
        count++;
        yield JSON.stringify(doc) + '\n';
      }
    }

    await pipeline(
      Readable.from(toNdjsonLines()),
      createGzip(),
      createWriteStream(filePath),
    );
    return count;
  }

  private async countNdjsonGzipLines(filePath: string): Promise<number> {
    const source = createReadStream(filePath);
    const gunzip = createGunzip();
    source.on('error', (err) => gunzip.destroy(err));
    source.pipe(gunzip);

    let count = 0;
    let leftover = '';
    for await (const chunk of gunzip) {
      leftover += (chunk as Buffer).toString('utf-8');
      const lines = leftover.split('\n');
      leftover = lines.pop() ?? '';
      for (const line of lines) {
        if (line.trim().length === 0) continue;
        JSON.parse(line); // lève une erreur si la ligne est corrompue
        count++;
      }
    }
    if (leftover.trim().length > 0) {
      JSON.parse(leftover);
      count++;
    }
    return count;
  }

  private async findLatestBackupDir(): Promise<string | null> {
    try {
      const entries = await readdir(this.backupDir, { withFileTypes: true });
      const dirs = entries
        .filter((e) => e.isDirectory())
        .map((e) => e.name)
        .sort();
      const latest = dirs.at(-1);
      return latest ? join(this.backupDir, latest) : null;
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
