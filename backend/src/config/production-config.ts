const PLACEHOLDER =
  /CHANGE_ME|GENERATE_WITH|REPLACE_ME|TODO|changeme|password123/i;

function invalidPublicHost(url: URL): boolean {
  const host = url.hostname.replace(/\.$/, '');
  return host.includes('*') || host === 'localhost' || host.endsWith('.localhost') ||
    host === '0.0.0.0' || host === '[::]' || host === '[::1]' || /^127(?:\.\d+){3}$/.test(host);
}

/** Returns field names and reasons only; never prints configuration values. */
export function productionConfigErrors(
  env: Record<string, string | undefined>,
): string[] {
  if (env.NODE_ENV !== 'production') return [];
  const errors: string[] = [];
  const required = (name: string, length = 1) => {
    const value = env[name]?.trim();
    if (!value || value.length < length || PLACEHOLDER.test(value))
      errors.push(`${name}: absent, trop court ou placeholder`);
    return value ?? '';
  };
  for (const name of ['APP_URL', 'APP_API_URL']) {
    try {
      const url = new URL(required(name));
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        invalidPublicHost(url)
      )
        throw new Error();
    } catch {
      errors.push(`${name}: URL HTTPS publique requise`);
    }
  }
  const origins = required('ALLOWED_ORIGINS')
    .split(',')
    .map((value) => value.trim());
  for (const origin of origins) {
    try {
      const url = new URL(origin);
      if (
        url.protocol !== 'https:' ||
        url.origin !== origin ||
        invalidPublicHost(url)
      )
        throw new Error();
    } catch {
      errors.push(
        'ALLOWED_ORIGINS: chaque origine doit être une origine HTTPS publique exacte',
      );
    }
  }
  const jwt = required('JWT_SECRET', 32);
  if (new Set(jwt).size < 8) errors.push('JWT_SECRET: diversité insuffisante');
  const encryption = required('ENCRYPTION_KEY', 64);
  if (!/^[a-f0-9]{64}$/i.test(encryption) || new Set(encryption).size < 8)
    errors.push(
      'ENCRYPTION_KEY: clé hexadécimale aléatoire de 256 bits requise',
    );
  for (const flag of [
    'SUPERVISION_MFA_REQUIRED',
    'SUPERVISION_CONSOLE_PASSWORD_REQUIRED',
    'SUPERVISION_ENV_ACCOUNT_ENABLED',
  ]) {
    if (env[flag] !== undefined && !['true', 'false'].includes(env[flag]!))
      errors.push(`${flag}: true ou false requis`);
  }
  if (env.SUPERVISION_CONSOLE_PASSWORD_REQUIRED !== 'false')
    required('SUPERVISION_CONSOLE_PASSWORD', 16);
  if (env.SUPERVISION_ENV_ACCOUNT_ENABLED === 'true') {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(required('SUPERVISION_EMAIL')))
      errors.push('SUPERVISION_EMAIL: email invalide');
    const password = required('SUPERVISION_PASSWORD', 16);
    if (Buffer.byteLength(password) > 72)
      errors.push('SUPERVISION_PASSWORD: maximum 72 octets');
  }
  const backupKey = required('BACKUP_ENCRYPTION_KEY', 64);
  if (
    !/^[a-f0-9]{64}$/i.test(backupKey) ||
    new Set(backupKey).size < 8 ||
    backupKey.toLowerCase() === encryption.toLowerCase()
  )
    errors.push('BACKUP_ENCRYPTION_KEY: clé distincte et aléatoire requise');
  const retention = Number(env.BACKUP_RETENTION_DAYS ?? 30);
  if (!Number.isInteger(retention) || retention < 1 || retention > 3650)
    errors.push('BACKUP_RETENTION_DAYS: durée entre 1 et 3650 jours requise');
  if (env.REDIS_ENABLED !== 'true')
    errors.push(
      'REDIS_ENABLED: true obligatoire pour les révocations persistantes',
    );
  try {
    const redis = new URL(required('REDIS_URL'));
    if (!['redis:', 'rediss:'].includes(redis.protocol) || !redis.password)
      throw new Error();
  } catch {
    errors.push('REDIS_URL: connexion Redis authentifiée requise');
  }
  if (!/^mongodb(\+srv)?:\/\//.test(required('MONGO_URI')))
    errors.push('MONGO_URI: URI MongoDB requise');
  required('MINIO_ENDPOINT');
  required('MINIO_ACCESS_KEY');
  required('MINIO_SECRET_KEY', 12);
  required('MINIO_BUCKET_PHOTOS');
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(env.MINIO_BUCKET_PHOTOS ?? ''))
    errors.push('MINIO_BUCKET_PHOTOS: nom de bucket invalide');
  if (env.MINIO_PUBLIC_URL)
    errors.push(
      'MINIO_PUBLIC_URL: liens non signés interdits ; utiliser MINIO_SIGNING_ENDPOINT',
    );
  if (env.MINIO_SIGNING_ENDPOINT) {
    try {
      const url = new URL(env.MINIO_SIGNING_ENDPOINT);
      if (
        url.protocol !== 'https:' ||
        invalidPublicHost(url) ||
        url.origin !== env.MINIO_SIGNING_ENDPOINT.replace(/\/$/, '')
      )
        throw new Error();
    } catch {
      errors.push('MINIO_SIGNING_ENDPOINT: origine HTTPS sans chemin requise');
    }
  } else if (
    ['minio', 'localhost', '127.0.0.1'].includes(env.MINIO_ENDPOINT ?? '')
  )
    errors.push(
      'MINIO_SIGNING_ENDPOINT: endpoint public requis pour le stockage privé interne',
    );
  required('SMTP_HOST');
  required('SMTP_FROM');
  if (env.SMTP_AUTH_REQUIRED !== 'false') {
    required('SMTP_USER');
    required('SMTP_PASS', 12);
  }
  for (const field of [
    'DPO_NOM',
    'DPO_EMAIL',
    'RESIDENCY_ZONE_DB',
    'RESIDENCY_ZONE_STORAGE',
    'RESIDENCY_ZONE_CACHE',
  ])
    required(field);
  return [...new Set(errors)];
}
export function assertProductionConfig(
  env: Record<string, string | undefined>,
): void {
  const errors = productionConfigErrors(env);
  if (errors.length)
    throw new Error(`Configuration production refusée :\n${errors.join('\n')}`);
}
