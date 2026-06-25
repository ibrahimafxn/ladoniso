#!/usr/bin/env node
/**
 * sync-backlog.ts
 *
 * Génère automatiquement un INDEX du backlog depuis les frontmatters YAML
 * des fichiers epics/ et user-stories/, et vérifie la cohérence inter-fichiers.
 *
 * Usage :
 *   node --experimental-strip-types scripts/docs/sync-backlog.ts
 *   ou : npx tsx scripts/docs/sync-backlog.ts
 *
 * Options :
 *   --check  : mode CI — exit 1 si l'INDEX généré diffère du fichier existant
 *   --quiet  : pas d'output sauf erreurs
 *
 * Convention frontmatter :
 *   epics/EPIC-XX-*.md : { id, titre, priorité, statut, points_total, stories_count, owner, date_cible }
 *   user-stories/US-XX-NN-*.md : { id, titre, epic, priorité, points, statut, persona }
 */

import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

// ──────────────────────────────────────────────────────────────────
// Constantes
// ──────────────────────────────────────────────────────────────────

const REPO_ROOT = join(fileURLToPath(import.meta.url), '..', '..', '..');
const BACKLOG_DIR = join(REPO_ROOT, 'docs', 'product', '04-backlog');
const EPICS_DIR = join(BACKLOG_DIR, 'epics');
const STORIES_DIR = join(BACKLOG_DIR, 'user-stories');
const GENERATED_INDEX = join(BACKLOG_DIR, 'INDEX.generated.md');
const EXISTING_INDEX = join(BACKLOG_DIR, 'INDEX.md');

const STATUS_EMOJI: Record<string, string> = {
  'Fait': '✅',
  'Fait partiel': '🟢',
  'En cours': '🟡',
  'En recette': '🧪',
  'À faire': '⚪',
  'À démarrer': '⚪',
  'À découper': '✂️',
  'Bloqué': '🔴',
  'Critique': '🔴',
};

const PRIORITY_EMOJI: Record<string, string> = {
  'Critique': '🔴',
  'Haute': '🟠',
  'Moyenne': '🟡',
  'Basse': '🟢',
  '?': '·',
};

// ──────────────────────────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────────────────────────

type Frontmatter = Record<string, string | number | boolean>;

interface Epic {
  id: string;
  titre: string;
  priorité: string;
  statut: string;
  points_total: number;
  stories_count: number;
  owner?: string;
  date_cible?: string;
  file: string;
  stories: Story[];
}

interface Story {
  id: string;
  titre: string;
  epic: string;
  priorité: string;
  points: number;
  statut: string;
  persona?: string;
  file: string;
}

// ──────────────────────────────────────────────────────────────────
// Parsing YAML frontmatter (sans dépendance externe)
// ──────────────────────────────────────────────────────────────────

