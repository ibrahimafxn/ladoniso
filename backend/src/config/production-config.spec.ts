import { productionConfigErrors } from './production-config';
const secret = 'a53bf170e8c4269d'.repeat(4);
const valid = {
  NODE_ENV: 'production',
  APP_URL: 'https://app.doniso.test',
  APP_API_URL: 'https://app.doniso.test/api/v1',
  ALLOWED_ORIGINS: 'https://app.doniso.test',
  JWT_SECRET: secret,
  ENCRYPTION_KEY: secret,
  BACKUP_ENCRYPTION_KEY: 'b6f29e804d17ac35'.repeat(4),
  SUPERVISION_CONSOLE_PASSWORD: secret,
  REDIS_ENABLED: 'true',
  REDIS_URL: 'redis://:secret@redis:6379',
  MONGO_URI: 'mongodb://mongo/doniso?replicaSet=rs0',
  MINIO_ENDPOINT: 'minio',
  MINIO_ACCESS_KEY: 'access-key',
  MINIO_SECRET_KEY: secret,
  MINIO_BUCKET_PHOTOS: 'doniso-private',
  MINIO_SIGNING_ENDPOINT: 'https://app.doniso.test',
  SMTP_HOST: 'smtp.internal',
  SMTP_FROM: 'DONISO <noreply@doniso.test>',
  SMTP_AUTH_REQUIRED: 'false',
  DPO_NOM: 'Responsable',
  DPO_EMAIL: 'dpo@doniso.test',
  RESIDENCY_ZONE_DB: 'CI',
  RESIDENCY_ZONE_STORAGE: 'CI',
  RESIDENCY_ZONE_CACHE: 'CI',
};
describe('Configuration production', () => {
  it('accepte une configuration explicite sans afficher ses secrets', () =>
    expect(productionConfigErrors(valid)).toEqual([]));
  it('refuse une seconde origine non sécurisée et les secrets faibles', () => {
    const errors = productionConfigErrors({
      ...valid,
      ALLOWED_ORIGINS: `${valid.ALLOWED_ORIGINS},http://insecure.test`,
      JWT_SECRET: 'a'.repeat(64),
    });
    expect(errors.some((message) => message.includes('ALLOWED_ORIGINS'))).toBe(
      true,
    );
    expect(errors.some((message) => message.includes('JWT_SECRET'))).toBe(true);
    expect(errors.join()).not.toContain(valid.ENCRYPTION_KEY);
  });
  it('refuse des liens publics non signés et Redis désactivé', () => {
    const errors = productionConfigErrors({
      ...valid,
      MINIO_PUBLIC_URL: 'https://files.test',
      REDIS_ENABLED: 'false',
    });
    expect(errors.some((message) => message.includes('MINIO_PUBLIC_URL'))).toBe(
      true,
    );
    expect(errors.some((message) => message.includes('REDIS_ENABLED'))).toBe(
      true,
    );
  });
  it('permet le mode email/mot de passe explicite sans secret console', () => {
    expect(
      productionConfigErrors({
        ...valid,
        SUPERVISION_CONSOLE_PASSWORD: undefined,
        SUPERVISION_CONSOLE_PASSWORD_REQUIRED: 'false',
        SUPERVISION_MFA_REQUIRED: 'false',
        SUPERVISION_ENV_ACCOUNT_ENABLED: 'true',
        SUPERVISION_EMAIL: 'owner@example.com',
        SUPERVISION_PASSWORD: secret,
      }),
    ).toEqual([]);
  });
  it('refuse une activation ambiguë ou des identifiants absents', () => {
    expect(
      productionConfigErrors({
        ...valid,
        SUPERVISION_MFA_REQUIRED: 'no',
        SUPERVISION_ENV_ACCOUNT_ENABLED: 'true',
      }).join(),
    ).toContain('SUPERVISION_EMAIL');
    expect(
      productionConfigErrors({
        ...valid,
        SUPERVISION_MFA_REQUIRED: 'no',
      }).join(),
    ).toContain('SUPERVISION_MFA_REQUIRED');
  });
  it('ne bloque pas les environnements de test', () =>
    expect(productionConfigErrors({ NODE_ENV: 'test' })).toEqual([]));
});

it.each(['https://[::1]', 'https://127.0.0.2', 'https://app.localhost', 'https://*.test'])(
  'refuse une origine de production locale ou générique (%s)', (url) => {
    const errors = productionConfigErrors({
      ...valid, APP_URL: url, ALLOWED_ORIGINS: url, MINIO_SIGNING_ENDPOINT: url,
    });
    for (const field of ['APP_URL', 'ALLOWED_ORIGINS', 'MINIO_SIGNING_ENDPOINT']) {
      expect(errors.some((e) => e.startsWith(field + ':'))).toBe(true);
    }
    expect(errors.join()).not.toContain(url);
  },
);

it('refuse la même clé de sauvegarde écrite dans une casse différente', () => {
  const errors = productionConfigErrors({
    ...valid, BACKUP_ENCRYPTION_KEY: valid.ENCRYPTION_KEY.toUpperCase(),
  });
  expect(errors.some((e) => e.startsWith('BACKUP_ENCRYPTION_KEY:'))).toBe(true);
});
