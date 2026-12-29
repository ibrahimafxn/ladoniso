import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../src/app/' + file, import.meta.url), 'utf8');
const page = name => read('features/' + name + '/' + name + '.component.html');

for (const name of ['bulletins-parent', 'bulletin-trimestre', 'evaluations', 'frais', 'pointage', 'emploi-du-temps']) {
  test(name + ' utilise la barre et la bannière partagées', () => {
    const html = page(name);
    assert.match(html, /data-module-page/);
    assert.match(html, /<header\s+dnModuleBar\b/);
    assert.match(html, /<header\s+dnModuleBanner=/);
  });
}

for (const name of ['evaluations', 'frais', 'pointage', 'emploi-du-temps']) {
  test(name + ' expose un tableau navigable et nommé', () => {
    const html = page(name);
    const region = html.match(/<div[^>]*data-scroll-table[^>]*>/)?.[0] ?? '';
    for (const attr of ['tabindex="0"', 'role="region"', '[attr.aria-label]']) {
      assert.ok(region.includes(attr), attr);
    }
    const headings = html.match(/<th\b[^>]*>/g) ?? [];
    assert.ok(headings.length > 0);
    for (const th of headings) assert.match(th, /scope="col"/);
  });
}

test('retour parent relatif avec période et destinations déclarées', () => {
  const routes = read('app.routes.ts');
  for (const route of ['parent/dashboard', 'bulletins', 'bulletin/:eleveId', 'parent/carnet']) {
    assert.ok(routes.includes("path: '" + route + "'"));
  }
  assert.ok(page('bulletin').includes("'../../bulletins'"));
  assert.match(page('bulletin'), /backQueryParams.*periode: periode\(\)/);
  assert.match(page('bulletins-parent'), /backLink="\.\.\/parent\/dashboard"/);
  assert.match(page('bulletins-parent'), /routerLink="\.\.\/parent\/carnet"/);
});

test('export du bulletin avec titre, aide et commande de fermeture', () => {
  const html = page('bulletin');
  assert.match(html, /<dialog\s+#exportDialog/);
  for (const id of ['appreciation-title', 'appreciation-hint']) {
    assert.ok(html.includes('id="' + id + '"'));
    assert.ok(html.includes('aria-' + (id.endsWith('title') ? 'labelledby' : 'describedby') + '="' + id + '"'));
  }
  assert.ok(html.includes('exportDialog.close()'));
});