function parseFrontmatter(content: string): Frontmatter | null {
  const match = content.match(/^---\n([\s\S]*?)\n---/);
  if (!match) return null;

  const yaml = match[1];
  const result: Frontmatter = {};

  for (const line of yaml.split('\n')) {
    const m = line.match(/^([^:\s][^:]*)\s*:\s*(.+?)\s*$/);
    if (!m) continue;
    const [, key, rawValue] = m;
    const value = rawValue.replace(/^['"](.*)['"]$/, '$1');
    if (/^\d+$/.test(value)) result[key] = parseInt(value, 10);
    else if (value === 'true' || value === 'false') result[key] = value === 'true';
    else result[key] = value;
  }
  return result;
}

// ──────────────────────────────────────────────────────────────────
// Lecture des epics et stories
// ──────────────────────────────────────────────────────────────────

function readEpics(): Map<string, Epic> {
  const map = new Map<string, Epic>();
  if (!existsSync(EPICS_DIR)) return map;

  for (const file of readdirSync(EPICS_DIR)) {
    if (!file.match(/^EPIC-.+\.md$/) || file.startsWith('_')) continue;
    const content = readFileSync(join(EPICS_DIR, file), 'utf8');
    const fm = parseFrontmatter(content);
    if (!fm || !fm.id) {
      console.warn(`⚠️  Epic sans frontmatter id : ${file}`);
      continue;
    }
    map.set(String(fm.id), {
      id: String(fm.id),
      titre: String(fm.titre ?? '(sans titre)'),
      priorité: String(fm.priorité ?? '?'),
      statut: String(fm.statut ?? 'À faire'),
      points_total: Number(fm.points_total ?? 0),
      stories_count: Number(fm.stories_count ?? 0),
      owner: fm.owner ? String(fm.owner) : undefined,
      date_cible: fm.date_cible ? String(fm.date_cible) : undefined,
      file,
      stories: [],
    });
  }
  return map;
}

function readStories(epics: Map<string, Epic>): Story[] {
  const stories: Story[] = [];
  if (!existsSync(STORIES_DIR)) return stories;

  for (const file of readdirSync(STORIES_DIR)) {
    if (!file.match(/^US-.+\.md$/) || file.startsWith('_')) continue;
    const content = readFileSync(join(STORIES_DIR, file), 'utf8');
    const fm = parseFrontmatter(content);
    if (!fm || !fm.id) {
      console.warn(`⚠️  Story sans frontmatter id : ${file}`);
      continue;
    }
    const story: Story = {
      id: String(fm.id),
      titre: String(fm.titre ?? '(sans titre)'),
      epic: String(fm.epic ?? ''),
      priorité: String(fm.priorité ?? '?'),
      points: Number(fm.points ?? 0),
      statut: String(fm.statut ?? 'À faire'),
      persona: fm.persona ? String(fm.persona) : undefined,
      file,
    };
    stories.push(story);
    const epic = epics.get(story.epic);
    if (epic) epic.stories.push(story);
  }
  return stories;
}

// ──────────────────────────────────────────────────────────────────
// Vérifications de cohérence
// ──────────────────────────────────────────────────────────────────

interface Issue {
  level: 'ERROR' | 'WARN';
  message: string;
}

function checkConsistency(epics: Map<string, Epic>, stories: Story[]): Issue[] {
  const issues: Issue[] = [];

  // 1. Toute story doit référencer un épic existant
  for (const s of stories) {
    if (!s.epic) {
      issues.push({ level: 'ERROR', message: `Story ${s.id} (${s.file}) n'a pas de champ "epic"` });
    } else if (!epics.has(s.epic)) {
      issues.push({ level: 'ERROR', message: `Story ${s.id} référence epic "${s.epic}" qui n'existe pas` });
    }
  }

  // 2. Cohérence stories_count et points_total déclarés vs réels
  for (const epic of epics.values()) {
    const realCount = epic.stories.length;
    const realPoints = epic.stories.reduce((acc, s) => acc + s.points, 0);
    if (epic.stories_count !== realCount) {
      issues.push({
        level: 'WARN',
        message: `Epic ${epic.id} déclare stories_count=${epic.stories_count} mais ${realCount} stories trouvées`,
      });
    }
    if (epic.points_total !== realPoints) {
      issues.push({
        level: 'WARN',
        message: `Epic ${epic.id} déclare points_total=${epic.points_total} mais ${realPoints} points cumulés (sur les stories rattachées)`,
      });
    }
  }

  // 3. Stories de plus de 13 points = signal de découpe
  for (const s of stories) {
    if (s.points > 13) {
      issues.push({
        level: 'WARN',
        message: `Story ${s.id} fait ${s.points} pts (> 13 = INVEST violation : à découper)`,
      });
    }
  }

  return issues;
}

// ──────────────────────────────────────────────────────────────────
// Génération du INDEX.generated.md
// ──────────────────────────────────────────────────────────────────

function statusBadge(status: string): string {
  return `${STATUS_EMOJI[status] ?? '·'} ${status}`;
}

function priorityBadge(priority: string): string {
  return `${PRIORITY_EMOJI[priority] ?? '·'} ${priority}`;
}

function generateIndex(epics: Map<string, Epic>, stories: Story[], issues: Issue[]): string {
  const totalPoints = stories.reduce((acc, s) => acc + s.points, 0);
  const donePoints = stories.filter(s => s.statut === 'Fait').reduce((acc, s) => acc + s.points, 0);
  const partialPoints = stories.filter(s => s.statut === 'Fait partiel').reduce((acc, s) => acc + s.points, 0);
  const reviewPoints = stories.filter(s => s.statut === 'En recette').reduce((acc, s) => acc + s.points, 0);
  const inProgressPoints = stories.filter(s => s.statut === 'En cours').reduce((acc, s) => acc + s.points, 0);
  const epicsArray = Array.from(epics.values()).sort((a, b) => a.id.localeCompare(b.id));
  const storiesArray = [...stories].sort((a, b) => a.id.localeCompare(b.id));

  const now = new Date().toISOString().slice(0, 10);

  let out = '';
  out += `---\n`;
  out += `id: BACKLOG-INDEX-GENERATED\n`;
  out += `titre: Index automatique du backlog Donisô\n`;
  out += `date_génération: ${now}\n`;
  out += `généré_par: scripts/docs/sync-backlog.ts\n`;
  out += `note: NE PAS ÉDITER À LA MAIN — régénéré à chaque CI\n`;
  out += `---\n\n`;

  out += `# 📚 Index du backlog (généré)\n\n`;
  out += `> Cet index est **généré automatiquement** depuis les frontmatters des fichiers de \`epics/\` et \`user-stories/\`. Ne pas éditer à la main.\n`;
  out += `> Pour la version éditoriale, voir [INDEX.md](INDEX.md).\n\n`;

  out += `## Synthèse\n\n`;
  out += `| Indicateur | Valeur |\n|------------|--------|\n`;
  out += `| Épics totaux | **${epicsArray.length}** |\n`;
  out += `| User stories | **${storiesArray.length}** |\n`;
  out += `| Points totaux | **${totalPoints} pts** |\n`;
  out += `| Points livrés | **${donePoints} pts** (${totalPoints ? Math.round(100 * donePoints / totalPoints) : 0}%) |\n`;
  out += `| Points faits partiels | **${partialPoints} pts** |\n`;
  out += `| Points en recette | **${reviewPoints} pts** |\n`;
  out += `| Points en cours | **${inProgressPoints} pts** |\n`;
  out += `| Issues détectées | ${issues.length} (${issues.filter(i => i.level === 'ERROR').length} erreurs / ${issues.filter(i => i.level === 'WARN').length} warnings) |\n\n`;

  out += `## Épics\n\n`;
  out += `| ID | Titre | Priorité | Statut | Stories | Points |\n`;
  out += `|----|-------|----------|--------|---------|--------|\n`;
  for (const e of epicsArray) {
    const link = `[${e.id}](epics/${e.file})`;
    out += `| ${link} | ${e.titre} | ${priorityBadge(e.priorité)} | ${statusBadge(e.statut)} | ${e.stories.length} | ${e.points_total} |\n`;
  }
  out += `\n`;

  out += `## User stories (groupées par épic)\n\n`;
  for (const e of epicsArray) {
    out += `### ${e.id} — ${e.titre}\n\n`;
    if (e.stories.length === 0) {
      out += `_Aucune story rattachée._\n\n`;
      continue;
    }
    out += `| ID | Titre | Priorité | Pts | Statut | Persona |\n`;
    out += `|----|-------|----------|----:|--------|---------|\n`;
    for (const s of e.stories.sort((a, b) => a.id.localeCompare(b.id))) {
      const link = `[${s.id}](user-stories/${s.file})`;
      out += `| ${link} | ${s.titre} | ${priorityBadge(s.priorité)} | ${s.points} | ${statusBadge(s.statut)} | ${s.persona ?? '—'} |\n`;
    }
    out += `\n`;
  }

  // Orphelins (stories sans épic existant)
  const orphans = storiesArray.filter(s => !epics.has(s.epic));
  if (orphans.length > 0) {
    out += `## ⚠️ Stories orphelines (épic référencé inexistant)\n\n`;
    for (const s of orphans) {
      out += `- \`${s.id}\` (${s.file}) → epic="${s.epic}"\n`;
    }
    out += `\n`;
  }

  if (issues.length > 0) {
    out += `## ⚠️ Issues de cohérence\n\n`;
    const errors = issues.filter(i => i.level === 'ERROR');
    const warnings = issues.filter(i => i.level === 'WARN');
    if (errors.length > 0) {
      out += `### Erreurs (${errors.length})\n\n`;
      for (const e of errors) out += `- ❌ ${e.message}\n`;
      out += `\n`;
    }
    if (warnings.length > 0) {
      out += `### Warnings (${warnings.length})\n\n`;
      for (const w of warnings) out += `- ⚠️ ${w.message}\n`;
      out += `\n`;
    }
  }

  return `${out.trimEnd()}\n`;
}

// ──────────────────────────────────────────────────────────────────
// Main
// ──────────────────────────────────────────────────────────────────

function main() {
  const args = process.argv.slice(2);
  const isCheck = args.includes('--check');
  const isQuiet = args.includes('--quiet');

  const log = (msg: string) => { if (!isQuiet) console.log(msg); };

  log('🔄 sync-backlog : lecture des epics et stories...');
  const epics = readEpics();
  const stories = readStories(epics);
  log(`   ${epics.size} epics, ${stories.length} stories trouvés.`);

  log('🔍 Vérification de cohérence...');
  const issues = checkConsistency(epics, stories);
  const errors = issues.filter(i => i.level === 'ERROR');

  log('📝 Génération INDEX.generated.md...');
  const generated = generateIndex(epics, stories, issues);

  if (isCheck) {
    // Mode CI : exit non-zéro si le fichier généré diffère de ce qui est commité
    if (existsSync(GENERATED_INDEX)) {
      const existing = readFileSync(GENERATED_INDEX, 'utf8');
      if (existing !== generated) {
        console.error('❌ INDEX.generated.md est obsolète. Régénérez et committez :');
        console.error('   node scripts/docs/sync-backlog.ts');
        process.exit(1);
      }
    } else {
      console.error('❌ INDEX.generated.md absent. Générez-le :');
      console.error('   node scripts/docs/sync-backlog.ts');
      process.exit(1);
    }
    if (errors.length > 0) {
      console.error(`❌ ${errors.length} erreur(s) de cohérence détectée(s) :`);
      for (const e of errors) console.error(`   - ${e.message}`);
      process.exit(1);
    }
    log('✅ INDEX.generated.md à jour, cohérence OK.');
    return;
  }

  writeFileSync(GENERATED_INDEX, generated, 'utf8');
  log(`✅ ${GENERATED_INDEX} régénéré.`);

  if (issues.length > 0) {
    log(`\n⚠️  ${issues.length} issue(s) de cohérence :`);
    for (const i of issues) {
      const prefix = i.level === 'ERROR' ? '❌' : '⚠️ ';
      log(`   ${prefix} ${i.message}`);
    }
    if (errors.length > 0) {
      process.exit(1);
    }
  }
}

main();
