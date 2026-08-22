import {
  Injectable,
  OnModuleInit,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as Minio from 'minio';
import type { Readable } from 'stream';
import { randomUUID } from 'node:crypto';

@Injectable()
export class UploadService implements OnModuleInit {
  private client: Minio.Client;
  private bucket: string;

  constructor(private config: ConfigService) {
    this.client = new Minio.Client({
      endPoint: this.config.getOrThrow<string>('MINIO_ENDPOINT'),
      port: parseInt(this.config.getOrThrow<string>('MINIO_PORT'), 10),
      useSSL: this.config.get<string>('MINIO_USE_SSL') === 'true',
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
        await this.client.makeBucket(this.bucket, 'eu-west-1');
      }
    } catch {
      console.warn(
        '[UploadService] MinIO non disponible — les uploads seront inactifs',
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
    } catch {
      throw new InternalServerErrorException(
        "Erreur lors de l'upload de la photo",
      );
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
    } catch {
      throw new InternalServerErrorException(
        "Erreur lors de l'upload du fichier",
      );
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
}
