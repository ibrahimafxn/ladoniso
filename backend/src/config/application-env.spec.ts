import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  writeFileSync,
  unlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadApplicationEnv } from './application-env';

describe('Source unique .env en local et sur Render', () => {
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
      [
        'NODE_ENV=production',
        'JWT_SECRET=production-fixture',
        'SMTP_PASS=shared-fixture',
        'APP_URL=https://app.example.invalid',
        'SMTP_PORT=2525',
        'REDIS_ENABLED=true',
        'REDIS_URL=redis://private:6379',
        'LOCAL_REDIS_URL=redis://localhost:6379',
        'LOCAL_JWT_SECRET=local-fixture',
        'LOCAL_SMTP_PORT=587',
        'LOCAL_CINETPAY_API_KEY=local-provider-fixture',
      ].join('\n'),
    );
    writeFileSync(join(backend, '.env'), 'JWT_SECRET=obsolete-file-fixture\n');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  it('charge uniquement le fichier racine et ses paramètres locaux', () => {
    const env: NodeJS.ProcessEnv = {};
    loadApplicationEnv(backend, env, secrets);
    expect(env.NODE_ENV).toBe('development');
    expect(env.JWT_SECRET).toBe('local-fixture');
    expect(env.SMTP_PASS).toBe('shared-fixture');
    expect(env.SMTP_PORT).toBe('587');
    expect(env.APP_URL).toBe('http://localhost:4200');
    expect(env.REDIS_ENABLED).toBe('true');
    expect(env.REDIS_URL).toBe('redis://localhost:6379');
    expect(env.CINETPAY_API_KEY).toBe('local-provider-fixture');
  });
  it('utilise le même fichier en production sans appliquer les valeurs LOCAL_*', () => {
    const env: NodeJS.ProcessEnv = { NODE_ENV: 'production' };
    loadApplicationEnv(backend, env, secrets);
    expect(env.JWT_SECRET).toBe('production-fixture');
    expect(env.SMTP_PORT).toBe('2525');
    expect(env.SMTP_PASS).toBe('shared-fixture');
    expect(env.CINETPAY_API_KEY).toBeUndefined();
    expect(env.REDIS_URL).toBe('redis://private:6379');
    expect(env.LOCAL_JWT_SECRET).toBeUndefined();
  });
  it('lit le fichier secret monté sur Render et impose son mode production', () => {
    writeFileSync(
      join(secrets, '.env'),
      'NODE_ENV=production\nJWT_SECRET=mounted-fixture\nLOCAL_JWT_SECRET=do-not-use\n',
    );
    const env: NodeJS.ProcessEnv = { RENDER: 'true', NODE_ENV: 'development' };
    loadApplicationEnv(backend, env, secrets);
    expect(env.NODE_ENV).toBe('production');
    expect(env.JWT_SECRET).toBe('mounted-fixture');
  });
  it('privilégie le fichier sur les anciens secrets du tableau de bord sans écraser le port Render', () => {
    const env: NodeJS.ProcessEnv = {
      RENDER: 'true',
      JWT_SECRET: 'stale-dashboard-fixture',
      PORT: '10000',
    };
    loadApplicationEnv(backend, env, secrets);
    expect(env.JWT_SECRET).toBe('production-fixture');
    expect(env.PORT).toBe('10000');
    expect(env.RENDER).toBe('true');
  });
  it('conserve les variables injectées sur Render sans fichier monté', () => {
    unlinkSync(join(dir, '.env'));
    const env: NodeJS.ProcessEnv = {
      RENDER: 'true',
      REDIS_ENABLED: 'true',
      LOCAL_REDIS_ENABLED: 'false',
      REDIS_URL: 'redis://private:6379',
    };
    loadApplicationEnv(backend, env, secrets);
    expect(env.NODE_ENV).toBe('production');
    expect(env.REDIS_ENABLED).toBe('true');
    expect(env.REDIS_URL).toBe('redis://private:6379');
  });
  it('ne revient jamais à un ancien backend/.env si la source unique est absente', () => {
    unlinkSync(join(dir, '.env'));
    const env: NodeJS.ProcessEnv = {};
    loadApplicationEnv(backend, env, secrets);
    expect(env).toEqual({});
  });
  it('ne lit aucun fichier réel dans les tests', () => {
    const env: NodeJS.ProcessEnv = { NODE_ENV: 'test' };
    loadApplicationEnv(backend, env, secrets);
    expect(env).toEqual({ NODE_ENV: 'test' });
  });
});
