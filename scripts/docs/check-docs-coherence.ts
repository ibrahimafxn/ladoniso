#!/usr/bin/env node
/**
 * check-docs-coherence.ts
 *
 * Vérifications de cohérence de la documentation produit Donisô.
 * Conçu pour tourner en CI (pas de mutation, exit !=0 si problème).
 *
 * Vérifie :
 *
 *   1. Liens markdown internes : tous les [texte](path/to/file.md) pointent vers des fichiers existants.
 *   2. Références ADR : si un *.md cite "ADR-NNN", le fichier `adr/ADR-NNN-*.md` doit exister.
 *   3. Frontmatter YAML : tous les fichiers de `04-backlog/` et `06-conception/adr/` ont un frontmatter valide avec `id`.
 *   4. Drift modèle de données : si des `*.schema.ts` ou `*.entity.ts` ont changé dans le commit et que `MODELE_DONNEES.md` n'est pas modifié, warning.
 *
 * Usage :
 *   node --experimental-strip-types scripts/docs/check-docs-coherence.ts
 *   node --experimental-strip-types scripts/docs/check-docs-coherence.ts --since=HEAD~1   # drift check
 *
 * Exit codes :
 *   0 : tout OK
 *   1 : erreurs bloquantes (liens cassés, ADR référencée inexistante, frontmatter cassé)
 *   2 : warnings seulement (drift modèle données) — non bloquant en CI
 */

import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, relative, resolve, basename } from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// ──────────────────────────────────────────────────────────────────
// Constantes
// ──────────────────────────────────────────────────────────────────

const REPO_ROOT = join(fileURLToPath(import.meta.url), '..', '..', '..');
const DOCS_ROOT = join(REPO_ROOT, 'docs', 'product');
const ADR_DIR = join(DOCS_ROOT, '06-conception', 'adr');
const MODELE_DONNEES = join(DOCS_ROOT, '06-conception', 'MODELE_DONNEES.md');

const REQUIRED_FRONTMATTER = ['id'];

// ──────────────────────────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────────────────────────

interface Issue {
  level: 'ERROR' | 'WARN';
  file: string;
  line?: number;
  message: string;
}

// ──────────────────────────────────────────────────────────────────
// Utils
// ──────────────────────────────────────────────────────────────────

function walkMd(dir: string, acc: string[] = []): string[] {
  if (!existsSync(dir)) return acc;
  for (const entry of readdirSync(dir)) {
    if (entry.startsWith('.') || entry === 'node_modules') continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walkMd(full, acc);
    else if (entry.endsWith('.md')) acc.push(full);
  }
  return acc;
}

// ──────────────────────────────────────────────────────────────────
// Check 1 — Liens markdown internes
// ──────────────────────────────────────────────────────────────────

