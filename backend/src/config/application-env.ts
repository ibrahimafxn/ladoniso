import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'dotenv';

/** Un fichier .env unique ; les valeurs LOCAL_* s'appliquent uniquement au poste local. */
export function loadApplicationEnv(
  backendDirectory = resolve(__dirname, '../..'),
  env: NodeJS.ProcessEnv = process.env,
  secretsDirectory = '/etc/secrets',
): void {
  // Les tests ne doivent jamais utiliser les identifiants réels du poste.
  if (env.NODE_ENV === 'test') return;
  const render = env.RENDER === 'true';
  const production = render || env.NODE_ENV === 'production';
  const rootFile = resolve(backendDirectory, '../.env');
  const mountedFile = resolve(secretsDirectory, '.env');
  const file = production && existsSync(mountedFile) ? mountedFile : rootFile;
  if (!existsSync(file)) {
    // Render peut injecter directement les variables sans monter de fichier.
    if (render) env.NODE_ENV = 'production';
    return;
  }
  const values = parse(readFileSync(file));
  const selected: Record<string, string> = Object.fromEntries(
    Object.entries(values).filter(([key]) => !key.startsWith('LOCAL_')),
  );
  if (!production) {
    Object.assign(selected, {
      APP_URL: 'http://localhost:4200',
      APP_API_URL: 'http://localhost:3000',
      ALLOWED_ORIGINS:
        'http://localhost:4200,http://localhost:4201,http://127.0.0.1:4200,http://127.0.0.1:4201',
      SMTP_PORT: '587',
      BACKUP_DIR: resolve(backendDirectory, 'backups'),
    });
    for (const [key, value] of Object.entries(values)) {
      if (key.startsWith('LOCAL_'))
        selected[key.slice('LOCAL_'.length)] = value;
    }
  }
  // Le contexte d'exécution prime sur NODE_ENV écrit dans le fichier commun.
  selected.NODE_ENV = production ? 'production' : 'development';
  for (const [key, value] of Object.entries(selected)) {
    // Le port alloué et les indicateurs Render appartiennent à la plateforme.
    if (key === 'PORT' && env.PORT !== undefined) continue;
    if (key === 'RENDER' || key.startsWith('RENDER_')) continue;
    env[key] = value;
  }
}
