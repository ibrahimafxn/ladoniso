import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadLocalSupervisionEnv } from './local-supervision-env';

describe('Identifiants supervision partagés en local', () => {
  let dir: string;
  let path: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'doniso-local-supervision-'));
    path = join(dir, '.env');
    writeFileSync(
      path,
      [
        'NODE_ENV=production',
        'PORT=9999',
        'MONGO_URI=mongodb://production',
        'JWT_SECRET=production-secret',
        'REDIS_ENABLED=true',
        'SUPERVISION_ENV_ACCOUNT_ENABLED=true',
        'SUPERVISION_EMAIL=owner@example.com',
        'SUPERVISION_PASSWORD="A long password#with spaces"',
        'SUPERVISION_MFA_REQUIRED=false',
        'SUPERVISION_CONSOLE_PASSWORD_REQUIRED=false',
      ].join('\n'),
    );
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  it('utilise les valeurs supervision sans toucher à la configuration locale', () => {
    const env = {
      NODE_ENV: 'development',
      PORT: '3000',
      MONGO_URI: 'mongodb://local',
      JWT_SECRET: 'local-secret',
      SUPERVISION_EMAIL: 'old@example.com',
    };
    loadLocalSupervisionEnv(path, env);
    expect(env).toEqual({
      NODE_ENV: 'development',
      PORT: '3000',
      MONGO_URI: 'mongodb://local',
      JWT_SECRET: 'local-secret',
      SUPERVISION_ENV_ACCOUNT_ENABLED: 'true',
      SUPERVISION_EMAIL: 'owner@example.com',
      SUPERVISION_PASSWORD: 'A long password#with spaces',
      SUPERVISION_MFA_REQUIRED: 'false',
      SUPERVISION_CONSOLE_PASSWORD_REQUIRED: 'false',
    });
  });
  it('ne charge jamais le fichier en production', () => {
    const env = { NODE_ENV: 'production' };
    loadLocalSupervisionEnv(path, env);
    expect(env).toEqual({ NODE_ENV: 'production' });
  });
  it('fonctionne sans export privé', () => {
    const env = { NODE_ENV: 'development' };
    loadLocalSupervisionEnv(join(dir, 'absent'), env);
    expect(env).toEqual({ NODE_ENV: 'development' });
  });
  it('ne copie jamais les identifiants réels dans un processus de test', () => {
    const env = { NODE_ENV: 'test' };
    loadLocalSupervisionEnv(path, env);
    expect(env).toEqual({ NODE_ENV: 'test' });
  });
});
