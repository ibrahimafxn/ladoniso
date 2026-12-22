// Inventaire statique des gabarits de modules, y compris les templates Angular inline.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../src/app/features/', import.meta.url));
const modules = [];
const duplicates = [];
const invalidTables = [];
let tables = 0;
let rows = 0;
for (const file of readdirSync(root, { recursive: true }).sort()) {
  if (!/\.(html|component\.ts)$/.test(file)) continue;
  const source = readFileSync(join(root, file), 'utf8');
  if (/goBack\(\): void\s*\{\s*this\.location\.back\(\);\s*\}/.test(source) ||
      /<header\s+dnModuleBar[^>]*class="np-appbar no-print"/.test(source)) {
    duplicates.push(file);
  }
  for (const [tag] of source.matchAll(/<div\b[^>]*\bclass="table-wrap"[^>]*>/g)) {
    tables++;
    const label = tag.match(/aria-labelledby="([^"]+)"/)?.[1];
    if (!tag.includes('tabindex="0"') || !tag.includes('role="region"') ||
        !label || !source.includes('id="' + label + '"')) invalidTables.push(file);
  }
  rows += source.match(/class="form-row dn-fields"/g)?.length ?? 0;
  if (!/<header\s+dnModuleBar\b/.test(source)) continue;
  modules.push({
    file,
    frame: /\bdata-module-page\b/.test(source),
    sharedBanner: /<header\s+\[?dnModuleBanner\b/.test(source),
    banner: /dnModuleBanner|premium-page-header|data-school-surface="hero"|data-banner-title/.test(source),
  });
}
console.log('Gabarits avec dnModuleBar', modules.length);
for (const key of ['frame', 'banner', 'sharedBanner']) {
  console.log(key, modules.filter(item => item[key]).length);
  if (process.argv.includes('--details')) {
    for (const item of modules.filter(item => !item[key])) console.log('  À examiner', item.file);
  }
}
console.log('Fichiers avec retour ou classes dupliqués', duplicates.length);
console.log('Rangées de champs partagées', rows);
console.log('Tableaux avec région nommée et accessible au clavier', tables - invalidTables.length, '/', tables);
const missingFrames = modules.filter(item => !item.frame).map(item => item.file);
if (duplicates.length || !modules.length || missingFrames.length || invalidTables.length) {
  console.error({ duplicates, missingFrames, invalidTables });
  process.exitCode = 1;
}
