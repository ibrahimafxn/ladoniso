import {
  Injectable,
  OnModuleInit,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as Minio from 'minio';
import type { Readable } from 'stream';
import { randomUUID } from 'node:crypto';

@Injectable()
export class UploadService implements OnModuleInit {
  private readonly logger = new Logger(UploadService.name);
  private client: Minio.Client;
  private bucket: string;

  constructor(private config: ConfigService) {
    const endpoint = this.resolveEndpointConfig();
    this.client = new Minio.Client({
      endPoint: endpoint.endPoint,
      ...(endpoint.port ? { port: endpoint.port } : {}),
      useSSL: endpoint.useSSL,
      accessKey: this.config.getOrThrow<string>('MINIO_ACCESS_KEY'),
      secretKey: this.config.getOrThrow<string>('MINIO_SECRET_KEY'),
      region: this.config.get<string>('MINIO_REGION') ?? 'auto',
    });
    this.bucket = this.config.getOrThrow<string>('MINIO_BUCKET_PHOTOS');
  }

  async onModuleInit() {
    try {
      const exists = await this.client.bucketExists(this.bucket);
      if (!exists) {
        await this.client.makeBucket(
          this.bucket,
          this.config.get<string>('MINIO_REGION')?.trim() || 'eu-west-1',
        );
      }
    } catch (error) {
      this.logger.warn(
        `Stockage fichiers indisponible au démarrage bucket=${this.bucket} cause=${this.errorSummary(error)}`,
      );
    }
  }

  async uploadPhoto(
    eleveId: string,
    ecoleId: string,
    buffer: Buffer,
    mimeType: string,
  ): Promise<string> {
    const ext = mimeType.split('/')[1] ?? 'jpg';
    const objectPath = `${ecoleId}/${eleveId}/photo.${ext}`;

    try {
      await this.client.putObject(
        this.bucket,
        objectPath,
        buffer,
        buffer.length,
        {
          'Content-Type': mimeType,
        },
      );
      return objectPath;
    } catch (error) {
      this.logger.error(
        `Upload photo échoué bucket=${this.bucket} object=${objectPath} mime=${mimeType} size=${buffer.length} cause=${this.errorSummary(error)}`,
      );
      throw this.stockageIndisponible();
    }
  }

  async uploadFile(
    objectPath: string,
    buffer: Buffer,
    mimeType: string,
  ): Promise<string> {
    try {
      await this.client.putObject(
        this.bucket,
        objectPath,
        buffer,
        buffer.length,
        {
          'Content-Type': mimeType,
        },
      );
      return objectPath;
    } catch (error) {
      this.logger.error(
        `Upload fichier échoué bucket=${this.bucket} object=${objectPath} mime=${mimeType} size=${buffer.length} cause=${this.errorSummary(error)}`,
      );
      throw this.stockageIndisponible();
    }
  }

  async getSignedUrl(
    objectPath: string,
    expirySeconds = 604800,
  ): Promise<string> {
    const publicBase = this.config.get<string>('MINIO_PUBLIC_URL');
    if (publicBase) {
      return `${publicBase.replace(/\/$/, '')}/${objectPath}`;
    }
    return this.client.presignedGetObject(
      this.bucket,
      objectPath,
      expirySeconds,
    );
  }

  /**
   * Vérifie le droit S3/MinIO `DeleteObject` AVANT de toucher aux documents
   * réels d'un dossier.
   *
   * Supprimer une clé inexistante est sans effet mais exige le même droit IAM
   * qu'une vraie suppression. Si la policy MinIO est incomplète, l'opération
   * échoue ici et le dossier reste intégralement intact.
   */
  async verifierDroitSuppression(): Promise<void> {
    const probePath = `_system/delete-probe/${randomUUID()}`;
    await this.client.removeObject(this.bucket, probePath);
  }

  async deletePhoto(objectPath: string): Promise<void> {
    await this.client.removeObject(this.bucket, objectPath);
  }

  async getObjectStream(objectPath: string): Promise<Readable> {
    return this.client.getObject(this.bucket, objectPath);
  }

  private resolveEndpointConfig(): {
    endPoint: string;
    port?: number;
    useSSL: boolean;
  } {
    const rawEndpoint = this.config.getOrThrow<string>('MINIO_ENDPOINT').trim();
    const configuredSsl = this.config.get<string>('MINIO_USE_SSL') === 'true';
    const configuredPort = this.parsePort(this.config.get<string>('MINIO_PORT'));

    if (/^https?:\/\//i.test(rawEndpoint)) {
      const url = new URL(rawEndpoint);
      return {
        endPoint: url.hostname,
        port: this.parsePort(url.port) ?? configuredPort,
        useSSL: url.protocol === 'https:',
      };
    }

    const parsed = new URL(`${configuredSsl ? 'https' : 'http'}://${rawEndpoint}`);
    return {
      endPoint: parsed.hostname,
      port: this.parsePort(parsed.port) ?? configuredPort,
      useSSL: configuredSsl,
    };
  }

  private parsePort(value?: string | null): number | undefined {
    const trimmed = value?.trim();
    if (!trimmed) return undefined;
    const port = Number.parseInt(trimmed, 10);
    return Number.isInteger(port) && port > 0 ? port : undefined;
  }

  private stockageIndisponible(): ServiceUnavailableException {
    return new ServiceUnavailableException(
      "Le stockage des fichiers est temporairement indisponible. Réessayez dans quelques minutes ou contactez l'école.",
    );
  }

  private errorSummary(error: unknown): string {
    if (error instanceof Error) return `${error.name}: ${error.message}`;
    return String(error);
  }
}
