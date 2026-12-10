import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'dotenv';

/** Charge les fichiers indépendamment du cwd ; les variables du processus priment. */
export function loadApplicationEnv(
  backendDirectory = resolve(__dirname, '../..'),
  env: NodeJS.ProcessEnv = process.env,
  secretsDirectory = '/etc/secrets',
): void {
  // Les tests ne doivent jamais utiliser les identifiants réels du poste.
  if (env.NODE_ENV === 'test') return;
  const backendFile = resolve(backendDirectory, '.env');
  const rootFile = resolve(backendDirectory, '../.env');
  const production = env.NODE_ENV === 'production' || env.RENDER === 'true';
  const paths = production
    ? [resolve(secretsDirectory, '.env'), rootFile, backendFile]
    : [backendFile, rootFile];
  for (const path of paths) {
    if (!existsSync(path)) continue;
    for (const [key, value] of Object.entries(parse(readFileSync(path)))) {
      if (env[key] === undefined) env[key] = value;
    }
  }
}
