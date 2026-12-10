import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose, { AnyBulkWriteOperation, Types } from 'mongoose';

/**
 * Seed additif cantine pour une ecole existante.
 *
 * Usage:
 *   npm run seed:coccinelle-cantine -- [ecoleId|nom] [--dry-run] [--from=YYYY-MM-DD] [--to=YYYY-MM-DD]
 *
 * Le seed:
 * - cree les menus cantine manquants depuis le debut de l'annee scolaire;
 * - reutilise les menus deja existants;
 * - alimente l'historique repas des eleves inscrits a la cantine;
 * - reste idempotent via upsert eleve/date et skip des menus deja presents.
 */

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const DEFAULT_SELECTOR = 'coccinelle montessori';
const MARKER = 'coccinelle-cantine-2025-2026';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const selector = args.find((arg) => !arg.startsWith('--')) ?? DEFAULT_SELECTOR;
const fromArg = valueArg('--from');
const toArg = valueArg('--to');

const School = mongoose.model('CantineSeedSchool', new mongoose.Schema({}, { collection: 'schools', strict: false }));
const Eleve = mongoose.model('CantineSeedEleve', new mongoose.Schema({}, { collection: 'eleves', strict: false }));
const Section = mongoose.model('CantineSeedSection', new mongoose.Schema({}, { collection: 'sections', strict: false }));
const User = mongoose.model('CantineSeedUser', new mongoose.Schema({}, { collection: 'users', strict: false }));
const CantineMenu = mongoose.model('CantineSeedMenu', new mongoose.Schema({}, { collection: 'cantine_menus', strict: false }));
const VieQuotidienne = mongoose.model('CantineSeedVieQuotidienne', new mongoose.Schema({}, { collection: 'vie_quotidienne', strict: false }));

type LooseDoc = Record<string, any>;
type LeanDoc = LooseDoc & { _id: Types.ObjectId };

type MenuTemplate = {
  platPrincipal: string;
  accompagnement: string;
  dessert: string;
  boisson: string;
  allergenes: string[];
  score: number;
};

type MenuSeed = MenuTemplate & {
  date: string;
  titre: string;
  menuCantine: string[];
};

const MENUS: MenuTemplate[] = [
  {
    platPrincipal: 'Riz sauce graine legere',
    accompagnement: 'Poisson grille',
    dessert: 'Banane douce',
    boisson: 'Eau filtree',
    allergenes: ['Poisson'],
    score: 82,
  },
  {
    platPrincipal: 'Attieke',
    accompagnement: 'Poulet grille',
    dessert: 'Orange',
    boisson: 'Bissap leger',
    allergenes: [],
    score: 78,
  },
  {
    platPrincipal: 'Riz gras aux legumes',
    accompagnement: 'Oeuf dur',
    dessert: 'Papaye',
    boisson: 'Eau filtree',
    allergenes: ['Oeuf'],
    score: 80,
  },
  {
    platPrincipal: 'Placali sauce gombo',
    accompagnement: 'Poisson braise',
    dessert: 'Ananas',
    boisson: 'Eau filtree',
    allergenes: ['Poisson'],
    score: 76,
  },
  {
    platPrincipal: 'Haricots au riz',
    accompagnement: 'Omelette',
    dessert: 'Pasteque',
    boisson: 'Jus de gingembre leger',
    allergenes: ['Oeuf'],
    score: 79,
  },
  {
    platPrincipal: 'Igname bouillie',
    accompagnement: 'Sauce tomate au thon',
    dessert: 'Mangue',
    boisson: 'Eau filtree',
    allergenes: ['Poisson'],
    score: 81,
  },
  {
    platPrincipal: 'Pates aux legumes',
    accompagnement: 'Viande mijotee',
    dessert: 'Yaourt nature',
    boisson: 'Eau filtree',
    allergenes: ['Gluten', 'Lait'],
    score: 77,
  },
  {
    platPrincipal: 'Foutou banane',
    accompagnement: 'Sauce claire poisson',
    dessert: 'Fruit de saison',
    boisson: 'Eau filtree',
    allergenes: ['Poisson'],
    score: 83,
  },
];

const HOLIDAYS = [
  ['2025-10-31', '2025-11-02'],
  ['2025-12-19', '2026-01-04'],
  ['2026-02-13', '2026-02-22'],
  ['2026-04-03', '2026-04-12'],
] as const;

