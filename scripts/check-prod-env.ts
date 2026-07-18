import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

type Rule = {
  key: string;
  required?: boolean;
  minLength?: number;
  pattern?: RegExp;
  message?: string;
};

const envPath = resolve(process.argv[2] ?? '.env');

function parseEnv(path: string): Record<string, string> {
  if (!existsSync(path)) {
    throw new Error(`Fichier introuvable: ${path}`);
  }

  return readFileSync(path, 'utf8')
    .split(/\r?\n/)
    .reduce<Record<string, string>>((acc, rawLine) => {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) return acc;
      const eq = line.indexOf('=');
      if (eq === -1) return acc;
      const key = line.slice(0, eq).trim();
      const value = line.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
      acc[key] = value;
      return acc;
    }, {});
}

const env = parseEnv(envPath);
const errors: string[] = [];
const warnings: string[] = [];

const placeholder = /CHANGE_ME|GENERATE_WITH|TODO|REPLACE_ME|example/i;

const requiredRules: Rule[] = [
  { key: 'NODE_ENV', required: true, pattern: /^production$/ },
  { key: 'ALLOWED_ORIGINS', required: true, pattern: /^https:\/\/[^,\s]+/ },
  { key: 'MONGO_URI', required: true, pattern: /^mongodb(\+srv)?:\/\// },
  { key: 'JWT_SECRET', required: true, minLength: 32 },
  {
    key: 'ENCRYPTION_KEY',
    required: true,
    pattern: /^[a-f0-9]{64}$/i,
    message: 'doit être une clé hexadécimale 256 bits: openssl rand -hex 32',
  },
  { key: 'MINIO_ENDPOINT', required: true },
  { key: 'MINIO_PORT', required: true, pattern: /^\d+$/ },
  { key: 'MINIO_ACCESS_KEY', required: true },
  { key: 'MINIO_SECRET_KEY', required: true, minLength: 12 },
  { key: 'MINIO_BUCKET_PHOTOS', required: true },
  { key: 'REDIS_URL', required: true, pattern: /^redis(s)?:\/\// },
  { key: 'DPO_NOM', required: true },
  { key: 'DPO_EMAIL', required: true, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  { key: 'RESIDENCY_ZONE_DB', required: true, pattern: /^(CI|CEDEAO)$/ },
  { key: 'RESIDENCY_ZONE_STORAGE', required: true, pattern: /^(CI|CEDEAO)$/ },
  { key: 'RESIDENCY_ZONE_CACHE', required: true, pattern: /^(CI|CEDEAO)$/ },
];

function validate(rule: Rule): void {
  const value = env[rule.key]?.trim();
  if (rule.required && !value) {
    errors.push(`${rule.key}: valeur obligatoire absente`);
    return;
  }
  if (!value) return;
  if (placeholder.test(value)) {
    errors.push(`${rule.key}: placeholder à remplacer`);
  }
  if (rule.minLength && value.length < rule.minLength) {
    errors.push(`${rule.key}: longueur minimale ${rule.minLength} caractères`);
  }
  if (rule.pattern && !rule.pattern.test(value)) {
    errors.push(`${rule.key}: ${rule.message ?? 'format invalide'}`);
  }
}

requiredRules.forEach(validate);

if (env.FCM_ENABLED === 'true') {
  validate({ key: 'FIREBASE_SERVICE_ACCOUNT', required: true, minLength: 20 });
} else {
  warnings.push('FCM_ENABLED=false: badges natifs Android/iOS désactivés côté serveur.');
}

if (env.WEB_PUSH_ENABLED === 'true') {
  validate({ key: 'WEB_PUSH_VAPID_PUBLIC_KEY', required: true, minLength: 20 });
  validate({ key: 'WEB_PUSH_VAPID_PRIVATE_KEY', required: true, minLength: 20 });
  validate({ key: 'WEB_PUSH_VAPID_SUBJECT', required: true, pattern: /^mailto:/ });
} else {
  warnings.push('WEB_PUSH_ENABLED=false: push PWA désactivé côté serveur.');
}

if (env.SMS_ENABLED === 'true') {
  validate({ key: 'AT_USERNAME', required: true });
  validate({ key: 'AT_API_KEY', required: true, minLength: 12 });
} else {
  warnings.push('SMS_ENABLED=false: alertes SMS désactivées.');
}

if (env.ALLOWED_ORIGINS?.includes('localhost')) {
  errors.push('ALLOWED_ORIGINS: localhost interdit en production');
}

if (env.MINIO_USE_SSL !== 'true') {
  warnings.push('MINIO_USE_SSL différent de true: acceptable seulement derrière réseau privé/TLS proxy.');
}

console.log(`check-prod-env: ${envPath}`);
for (const warning of warnings) console.warn(`WARN ${warning}`);

if (errors.length > 0) {
  for (const error of errors) console.error(`ERROR ${error}`);
  process.exit(1);
}

console.log('OK Configuration production exploitable.');
