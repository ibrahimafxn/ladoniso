import { Test, TestingModule } from '@nestjs/testing';
import { UploadService } from './upload.service';
import { ConfigService } from '@nestjs/config';
import { ServiceUnavailableException } from '@nestjs/common';
import { Readable } from 'node:stream';

// Mock du client MinIO
const mockMinioClient = {
  bucketExists: jest.fn(),
  makeBucket: jest.fn(),
  putObject: jest.fn(),
  presignedGetObject: jest.fn(),
  removeObject: jest.fn(),
  removeObjects: jest.fn(),
  listObjectsV2: jest.fn(),
  statObject: jest.fn(),
};

jest.mock('minio', () => ({
  Client: jest.fn().mockImplementation(() => mockMinioClient),
}));

describe('UploadService', () => {
  let service: UploadService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UploadService,
        {
          provide: ConfigService,
          useValue: {
            getOrThrow: (key: string) => {
              const config: Record<string, string> = {
                MINIO_ENDPOINT: 'localhost',
                MINIO_PORT: '9000',
                MINIO_USE_SSL: 'false',
                MINIO_ACCESS_KEY: 'minioadmin',
                MINIO_SECRET_KEY: 'minioadmin',
                MINIO_BUCKET_PHOTOS: 'ent-photos',
              };
              return config[key] ?? '';
            },
            get: (key: string) => (key === 'MINIO_USE_SSL' ? 'false' : ''),
          },
        },
      ],
    }).compile();

    service = module.get<UploadService>(UploadService);
    jest.clearAllMocks();
  });

  it('configure useSSL=true si MINIO_USE_SSL vaut "true"', () => {
    const Minio = require('minio');
    const configWithSSL = {
      getOrThrow: (key: string) => {
        const map: Record<string, string> = {
          MINIO_ENDPOINT: 'localhost',
          MINIO_PORT: '9000',
          MINIO_ACCESS_KEY: 'key',
          MINIO_SECRET_KEY: 'secret',
          MINIO_BUCKET_PHOTOS: 'bucket',
          MINIO_USE_SSL: 'true',
        };
        return map[key] ?? '';
      },
      get: (key: string) => (key === 'MINIO_USE_SSL' ? 'true' : ''),
    };
    new UploadService(
      configWithSSL as unknown as import('@nestjs/config').ConfigService,
    );
    expect(Minio.Client).toHaveBeenCalledWith(
      expect.objectContaining({ useSSL: true }),
    );
  });

  it('accepte un endpoint S3/R2 complet avec protocole et sans port séparé', () => {
    const Minio = require('minio');
    new UploadService({
      getOrThrow: (key: string) => {
        const map: Record<string, string> = {
          MINIO_ENDPOINT: 'https://account.r2.cloudflarestorage.com',
          MINIO_ACCESS_KEY: 'key',
          MINIO_SECRET_KEY: 'secret',
          MINIO_BUCKET_PHOTOS: 'bucket',
        };
        return map[key] ?? '';
      },
      get: () => '',
    } as unknown as ConfigService);

    expect(Minio.Client).toHaveBeenCalledWith(
      expect.objectContaining({
        endPoint: 'account.r2.cloudflarestorage.com',
        useSSL: true,
      }),
    );
    expect(Minio.Client).toHaveBeenCalledWith(
      expect.not.objectContaining({ port: expect.anything() }),
    );
  });

  describe('onModuleInit', () => {
    it("crée le bucket s'il n'existe pas", async () => {
      mockMinioClient.bucketExists.mockResolvedValueOnce(false);
      mockMinioClient.makeBucket.mockResolvedValueOnce(undefined);
      await service.onModuleInit();
      expect(mockMinioClient.makeBucket).toHaveBeenCalledWith(
        'ent-photos',
        'eu-west-1',
      );
    });

    it("ne crée pas le bucket s'il existe déjà", async () => {
      mockMinioClient.bucketExists.mockResolvedValueOnce(true);
      await service.onModuleInit();
      expect(mockMinioClient.makeBucket).not.toHaveBeenCalled();
    });
  });

  describe('uploadPhoto', () => {
    it('upload une photo et retourne le chemin objet (JPEG)', async () => {
      mockMinioClient.putObject.mockResolvedValueOnce({});
      const path = await service.uploadPhoto(
        'eleve1',
        'ecole1',
        Buffer.from('data'),
        'image/jpeg',
      );
      expect(path).toBe('ecole1/eleve1/photo.jpeg');
      expect(mockMinioClient.putObject).toHaveBeenCalled();
    });

    it('utilise "jpg" comme extension par défaut si mimetype sans slash', async () => {
      mockMinioClient.putObject.mockResolvedValueOnce({});
      // 'jpeg'.split('/')[1] === undefined → fallback 'jpg'
      const path = await service.uploadPhoto(
        'e1',
        'ec1',
        Buffer.from('data'),
        'jpeg',
      );
      expect(path).toBe('ec1/e1/photo.jpg');
    });

    it("lève ServiceUnavailableException si l'upload échoue", async () => {
      mockMinioClient.putObject.mockRejectedValueOnce(new Error('S3 error'));
      await expect(
        service.uploadPhoto('e1', 'ecole1', Buffer.from('data'), 'image/jpeg'),
      ).rejects.toThrow(ServiceUnavailableException);
    });
  });

  describe('getSignedUrl', () => {
    it('retourne une URL signée', async () => {
      mockMinioClient.presignedGetObject.mockResolvedValueOnce(
        'https://minio/signed',
      );
      const url = await service.getSignedUrl('ecole1/eleve1/photo.jpeg');
      expect(url).toBe('https://minio/signed');
    });

    it("retourne l'URL publique configurée", async () => {
      const serviceWithPublicUrl = new UploadService({
        getOrThrow: (key: string) => {
          const map: Record<string, string> = {
            MINIO_ENDPOINT: 'https://account.r2.cloudflarestorage.com',
            MINIO_ACCESS_KEY: 'key',
            MINIO_SECRET_KEY: 'secret',
            MINIO_BUCKET_PHOTOS: 'bucket',
          };
          return map[key] ?? '';
        },
        get: (key: string) =>
          key === 'MINIO_PUBLIC_URL' ? 'https://pub.example.test/' : '',
      } as unknown as ConfigService);

      const url = await serviceWithPublicUrl.getSignedUrl(
        'schools/school-a/branding/logo.png',
      );

      expect(url).toBe(
        'https://pub.example.test/schools/school-a/branding/logo.png',
      );
    });

    it("indique qu'un objet existe", async () => {
      mockMinioClient.statObject.mockResolvedValueOnce({});

      await expect(service.objectExists('ecole1/logo.png')).resolves.toBe(true);
      expect(mockMinioClient.statObject).toHaveBeenCalledWith(
        'ent-photos',
        'ecole1/logo.png',
      );
    });

    it("retourne false si l'objet est absent", async () => {
      mockMinioClient.statObject.mockRejectedValueOnce({ code: 'NotFound' });

      await expect(service.objectExists('ecole1/logo.png')).resolves.toBe(
        false,
      );
    });
  });

  describe('deletePhoto', () => {
    it("supprime l'objet MinIO", async () => {
      mockMinioClient.removeObject.mockResolvedValueOnce(undefined);
      await service.deletePhoto('ecole1/eleve1/photo.jpeg');
      expect(mockMinioClient.removeObject).toHaveBeenCalledWith(
        'ent-photos',
        'ecole1/eleve1/photo.jpeg',
      );
    });
  });

  describe('deleteSchoolObjects', () => {
    it('supprime les objets par préfixes sans charger tout le bucket', async () => {
      mockMinioClient.removeObject.mockResolvedValue(undefined);
      mockMinioClient.removeObjects.mockResolvedValue([]);
      mockMinioClient.listObjectsV2.mockImplementation(
        (_bucket: string, prefix: string) =>
          Readable.from(
            prefix === 'ecole1/'
              ? [{ name: 'ecole1/logo.png' }, { name: 'ecole1/file.pdf' }]
              : [],
          ),
      );

      await expect(
        service.deleteSchoolObjects('ecole1', [
          'justificatifs-versement/dossier1/',
        ]),
      ).resolves.toBe(2);
      expect(mockMinioClient.removeObjects).toHaveBeenCalledWith('ent-photos', [
        'ecole1/logo.png',
        'ecole1/file.pdf',
      ]);
      expect(mockMinioClient.listObjectsV2).toHaveBeenCalledWith(
        'ent-photos',
        'justificatifs-versement/dossier1/',
        true,
      );
      expect(mockMinioClient.removeObject).not.toHaveBeenCalled();
    });

    it('signale les suppressions MinIO incomplètes', async () => {
      mockMinioClient.removeObject.mockResolvedValue(undefined);
      mockMinioClient.removeObjects.mockResolvedValue([
        { Error: { Key: 'ecole1/logo.png' } },
      ]);
      mockMinioClient.listObjectsV2.mockImplementation(
        (_bucket: string, prefix: string) =>
          Readable.from(
            prefix === 'ecole1/' ? [{ name: 'ecole1/logo.png' }] : [],
          ),
      );

      await expect(service.deleteSchoolObjects('ecole1')).rejects.toThrow(
        ServiceUnavailableException,
      );
    });
  });
});