function valueArg(prefix: string): string | undefined {
  const found = args.find((arg) => arg.startsWith(`${prefix}=`));
  return found?.slice(prefix.length + 1);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function schoolQueryFromSelector(value: string): Record<string, unknown> {
  if (Types.ObjectId.isValid(value)) {
    return { _id: new Types.ObjectId(value) };
  }

  return { nom: new RegExp(escapeRegex(value), 'i') };
}

function validateIsoDate(value: string, label: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${label} doit etre au format YYYY-MM-DD.`);
  }
  return value;
}

function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function atIso(date: string, hour = 12): Date {
  return new Date(`${date}T${String(hour).padStart(2, '0')}:00:00.000Z`);
}

function currentSchoolYearStart(today = new Date()): string {
  const year = today.getUTCMonth() >= 8 ? today.getUTCFullYear() : today.getUTCFullYear() - 1;
  return `${year}-09-01`;
}

function isWeekend(date: Date): boolean {
  const day = date.getUTCDay();
  return day === 0 || day === 6;
}

function inRange(day: string, start: string, end: string): boolean {
  return day >= start && day <= end;
}

function isHoliday(day: string): boolean {
  return HOLIDAYS.some(([start, end]) => inRange(day, start, end));
}

function buildSchoolDays(start: string, end: string): string[] {
  const days: string[] = [];
  const cursor = atIso(start, 0);
  const limit = atIso(end, 0);

  while (cursor <= limit) {
    const day = iso(cursor);
    if (!isWeekend(cursor) && !isHoliday(day)) {
      days.push(day);
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return days;
}

function pickRepas(index: number): 'bien' | 'tout' | 'peu' {
  if (index % 13 === 0) return 'peu';
  if (index % 5 === 0) return 'tout';
  return 'bien';
}

function pickHumeur(index: number): 'heureux' | 'neutre' | 'fatigue' {
  if (index % 17 === 0) return 'fatigue';
  if (index % 4 === 0) return 'neutre';
  return 'heureux';
}

function isMaternelle(section?: LeanDoc | null): boolean {
  return ['TPS', 'PS', 'MS', 'GS'].includes(String(section?.niveau ?? ''));
}

function buildMenu(day: string, index: number): MenuSeed {
  const template = MENUS[index % MENUS.length];
  return {
    ...template,
    date: day,
    titre: `Menu cantine du ${day}`,
    menuCantine: [template.platPrincipal, template.accompagnement, template.dessert, template.boisson],
    score: Math.min(92, template.score + (index % 7)),
  };
}

async function resolveSchool(): Promise<LeanDoc> {
  const school = await School.findOne(schoolQueryFromSelector(selector)).lean<LeanDoc>().exec();
  if (!school) {
    throw new Error(`Etablissement introuvable: ${selector}`);
  }
  return school;
}

async function resolveAuthor(ecoleId: Types.ObjectId): Promise<string> {
  const staff = await User.findOne({
    $or: [{ ecoleId }, { ecoleId: ecoleId.toString() }],
    roles: { $in: ['DIRECTEUR', 'ADMIN', 'ATSEM', 'ENSEIGNANT'] },
  })
    .sort({ createdAt: 1 })
    .lean<LeanDoc>()
    .exec();

  return staff?._id?.toString() ?? ecoleId.toString();
}

async function insertManyChunked(model: mongoose.Model<any>, docs: LooseDoc[], chunkSize = 500): Promise<void> {
  for (let index = 0; index < docs.length; index += chunkSize) {
    await model.insertMany(docs.slice(index, index + chunkSize), { ordered: false });
  }
}

async function bulkWriteChunked(model: mongoose.Model<any>, ops: AnyBulkWriteOperation[], chunkSize = 500): Promise<void> {
  for (let index = 0; index < ops.length; index += chunkSize) {
    await model.bulkWrite(ops.slice(index, index + chunkSize), { ordered: false });
  }
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);

  const school = await resolveSchool();
  const ecoleId = school._id;
  const start = validateIsoDate(fromArg ?? currentSchoolYearStart(), '--from');
  const end = validateIsoDate(toArg ?? new Date().toISOString().slice(0, 10), '--to');
  if (start > end) throw new Error('--from doit etre inferieur ou egal a --to.');

  const schoolDays = buildSchoolDays(start, end);
  const authorId = await resolveAuthor(ecoleId);

  const [sections, eleves, existingMenus] = await Promise.all([
    Section.find({ ecoleId, active: { $ne: false } }).lean<LeanDoc[]>().exec(),
    Eleve.find({ ecoleId, actif: true, inscritCantine: true }).lean<LeanDoc[]>().exec(),
    CantineMenu.find({ ecoleId, date: { $gte: start, $lte: end } }).lean<LeanDoc[]>().exec(),
  ]);

  if (eleves.length === 0) {
    throw new Error(`Aucun eleve actif inscrit a la cantine pour ${school.nom}.`);
  }

  const sectionsById = new Map(sections.map((section) => [section._id.toString(), section]));
  const menusByDate = new Map(existingMenus.map((menu) => [String(menu.date), menu]));
  const missingMenuDocs: LooseDoc[] = [];
  const allMenusByDate = new Map<string, MenuSeed | LeanDoc>();

  schoolDays.forEach((day, index) => {
    const existing = menusByDate.get(day);
    if (existing) {
      allMenusByDate.set(day, existing);
      return;
    }

    const menu = buildMenu(day, index);
    allMenusByDate.set(day, menu);
    missingMenuDocs.push({
      ecoleId,
      date: menu.date,
      titre: menu.titre,
      statut: 'publie',
      menuCantine: menu.menuCantine,
      platPrincipal: menu.platPrincipal,
      accompagnement: menu.accompagnement,
      dessert: menu.dessert,
      boisson: menu.boisson,
      allergenes: menu.allergenes,
      nutritionScore: menu.score,
      portions: eleves.length,
      notes: 'Menu genere depuis les donnees existantes de l etablissement.',
      actif: true,
      historique: [{
        action: 'create',
        at: new Date(),
        auteurId: authorId,
        auteurEmail: null,
        resume: `Seed cantine du ${menu.date}`,
        snapshot: { sourceDemo: MARKER, date: menu.date, menuCantine: menu.menuCantine },
      }],
      sourceDemo: MARKER,
    });
  });

  const vqOps: AnyBulkWriteOperation[] = [];
  for (const [studentIndex, eleve] of eleves.entries()) {
    const section = eleve.sectionId ? sectionsById.get(eleve.sectionId.toString()) : null;
    const maternelle = isMaternelle(section);

    for (const [dayIndex, day] of schoolDays.entries()) {
      const menu = allMenusByDate.get(day);
      if (!menu) continue;

      const attendanceBias = (studentIndex + dayIndex) % 19 === 0;
      if (attendanceBias) continue;

      vqOps.push({
        updateOne: {
          filter: { eleveId: eleve._id, date: day },
          update: {
            $set: {
              ecoleId,
              eleveId: eleve._id,
              date: day,
              repas: pickRepas(studentIndex + dayIndex),
              menuCantine: menu.menuCantine ?? [
                menu.platPrincipal,
                menu.accompagnement,
                menu.dessert,
                menu.boisson,
              ].filter(Boolean),
              platPrincipal: menu.platPrincipal ?? null,
              accompagnement: menu.accompagnement ?? null,
              dessert: menu.dessert ?? null,
              boisson: menu.boisson ?? null,
              sieste: maternelle ? ((studentIndex + dayIndex) % 4 === 0 ? 'courte' : 'normale') : null,
              humeur: pickHumeur(studentIndex + dayIndex),
              activites: maternelle
                ? ['Cantine', 'Temps calme', 'Jeux libres']
                : ['Cantine', 'Pause dejeuner'],
              commentaire: `${eleve.prenom ?? 'Eleve'} a pris son repas a la cantine.`,
              medicamentAdministre: false,
              noteMedicament: null,
              auteurId: authorId,
              sourceDemo: MARKER,
              updatedAt: atIso(day, 13),
            },
            $setOnInsert: { createdAt: atIso(day, 13) },
          },
          upsert: true,
        },
      });
    }
  }

  if (!dryRun) {
    if (missingMenuDocs.length > 0) {
      await insertManyChunked(CantineMenu, missingMenuDocs);
    }
    if (vqOps.length > 0) {
      await bulkWriteChunked(VieQuotidienne, vqOps);
    }
  }

  console.log(`Seed cantine: ${school.nom}`);
  console.log(`Periode: ${start} -> ${end}${dryRun ? ' (dry-run)' : ''}`);
  console.log(`Jours scolaires couverts: ${schoolDays.length}`);
  console.log(`Menus existants reutilises: ${existingMenus.length}`);
  console.log(`Menus a creer: ${missingMenuDocs.length}`);
  console.log(`Eleves inscrits cantine: ${eleves.length}`);
  console.log(`Historiques repas a upsert: ${vqOps.length}`);

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error('Seed cantine echoue:', error);
  try { await mongoose.disconnect(); } catch {}
  process.exit(1);
});
