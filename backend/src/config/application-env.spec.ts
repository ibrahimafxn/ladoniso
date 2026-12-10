import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadApplicationEnv } from './application-env';

describe('Configuration locale et fichier secret Render', () => {
  let dir: string;
  let backend: string;
  let secrets: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'doniso-configuration-'));
    backend = join(dir, 'backend');
    secrets = join(dir, 'secrets');
    mkdirSync(backend);
    mkdirSync(secrets);
    writeFileSync(
      join(dir, '.env'),
      'NODE_ENV=production\nREDIS_URL=redis://render-internal:6379\nAPP_URL=https://app.example.invalid\nJWT_SECRET=production-fixture\n',
    );
    writeFileSync(
      join(backend, '.env'),
      'NODE_ENV=development\nREDIS_URL=redis://localhost:6379\nAPP_URL=http://localhost:4200\nJWT_SECRET=local-fixture\n',
    );
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  it('garde le mode développement malgré le .env de production à la racine', () => {
    const env: NodeJS.ProcessEnv = {};
    loadApplicationEnv(backend, env, secrets);
    expect(env.NODE_ENV).toBe('development');
    expect(env.REDIS_URL).toBe('redis://localhost:6379');
    expect(env.JWT_SECRET).toBe('local-fixture');
  });
  it('lit le fichier secret monté dans /etc/secrets sur Render', () => {
    writeFileSync(
      join(secrets, '.env'),
      'NODE_ENV=production\nJWT_SECRET=mounted-fixture\nSMTP_HOST=smtp.example.invalid\n',
    );
    const env: NodeJS.ProcessEnv = { RENDER: 'true' };
    loadApplicationEnv(backend, env, secrets);
    expect(env.NODE_ENV).toBe('production');
    expect(env.JWT_SECRET).toBe('mounted-fixture');
    expect(env.SMTP_HOST).toBe('smtp.example.invalid');
  });
  it('préserve les variables définies dans l’interface Render ou le shell', () => {
    const env: NodeJS.ProcessEnv = {
      NODE_ENV: 'production',
      JWT_SECRET: 'runtime-fixture',
    };
    loadApplicationEnv(backend, env, secrets);
    expect(env.JWT_SECRET).toBe('runtime-fixture');
    expect(env.APP_URL).toBe('https://app.example.invalid');
  });
  it('ne lit aucun fichier réel dans les tests', () => {
    const env: NodeJS.ProcessEnv = { NODE_ENV: 'test' };
    loadApplicationEnv(backend, env, secrets);
    expect(env).toEqual({ NODE_ENV: 'test' });
  });
});
