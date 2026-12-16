import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const html = readFileSync(resolve(process.cwd(), 'src/index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)![1];
const runStartup = () => new Function(script)();

describe('Préférences avant le premier rendu', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('lit le compte et l’école du JWT plutôt que les préférences globales ou celles du dernier compte', () => {
    const payload = btoa(JSON.stringify({ sub: 'user-a', ecole_id: 'clair' }));
    localStorage.setItem('ent_access_token', `header.${payload}.signature`);
    localStorage.setItem('doniso-pwa-school-id', 'autre');
    localStorage.setItem(
      'doniso.uiPreferences',
      JSON.stringify({ theme: 'dark', palette: 'aurore' }),
    );
    localStorage.setItem(
      'doniso.uiPreferences.clair.user-a',
      JSON.stringify({ theme: 'light', palette: 'clair-de-lune' }),
    );
    runStartup();
    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(document.documentElement.dataset['palette']).toBe('clair-de-lune');
  });

  it('reste utilisable lorsque le stockage est indisponible', () => {
    const read = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqué');
    });
    expect(runStartup).not.toThrow();
    read.mockRestore();
  });
});
