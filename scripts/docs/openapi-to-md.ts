#!/usr/bin/env node
/**
 * openapi-to-md.ts
 *
 * Extrait la liste des endpoints REST du backend NestJS et met à jour
 * une section générée dans docs/product/06-conception/INTEGRATIONS.md.
 *
 * Deux modes :
 *
 *   1. Mode SWAGGER (--from-swagger=URL) :
 *      Fetch le JSON Swagger depuis un backend running.
 *      Ex : --from-swagger=http://localhost:3000/api/docs-json
 *
 *   2. Mode STATIQUE (par défaut) :
 *      Scanne les fichiers backend/src/**\/*.controller.ts pour
 *      extraire @Controller, @Get/@Post/@Put/@Delete/@Patch, @Roles.
 *      Pas besoin de démarrer le backend → adapté à CI.
 *
 * Usage :
 *   node --experimental-strip-types scripts/docs/openapi-to-md.ts
 *   node --experimental-strip-types scripts/docs/openapi-to-md.ts --check
 *   node --experimental-strip-types scripts/docs/openapi-to-md.ts --from-swagger=http://localhost:3000/api/docs-json
 *
 * Marqueurs dans INTEGRATIONS.md :
 *   <!-- BEGIN: AUTO-GENERATED-ENDPOINTS -->
 *   ... contenu remplacé à chaque run ...
 *   <!-- END: AUTO-GENERATED-ENDPOINTS -->
 */

import { readdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// ──────────────────────────────────────────────────────────────────
// Constantes
// ──────────────────────────────────────────────────────────────────

const REPO_ROOT = join(fileURLToPath(import.meta.url), '..', '..', '..');
const BACKEND_SRC = join(REPO_ROOT, 'backend', 'src');
const INTEGRATIONS_MD = join(REPO_ROOT, 'docs', 'product', '06-conception', 'INTEGRATIONS.md');

const MARKER_BEGIN = '<!-- BEGIN: AUTO-GENERATED-ENDPOINTS -->';
const MARKER_END = '<!-- END: AUTO-GENERATED-ENDPOINTS -->';

const HTTP_VERBS = ['Get', 'Post', 'Put', 'Patch', 'Delete'] as const;

// ──────────────────────────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────────────────────────

interface Endpoint {
  method: string;
  path: string;
  controllerName: string;
  handlerName: string;
  file: string;
  roles?: string[];
  guards?: string[];
  summary?: string;
}

// ──────────────────────────────────────────────────────────────────
// Mode 1 — Extraction depuis Swagger JSON
// ──────────────────────────────────────────────────────────────────

async function extractFromSwagger(url: string): Promise<Endpoint[]> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Swagger fetch failed: ${res.status}`);
  const spec = await res.json() as { paths: Record<string, Record<string, { summary?: string; tags?: string[]; operationId?: string }>> };
  const endpoints: Endpoint[] = [];
  for (const [path, methods] of Object.entries(spec.paths ?? {})) {
    for (const [method, op] of Object.entries(methods)) {
      if (!['get', 'post', 'put', 'patch', 'delete'].includes(method)) continue;
      endpoints.push({
        method: method.toUpperCase(),
        path,
        controllerName: op.tags?.[0] ?? '?',
        handlerName: op.operationId ?? '?',
        file: '(via swagger)',
        summary: op.summary,
      });
    }
  }
  return endpoints;
}

// ──────────────────────────────────────────────────────────────────
// Mode 2 — Extraction statique depuis le code source
// ──────────────────────────────────────────────────────────────────

function findControllerFiles(dir: string, acc: string[] = []): string[] {
  if (!existsSync(dir)) return acc;
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry.startsWith('.')) continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) findControllerFiles(full, acc);
    else if (entry.endsWith('.controller.ts') && !entry.endsWith('.spec.ts')) acc.push(full);
  }
  return acc;
}

function extractFromFile(file: string): Endpoint[] {
  const content = readFileSync(file, 'utf8');
  const endpoints: Endpoint[] = [];

  // Chercher @Controller('basePath') ou @Controller({ path: 'x', version: 'y' })
  let basePaths = [''];
  let basePathVersioned = '';
  const ctrlMatch = content.match(/@Controller\s*\(\s*(?:['"]([^'"]+)['"]|(\[[\s\S]*?\])|\{([^}]+)\})\s*\)/);
  if (ctrlMatch) {
    if (ctrlMatch[1]) basePaths = [ctrlMatch[1]];
    else if (ctrlMatch[2]) {
      const parsed = Array.from(ctrlMatch[2].matchAll(/['"]([^'"]+)['"]/g))
        .map(m => m[1])
        .filter(Boolean);
      if (parsed.length) basePaths = parsed;
    } else if (ctrlMatch[3]) {
      const pathMatch = ctrlMatch[3].match(/path\s*:\s*['"]([^'"]+)['"]/);
      const versionMatch = ctrlMatch[3].match(/version\s*:\s*['"]([^'"]+)['"]/);
      if (pathMatch) basePaths = [pathMatch[1]];
      if (versionMatch) basePathVersioned = `v${versionMatch[1]}`;
    }
  }
  // Sinon @Controller() vide → basePath = ''
  const ctrlNameMatch = content.match(/export\s+class\s+(\w+Controller)/);
  const controllerName = ctrlNameMatch ? ctrlNameMatch[1] : '?';

  // Capturer les blocs : décorateurs + signature de méthode
  // Strategy : regex sur "@Verb(...)" suivis (avec décorateurs intercalés) d'un nom de méthode async fn(...)
  const verbRegex = new RegExp(
    `@(${HTTP_VERBS.join('|')})\\s*\\(\\s*(?:['"]([^'"]*)['"])?\\s*\\)([\\s\\S]*?)(?:async\\s+)?(\\w+)\\s*\\(`,
    'g'
  );

  let m: RegExpExecArray | null;
  while ((m = verbRegex.exec(content)) !== null) {
    const verb = m[1].toUpperCase();
    const subPath = m[2] ?? '';
    const between = m[3] ?? '';
    const handlerName = m[4];

    // Eviter de matcher d'autres décorateurs comme @Get appliqués à des propriétés
    if (!/[a-z]/.test(handlerName[0] ?? '')) continue;

    // Détecter @Roles(...)
    const rolesMatch = between.match(/@Roles\s*\(\s*([\s\S]*?)\s*\)/);
    const roles = rolesMatch
      ? rolesMatch[1].split(',').map(s => s.trim().replace(/^['"]|['"]$/g, '').replace(/^Role\./, ''))
      : undefined;

    // Détecter @UseGuards(...)
    const guardsMatch = between.match(/@UseGuards\s*\(\s*([\s\S]*?)\s*\)/);
    const guards = guardsMatch
      ? guardsMatch[1].split(',').map(s => s.trim())
      : undefined;

    // Détecter @ApiOperation({ summary: '...' })
    const summaryMatch = between.match(/@ApiOperation\s*\(\s*\{[^}]*summary\s*:\s*['"]([^'"]+)['"]/);
    const summary = summaryMatch ? summaryMatch[1] : undefined;

    for (const basePath of basePaths) {
      const segments = basePath.startsWith('api/')
        ? [basePath, subPath]
        : ['api', basePathVersioned, basePath, subPath];
      const fullPath = '/' + segments.filter(Boolean).join('/').replace(/\/+/g, '/');

      endpoints.push({
        method: verb,
        path: fullPath,
        controllerName,
        handlerName,
        file: file.replace(REPO_ROOT + '/', ''),
        roles,
        guards,
        summary,
      });
    }
  }

  return endpoints;
}

function extractFromSource(): Endpoint[] {
  const files = findControllerFiles(BACKEND_SRC);
  const all: Endpoint[] = [];
  for (const f of files) {
    try {
      all.push(...extractFromFile(f));
    } catch (e) {
      console.warn(`⚠️  Failed to parse ${f}: ${(e as Error).message}`);
    }
  }
  return all;
}

// ──────────────────────────────────────────────────────────────────
// Génération markdown
// ──────────────────────────────────────────────────────────────────

function generateMarkdown(endpoints: Endpoint[]): string {
  const now = new Date().toISOString().slice(0, 10);

  // Group by controller
  const byController = new Map<string, Endpoint[]>();
  for (const e of endpoints) {
    const list = byController.get(e.controllerName) ?? [];
    list.push(e);
    byController.set(e.controllerName, list);
  }

  let out = '';
  out += `\n_Section générée automatiquement par \`scripts/docs/openapi-to-md.ts\` le ${now}._\n\n`;
  out += `**Synthèse** : ${endpoints.length} endpoints répartis sur ${byController.size} controllers.\n\n`;

  const sorted = Array.from(byController.entries()).sort(([a], [b]) => a.localeCompare(b));

  for (const [ctrlName, eps] of sorted) {
    out += `### ${ctrlName}\n\n`;
    out += `| Méthode | Chemin | Handler | Roles | Summary |\n`;
    out += `|--------|--------|---------|-------|---------|\n`;
    for (const e of eps.sort((a, b) => a.path.localeCompare(b.path))) {
      const roles = e.roles?.length ? '`' + e.roles.join('`, `') + '`' : '—';
      const summary = e.summary ?? '—';
      out += `| \`${e.method}\` | \`${e.path}\` | \`${e.handlerName}\` | ${roles} | ${summary} |\n`;
    }
    out += `\n`;
  }

  return out;
}

// ──────────────────────────────────────────────────────────────────
// Insertion entre marqueurs
// ──────────────────────────────────────────────────────────────────

function injectIntoIntegrations(generated: string): { changed: boolean; content: string } {
  if (!existsSync(INTEGRATIONS_MD)) {
    throw new Error(`File not found: ${INTEGRATIONS_MD}`);
  }
  const current = readFileSync(INTEGRATIONS_MD, 'utf8');

  if (!current.includes(MARKER_BEGIN) || !current.includes(MARKER_END)) {
    // Ajouter une section dédiée à la fin
    const append = `\n\n## Annexe — Endpoints REST exposés (généré)\n\n${MARKER_BEGIN}${generated}${MARKER_END}\n`;
    const updated = current.trimEnd() + append;
    return { changed: true, content: updated };
  }

  const re = new RegExp(`${MARKER_BEGIN}[\\s\\S]*?${MARKER_END}`);
  const updated = current.replace(re, `${MARKER_BEGIN}${generated}${MARKER_END}`);
  return { changed: updated !== current, content: updated };
}

// ──────────────────────────────────────────────────────────────────
// Main
// ──────────────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);
  const isCheck = args.includes('--check');
  const isQuiet = args.includes('--quiet');
  const swaggerArg = args.find(a => a.startsWith('--from-swagger='));
  const log = (msg: string) => { if (!isQuiet) console.log(msg); };

  let endpoints: Endpoint[];

  if (swaggerArg) {
    const url = swaggerArg.split('=')[1];
    log(`📡 Fetch Swagger from ${url}...`);
    endpoints = await extractFromSwagger(url);
  } else {
    log(`🔍 Scan static ${BACKEND_SRC}...`);
    endpoints = extractFromSource();
  }

  log(`   ${endpoints.length} endpoints trouvés.`);

  const generated = generateMarkdown(endpoints);
  const { changed, content } = injectIntoIntegrations(generated);

  if (isCheck) {
    if (changed) {
      console.error('❌ INTEGRATIONS.md section endpoints obsolète. Régénérez :');
      console.error('   node scripts/docs/openapi-to-md.ts');
      process.exit(1);
    }
    log('✅ INTEGRATIONS.md à jour.');
    return;
  }

  if (changed) {
    writeFileSync(INTEGRATIONS_MD, content, 'utf8');
    log(`✅ INTEGRATIONS.md mis à jour (${endpoints.length} endpoints).`);
  } else {
    log(`✓ INTEGRATIONS.md déjà à jour.`);
  }
}

main().catch(err => {
  console.error('❌ Erreur :', err.message);
  process.exit(1);
});
