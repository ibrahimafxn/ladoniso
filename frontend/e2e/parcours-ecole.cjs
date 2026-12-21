'use strict';
// Parcours en lecture seule. La session ne quitte jamais le contexte éphémère.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const env = process.env;
const slug = env.DONISO_SCHOOL;
const origin = 'http://localhost:4200';
const base = origin + '/' + slug + '/logiciel/';
const cases = [
  ['DIRECTION', 'app-dashboard', [
    ['parametres-ecole', 'app-parametres-ecole #pointageActif'],
    ['eleves', 'app-eleves-list'],
  ]],
  ['ENSEIGNANT', 'app-tableau-de-bord-enseignant', [
    ['evaluations', 'app-evaluations app-class-picker'],
    ['bulletin-trimestre', 'app-bulletin-trimestre app-class-picker'],
  ]],
  ['PARENT', 'app-parent-dashboard', [
    ['parent/carnet', 'app-carnet-numerique .cn-head__name'],
  ]],
];
async function run(browser, [role, home, routes]) {
  const context = await browser.newContext({
    viewport: role === 'DIRECTION' ? { width: 1440, height: 900 } : { width: 390, height: 844 },
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  const failures = [];
  page.on('pageerror', () => failures.push('exception interface'));
  page.on('response', r => {
    if (r.url().includes('/api/') && r.status() >= 500) failures.push('HTTP ' + r.status());
  });
  let step = 'connexion';
  try {
    page.setDefaultTimeout(30000);
    const audience = role === 'PARENT' ? 'family' : 'institution';
    await page.goto(origin + '/login/' + slug + '?audience=' + audience);
    const email = env[role + '_EMAIL'];
    const password = env[role + '_PASSWORD'];
    if (email && password) {
      await page.locator('form.auth-form input[name=email]:visible').fill(email);
      await page.locator('form.auth-form input[name=password]:visible').fill(password);
      await page.locator('form.auth-form button[type=submit]:visible').click();
    }
    if (env.HEADLESS !== '1') console.log(role, '— terminez la connexion et la MFA si nécessaire.');
    await page.locator(home).waitFor({ state: 'attached', timeout: env.HEADLESS === '1' ? 30000 : 180000 });
    assert(page.url().startsWith(base));
    for (const [path, selector] of routes) {
      step = path;
      await page.goto(base + path);
      await page.locator(selector).first().waitFor({ state: 'attached' });
      await page.waitForURL(url => url.pathname === new URL(base + path).pathname);
      assert.equal(await page.locator('app-root').count(), 1);
      if (path === 'parametres-ecole') {
        for (const name of ['pointageActif', 'planningActif']) {
          await page.locator('input[aria-describedby="' + name + '"]').waitFor();
        }
      }
      if (role === 'ENSEIGNANT') {
        const picker = page.locator(selector);
        await picker.locator('select, strong:not([role=status])').waitFor();
      }
    }
    if (role !== 'DIRECTION') {
      step = 'accès direct aux paramètres';
      await page.goto(base + 'parametres-ecole');
      await page.locator(home).waitFor({ state: 'attached' });
      assert.equal(await page.locator('app-parametres-ecole').count(), 0);
    }
    assert.equal(failures.length, 0);
    console.log(role, 'OK');
  } catch {
    // Les erreurs Playwright peuvent inclure les valeurs renseignées.
    throw new Error(role + ' : échec à l’étape ' + step + ' (' + failures.length + ' erreurs applicatives)');
  } finally { await context.close(); }
}
async function main() {
  assert(/^[a-z0-9][a-z0-9-]+$/.test(slug ?? ''), 'DONISO_SCHOOL doit contenir le slug école');
  if (env.HEADLESS === '1') {
    for (const [role] of cases) assert(env[role + '_EMAIL'] && env[role + '_PASSWORD'], 'Compte test absent : ' + role);
  }
  const childEnv = Object.fromEntries(Object.entries(env).filter(
    ([key, value]) => value !== undefined && !/_(EMAIL|PASSWORD)$/.test(key),
  ));
  const browser = await chromium.launch({ env: childEnv, headless: env.HEADLESS === '1', executablePath: env.CHROMIUM_PATH || undefined });
  try { for (const scenario of cases) await run(browser, scenario); }
  finally { await browser.close(); }
}
if (require.main === module) main().catch(e => { console.error(e.message); process.exitCode = 1; });