describe('UploadService — stockage privé production', () => {
  function config(extra: Record<string, string> = {}) {
    const values: Record<string, string> = {
      NODE_ENV: 'production',
      MINIO_ENDPOINT: 'private-storage.test',
      MINIO_PORT: '443',
      MINIO_USE_SSL: 'true',
      MINIO_ACCESS_KEY: 'access-key',
      MINIO_SECRET_KEY: 'storage-secret',
      MINIO_BUCKET_PHOTOS: 'doniso-private',
      ...extra,
    };
    return {
      get: (name: string) => values[name],
      getOrThrow: (name: string) => values[name],
    };
  }
  it('ne transforme pas un accès signé en lien public non signé', async () => {
    mockMinioClient.presignedGetObject.mockResolvedValue(
      'https://files.test/signed?signature=valid',
    );
    const service = new UploadService(
      config({ MINIO_PUBLIC_URL: 'https://public.test' }) as never,
    );
    expect(await service.getSignedUrl('school/child/photo.jpg')).toContain(
      'signature=valid',
    );
    expect(mockMinioClient.presignedGetObject).toHaveBeenCalledWith(
      'doniso-private',
      'school/child/photo.jpg',
      604800,
    );
  });
  it('refuse le démarrage lorsque le bucket privé est inaccessible', async () => {
    mockMinioClient.bucketExists.mockRejectedValue(
      new Error('Stockage indisponible'),
    );
    const service = new UploadService(config() as never);
    await expect(service.onModuleInit()).rejects.toThrow(
      'Stockage privé indisponible',
    );
  });
});
