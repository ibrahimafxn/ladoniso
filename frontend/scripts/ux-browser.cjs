// Exécuter avec Playwright sur une instance locale contenant uniquement des données fictives.
const { chromium } = require('playwright');
const { mkdtemp, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createInterface } = require('node:readline/promises');

async function run() {
  const [base, ...modules] = process.argv.slice(2);
  const url = new URL(base);
  if (!['localhost', '127.0.0.1'].includes(url.hostname) ||
      !/^\/[-a-z0-9]+\/logiciel\/$/i.test(url.pathname) ||
      !modules.length || modules.some(m => !/^[a-z0-9-]+$/.test(m) && m !== 'parent/dashboard')) {
    throw Error('Indiquer une URL locale /ecole/logiciel/ puis les modules autorisés.');
  }
  const output = await mkdtemp(join(tmpdir(), 'doniso-ux-'));
  console.log('Captures locales', output);
  const browser = await chromium.launch({ headless: false });
  const report = [];
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    await page.goto(url.href);
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    try {
      await prompt.question('Connectez le compte de démonstration puis appuyez sur Entrée. ');
    } finally { prompt.close(); }
    for (const width of [320, 390, 768, 1366]) {
      await page.setViewportSize({ width, height: 900 });
      let reference;
      for (const name of modules) {
        const target = new URL(name, url);
        const row = { width, name, issues: [] };
        report.push(row);
        try {
          await page.goto(target.href);
          const dashboard = ['parent/dashboard', 'parent-dashboard', 'dashboard', 'tableau-de-bord-enseignant'].includes(name);
          const selector = dashboard ? '[data-school-surface="page"]' : '[data-module-page]';
          const root = page.locator('.app-route-frame--authenticated ' + selector).first();
          await (dashboard ? root : root.locator('header[dnModuleBar]').first()).waitFor({ timeout: 10000 });
          if (new URL(page.url()).pathname !== target.pathname) throw Error('Route redirigée');
          await page.evaluate(() => document.fonts.ready);
          await page.waitForFunction(() => !document.querySelector('[aria-busy="true"],.np-loading,.pt-histo-loading,.loading'), null, { timeout: 10000 });
          const box = await root.evaluate(el => {
            const bar = (el.querySelector('header[dnModuleBar]') ?? el).getBoundingClientRect();
            const back = el.querySelector('.np-appbar__back')?.getBoundingClientRect();
            return { left: bar.left, right: bar.right,
              overflow: [document.documentElement, el, el.closest('.app-route-frame')].some(n => n.scrollWidth > n.clientWidth + 1),
              small: !!back && (back.width < 43.9 || back.height < 43.9),
              theme: el.closest('[data-school-theme]')?.getAttribute('data-school-theme') };
          });
          row.box = box;
          if (!dashboard) reference ??= box;
          if (box.overflow) row.issues.push('Débordement hors tableau');
          if (box.small) row.issues.push('Retour inférieur à 44 px');
          if (!dashboard && (Math.abs(box.left - reference.left) > 1 || Math.abs(box.right - reference.right) > 1))
            row.issues.push('Bords de barre décalés');
          if (reference && box.theme !== reference.theme) row.issues.push('Thème différent');
          await page.screenshot({ path: join(output, width + '-' + name.replace('/', '-') + '.png'), animations: 'disabled', fullPage: true });
        } catch (error) { row.issues.push(error.message.split('\n')[0]); }
      }
    }
    await writeFile(join(output, 'rapport.json'), JSON.stringify(report, null, 2));
    const failed = report.filter(r => r.issues.length);
    console.log(report.length + ' vues, ' + failed.length + ' à vérifier');
    if (failed.length) process.exitCode = 1;
  } finally { await browser.close(); }
}

run().catch(error => { console.error(error.message); process.exitCode = 1; });
