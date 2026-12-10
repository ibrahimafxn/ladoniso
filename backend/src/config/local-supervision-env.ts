import { existsSync, readFileSync } from 'node:fs';
import { parse } from 'dotenv';

const SUPERVISION_KEYS = [
  'SUPERVISION_ENV_ACCOUNT_ENABLED',
  'SUPERVISION_EMAIL',
  'SUPERVISION_PASSWORD',
  'SUPERVISION_MFA_REQUIRED',
  'SUPERVISION_CONSOLE_PASSWORD_REQUIRED',
  'SUPERVISION_CONSOLE_PASSWORD',
] as const;

/** Partage les identifiants choisis dans l'export privé, sans importer son infrastructure. */
export function loadLocalSupervisionEnv(
  path: string,
  env: NodeJS.ProcessEnv = process.env,
): void {
  if (['production', 'test'].includes(env.NODE_ENV ?? '') || !existsSync(path))
    return;
  const values = parse(readFileSync(path));
  for (const key of SUPERVISION_KEYS) {
    if (values[key] !== undefined) env[key] = values[key];
  }
}