function checkInternalLinks(files: string[]): Issue[] {
  const issues: Issue[] = [];
  // Capture [text](relative/path.md), [text](relative/path.md#anchor)
  const linkRe = /\[([^\]\n]+)\]\(([^)\s]+?)(?:#[^)\s]*)?\)/g;

  for (const file of files) {
    // Ignorer templates (placeholders intentionnels XX-xxx)
    if (basename(file).startsWith('_TEMPLATE')) continue;

    const content = readFileSync(file, 'utf8');
    const lines = content.split('\n');
    let lineNum = 0;
    for (const line of lines) {
      lineNum++;
      let m: RegExpExecArray | null;
      linkRe.lastIndex = 0;
      while ((m = linkRe.exec(line)) !== null) {
        const target = m[2];
        // Ignorer URLs externes, ancres, mailto, etc.
        if (/^(https?:|mailto:|tel:|#|data:)/i.test(target)) continue;
        // Ignorer images
        if (m.index > 0 && line[m.index - 1] === '!') continue;
        // Ignorer les placeholders évidents (XX, NNN, YYYY)
        if (/\b(XXX?|NNN|YYYY|placeholder)\b/i.test(target)) continue;
        // Ne checker que les liens .md (les autres = code, ressources éventuelles)
        if (!target.endsWith('.md') && !target.includes('.')) continue;

        const resolved = resolve(dirname(file), target);
        if (!existsSync(resolved)) {
          issues.push({
            level: 'ERROR',
            file: relative(REPO_ROOT, file),
            line: lineNum,
            message: `Lien cassé : "${target}" (résolu en ${relative(REPO_ROOT, resolved)})`,
          });
        }
      }
    }
  }
  return issues;
}

// ──────────────────────────────────────────────────────────────────
// Check 2 — Références ADR
// ──────────────────────────────────────────────────────────────────

function getExistingAdrs(): Set<string> {
  const set = new Set<string>();
  if (!existsSync(ADR_DIR)) return set;
  for (const f of readdirSync(ADR_DIR)) {
    const m = f.match(/^ADR-(\d{3})-/);
    if (m) set.add(`ADR-${m[1]}`);
  }
  return set;
}

function checkAdrReferences(files: string[]): Issue[] {
  const issues: Issue[] = [];
  const existing = getExistingAdrs();
  const adrRe = /\bADR-(\d{3})\b/g;

  for (const file of files) {
    // Skip the ADR INDEX.md and the ADR _TEMPLATE.md themselves
    if (file.includes('/adr/INDEX.md') || file.endsWith('_TEMPLATE.md')) continue;

    const content = readFileSync(file, 'utf8');
    const lines = content.split('\n');
    let lineNum = 0;
    const referencedInFile = new Set<string>();

    // Détecter une section "ADRs à rédiger / ADRs futurs" et ignorer toutes ses lignes
    let inFutureSection = false;
    for (const line of lines) {
      lineNum++;
      // Entrée/sortie de section "à rédiger / futurs"
      if (/^#{2,}\s*ADRs?\s+(à rédiger|futurs)/i.test(line)) inFutureSection = true;
      else if (/^#{1,3}\s/.test(line) && inFutureSection && !/ADRs?\s+(à rédiger|futurs)/i.test(line)) inFutureSection = false;
      if (inFutureSection) continue;
      if (/(à rédiger|à instruire|futurs identifiés|à venir)/i.test(line)) continue;

      let m: RegExpExecArray | null;
      adrRe.lastIndex = 0;
      while ((m = adrRe.exec(line)) !== null) {
        const ref = `ADR-${m[1]}`;
        if (referencedInFile.has(ref)) continue;
        referencedInFile.add(ref);
        if (!existing.has(ref)) {
          issues.push({
            level: 'ERROR',
            file: relative(REPO_ROOT, file),
            line: lineNum,
            message: `Référence à ${ref} mais aucun fichier adr/ADR-${m[1]}-*.md trouvé`,
          });
        }
      }
    }
  }
  return issues;
}

// ──────────────────────────────────────────────────────────────────
// Check 3 — Frontmatter YAML
// ──────────────────────────────────────────────────────────────────

function checkFrontmatter(files: string[]): Issue[] {
  const issues: Issue[] = [];

  for (const file of files) {
    // Ne contrôler que les fichiers où frontmatter est exigé par convention
    const rel = relative(REPO_ROOT, file);
    const requiresFrontmatter =
      rel.includes('/04-backlog/') ||
      rel.includes('/06-conception/adr/') ||
      rel.includes('/03-personas-parcours/personas/');
    if (!requiresFrontmatter) continue;

    // Skip templates et index générés
    const name = basename(file);
    if (name.startsWith('_TEMPLATE') || name === 'INDEX.md' || name === 'INDEX.generated.md') continue;

    const content = readFileSync(file, 'utf8');
    if (!content.startsWith('---\n')) {
      issues.push({
        level: 'ERROR',
        file: rel,
        message: `Frontmatter YAML manquant (attendu en tête de fichier)`,
      });
      continue;
    }
    const fmEnd = content.indexOf('\n---', 4);
    if (fmEnd === -1) {
      issues.push({ level: 'ERROR', file: rel, message: `Frontmatter mal fermé` });
      continue;
    }
    const fmContent = content.slice(4, fmEnd);
    for (const key of REQUIRED_FRONTMATTER) {
      const re = new RegExp(`^${key}\\s*:\\s*\\S`, 'm');
      if (!re.test(fmContent)) {
        issues.push({
          level: 'ERROR',
          file: rel,
          message: `Frontmatter sans champ obligatoire "${key}"`,
        });
      }
    }
  }
  return issues;
}

// ──────────────────────────────────────────────────────────────────
// Check 4 — Drift modèle de données (mode --since)
// ──────────────────────────────────────────────────────────────────

function checkModelDrift(since: string): Issue[] {
  const issues: Issue[] = [];
  let changedFiles: string[] = [];
  try {
    const output = execSync(`git diff --name-only ${since}`, { cwd: REPO_ROOT, encoding: 'utf8' });
    changedFiles = output.split('\n').filter(Boolean);
  } catch (e) {
    issues.push({
      level: 'WARN',
      file: '(git)',
      message: `Impossible de lire les changements git depuis ${since} : ${(e as Error).message}`,
    });
    return issues;
  }

  const schemaTouched = changedFiles.filter(f =>
    /backend\/src\/.+\.(schema|entity)\.ts$/.test(f)
  );
  if (schemaTouched.length === 0) return issues;

  const modeleTouched = changedFiles.some(f => f === 'docs/product/06-conception/MODELE_DONNEES.md');

  if (!modeleTouched) {
    issues.push({
      level: 'WARN',
      file: 'docs/product/06-conception/MODELE_DONNEES.md',
      message: `${schemaTouched.length} fichier(s) schema/entity modifié(s) sans mise à jour de MODELE_DONNEES.md : ${schemaTouched.slice(0, 5).join(', ')}${schemaTouched.length > 5 ? '...' : ''}`,
    });
  }
  return issues;
}

// ──────────────────────────────────────────────────────────────────
// Main
// ──────────────────────────────────────────────────────────────────

function main() {
  const args = process.argv.slice(2);
  const since = args.find(a => a.startsWith('--since='))?.split('=')[1];
  const isQuiet = args.includes('--quiet');
  const log = (msg: string) => { if (!isQuiet) console.log(msg); };

  log('🔎 check-docs-coherence');
  log('   • Listing markdown files...');
  const files = walkMd(DOCS_ROOT);
  log(`     ${files.length} fichiers .md analysés.`);

  const allIssues: Issue[] = [];

  log('   • [1/4] Liens markdown internes...');
  allIssues.push(...checkInternalLinks(files));

  log('   • [2/4] Références ADR...');
  allIssues.push(...checkAdrReferences(files));

  log('   • [3/4] Frontmatter YAML...');
  allIssues.push(...checkFrontmatter(files));

  if (since) {
    log(`   • [4/4] Drift modèle données depuis ${since}...`);
    allIssues.push(...checkModelDrift(since));
  } else {
    log('   • [4/4] Drift modèle données : skip (pas de --since)');
  }

  const errors = allIssues.filter(i => i.level === 'ERROR');
  const warnings = allIssues.filter(i => i.level === 'WARN');

  if (allIssues.length === 0) {
    log('\n✅ Aucune incohérence détectée.');
    return;
  }

  log(`\n📋 ${errors.length} erreur(s), ${warnings.length} warning(s) :\n`);

  for (const i of allIssues) {
    const prefix = i.level === 'ERROR' ? '❌' : '⚠️ ';
    const loc = i.line ? `${i.file}:${i.line}` : i.file;
    log(`  ${prefix} ${loc}`);
    log(`     ${i.message}`);
  }

  if (errors.length > 0) {
    console.error(`\n❌ ${errors.length} erreur(s) bloquante(s).`);
    process.exit(1);
  }
  if (warnings.length > 0) {
    console.warn(`\n⚠️  ${warnings.length} warning(s) — non bloquant.`);
    process.exit(2);
  }
}

main();
