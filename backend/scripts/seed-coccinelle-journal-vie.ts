/**
 * Seed dedie au journal de vie de l'ecole Coccinelle.
 *
 * Usage:
 *   npm run seed:coccinelle-journal-vie -- <ecoleId|nom_ou_partie_du_nom> [--to=YYYY-MM-DD] [--dry-run]
 *
 * Objectif:
 * - prendre une ecole existante
 * - selectionner une classe representative par niveau
 * - generer des publications du journal de vie depuis la rentree jusqu'a la date cible
 * - uploader des visuels SVG artificiels visibles par les parents dans le journal
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose, { Types } from 'mongoose';
import * as Minio from 'minio';

if (process.env.NODE_ENV === 'production') {
  console.error('Refus d execution: NODE_ENV=production.');
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const DEFAULT_TO_ISO = new Date().toISOString().slice(0, 10);
const START_ISO = '2025-09-08';
const ANNEE_SCOL = '2025-2026';
const MARKER = 'coccinelle-journal-vie-2025-2026';

const args = process.argv.slice(2);
const selectorArg = args.find((arg) => !arg.startsWith('--')) ?? 'coccinelle montessori';
const dryRun = args.includes('--dry-run');
const toArg = args.find((arg) => arg.startsWith('--to='))?.split('=')[1] ?? DEFAULT_TO_ISO;

if (!/^\d{4}-\d{2}-\d{2}$/.test(toArg)) {
  console.error('--to doit etre au format YYYY-MM-DD');
  process.exit(1);
}

const School = mongoose.model('JournalVieSeedSchool', new mongoose.Schema({}, { collection: 'schools', strict: false }));
const Section = mongoose.model('JournalVieSeedSection', new mongoose.Schema({}, { collection: 'sections', strict: false }));
const User = mongoose.model('JournalVieSeedUser', new mongoose.Schema({}, { collection: 'users', strict: false }));
const PostDuJour = mongoose.model('JournalVieSeedPostDuJour', new mongoose.Schema({}, { collection: 'posts_du_jour', strict: false }));

type LeanDoc = Record<string, unknown>;

type SchoolDoc = {
  _id: Types.ObjectId;
  nom: string;
};

type SectionDoc = {
  _id: Types.ObjectId;
  nom: string;
  niveau: string;
  serie: string | null;
  enseignantId?: Types.ObjectId | string | null;
};

type JournalTheme = {
  title: string;
  subtitle: string;
  caption: string;
  emoji: string;
  palette: readonly [string, string];
  accent: string;
};

const SCHOOL_LEVEL_ORDER = ['TPS', 'PS', 'MS', 'GS', 'CP1', 'CP2', 'CE1', 'CE2', 'CM1', 'CM2'] as const;
const SCHOOL_HOLIDAYS = [
  { start: '2025-10-29', end: '2025-11-02' },
  { start: '2025-12-20', end: '2026-01-04' },
  { start: '2026-02-18', end: '2026-02-22' },
  { start: '2026-04-01', end: '2026-04-12' },
];

const MATERNELLE_THEMES: JournalTheme[] = [
  { title: 'Atelier langage', subtitle: 'Ecoute, vocabulaire et reformulation', caption: 'Les enfants ont raconte, mime et nomme les objets du quotidien.', emoji: '📖', palette: ['#f97316', '#fb7185'], accent: '#facc15' },
  { title: 'Vie pratique', subtitle: 'Transvaser, verser, ranger et manipuler', caption: 'Un temps calme pour developper la concentration et la precision du geste.', emoji: '🫙', palette: ['#0f766e', '#14b8a6'], accent: '#99f6e4' },
  { title: 'Motricite', subtitle: 'Equilibre, coordination et deplacement', caption: 'Parcours moteur et jeux d equilibre ont rythme la matinee.', emoji: '🏃', palette: ['#2563eb', '#38bdf8'], accent: '#fbbf24' },
  { title: 'Atelier sensoriel', subtitle: 'Formes, couleurs et comparaison', caption: 'Observation et manipulation de materiel inspire de Montessori.', emoji: '🧩', palette: ['#7c3aed', '#c084fc'], accent: '#fb7185' },
  { title: 'Chants et rythme', subtitle: 'Voix, percussions et memoire', caption: 'Petit concert de classe avec comptines et instruments simples.', emoji: '🎵', palette: ['#db2777', '#fb7185'], accent: '#fde68a' },
  { title: 'Exploration du monde', subtitle: 'Nature, saisons et curiosite', caption: 'Une decouverte guidee des plantes, des couleurs et des saisons.', emoji: '🌱', palette: ['#16a34a', '#84cc16'], accent: '#22d3ee' },
];

const PRIMAIRE_THEMES: JournalTheme[] = [
  { title: 'Lecture guidée', subtitle: 'Comprendre un texte court et en parler', caption: 'Lecture collective puis questions rapides pour verifier la comprehension.', emoji: '📚', palette: ['#1d4ed8', '#60a5fa'], accent: '#fbbf24' },
  { title: 'Maths en manipulation', subtitle: 'Calcul, logique et strategie', caption: 'Les eleves ont resolu des problemes avec des objets et des schémas.', emoji: '🔢', palette: ['#7c3aed', '#a78bfa'], accent: '#f59e0b' },
  { title: 'Sciences et observation', subtitle: 'Observer, classer, expliquer', caption: 'Experience simple et trace ecrite au tableau pour consolider les acquis.', emoji: '🔬', palette: ['#0f766e', '#22c55e'], accent: '#bef264' },
  { title: 'Production ecrite', subtitle: 'Ecrire pour raconter et expliquer', caption: 'Rédaction courte, relecture collective et correction guidee.', emoji: '✍️', palette: ['#ea580c', '#fb923c'], accent: '#fde047' },
  { title: 'Arts et expression', subtitle: 'Dessin, peinture et mise en couleur', caption: 'Une activite artistique pour valoriser la creativite et la precision.', emoji: '🎨', palette: ['#db2777', '#f472b6'], accent: '#67e8f9' },
  { title: 'EPS et cooperation', subtitle: 'Bouger, jouer et respecter les regles', caption: 'Jeux collectifs et relais pour renforcer l esprit d equipe.', emoji: '🏅', palette: ['#dc2626', '#f97316'], accent: '#93c5fd' },
];

function createMinioClient(): Minio.Client {
  const endpoint = process.env.MINIO_ENDPOINT;
  const port = process.env.MINIO_PORT;
  const accessKey = process.env.MINIO_ACCESS_KEY;
  const secretKey = process.env.MINIO_SECRET_KEY;
  const bucket = process.env.MINIO_BUCKET_PHOTOS;
  if (!endpoint || !port || !accessKey || !secretKey || !bucket) {
    throw new Error('Variables MinIO manquantes pour uploader les visuels du journal de vie.');
  }
  return new Minio.Client({
    endPoint: endpoint,
    port: Number(port),
    useSSL: process.env.MINIO_USE_SSL === 'true',
    accessKey,
    secretKey,
    region: process.env.MINIO_REGION ?? 'auto',
  });
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function atIso(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

function isWeekend(date: Date): boolean {
  return [0, 6].includes(date.getUTCDay());
}

function isHoliday(date: Date): boolean {
  const value = iso(date);
  return SCHOOL_HOLIDAYS.some((holiday) => value >= holiday.start && value <= holiday.end);
}

function buildSchoolDays(startIso: string, endIso: string): string[] {
  const out: string[] = [];
  for (let cursor = atIso(startIso); cursor <= atIso(endIso); cursor = addDays(cursor, 1)) {
    if (!isWeekend(cursor) && !isHoliday(cursor)) out.push(iso(cursor));
  }
  return out;
}

function hashSeed(value: string): number {
  let seed = 2166136261;
  for (let i = 0; i < value.length; i++) {
    seed ^= value.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  return seed >>> 0;
}

function pickTheme(section: SectionDoc, dateIso: string): JournalTheme {
  const themes = ['TPS', 'PS', 'MS', 'GS'].includes(section.niveau) ? MATERNELLE_THEMES : PRIMAIRE_THEMES;
  return themes[hashSeed(`${section._id.toString()}:${dateIso}`) % themes.length];
}

function buildVisual(opts: {
  schoolName: string;
  section: SectionDoc;
  dateIso: string;
  theme: JournalTheme;
}): Buffer {
  const level = opts.section.niveau;
  const sectionLabel = opts.section.serie ? `${opts.section.nom} · ${opts.section.serie}` : opts.section.nom;
  const svg = `
  <svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${opts.theme.palette[0]}"/>
        <stop offset="100%" stop-color="${opts.theme.palette[1]}"/>
      </linearGradient>
      <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="22" stdDeviation="26" flood-color="#0f172a" flood-opacity=".24"/>
      </filter>
    </defs>
    <rect width="1200" height="900" rx="44" fill="url(#bg)"/>
    <circle cx="1040" cy="120" r="122" fill="rgba(255,255,255,.14)"/>
    <circle cx="1080" cy="640" r="170" fill="rgba(255,255,255,.10)"/>
    <circle cx="180" cy="140" r="78" fill="rgba(255,255,255,.14)"/>
    <path d="M-20 690C170 590 320 760 500 674s290-108 420-44 250 52 320-26v300H-20z" fill="rgba(255,255,255,.10)"/>
    <g filter="url(#shadow)">
      <rect x="72" y="72" width="1056" height="756" rx="36" fill="rgba(255,255,255,.18)" stroke="rgba(255,255,255,.26)"/>
    </g>
    <rect x="110" y="112" width="230" height="44" rx="22" fill="rgba(255,255,255,.20)"/>
    <text x="225" y="142" text-anchor="middle" font-size="22" font-weight="800" fill="#fff" font-family="Arial, Helvetica, sans-serif">Journal de vie</text>

    <text x="110" y="214" font-size="26" font-weight="700" fill="rgba(255,255,255,.92)" font-family="Arial, Helvetica, sans-serif">${escapeXml(opts.schoolName)}</text>
    <text x="110" y="280" font-size="56" font-weight="900" fill="#fff" font-family="Arial, Helvetica, sans-serif">${escapeXml(opts.theme.title)}</text>
    <text x="110" y="334" font-size="26" font-weight="700" fill="rgba(255,255,255,.92)" font-family="Arial, Helvetica, sans-serif">${escapeXml(opts.theme.subtitle)}</text>

    <g transform="translate(110,382)">
      <rect x="0" y="0" width="420" height="190" rx="28" fill="rgba(255,255,255,.18)" stroke="rgba(255,255,255,.20)"/>
      <text x="210" y="118" text-anchor="middle" font-size="122" font-weight="700" font-family="Arial, Helvetica, sans-serif">${opts.theme.emoji}</text>
    </g>

    <g transform="translate(580,378)">
      <rect x="0" y="0" width="460" height="240" rx="28" fill="rgba(15,23,42,.12)" stroke="rgba(255,255,255,.18)"/>
      <text x="32" y="54" font-size="24" font-weight="800" fill="#fff" font-family="Arial, Helvetica, sans-serif">${escapeXml(sectionLabel)}</text>
      <text x="32" y="104" font-size="28" font-weight="900" fill="#fff" font-family="Arial, Helvetica, sans-serif">${escapeXml(level)}</text>
      <text x="32" y="156" font-size="22" font-weight="600" fill="rgba(255,255,255,.92)" font-family="Arial, Helvetica, sans-serif">${escapeXml(opts.theme.caption)}</text>
      <text x="32" y="202" font-size="20" font-weight="700" fill="rgba(255,255,255,.85)" font-family="Arial, Helvetica, sans-serif">${escapeXml(opts.dateIso)}</text>
    </g>

    <rect x="110" y="648" width="950" height="88" rx="24" fill="rgba(255,255,255,.18)" stroke="rgba(255,255,255,.20)"/>
    <text x="144" y="704" font-size="28" font-weight="800" fill="#fff" font-family="Arial, Helvetica, sans-serif">Activite du jour :</text>
    <text x="390" y="704" font-size="26" font-weight="600" fill="rgba(255,255,255,.94)" font-family="Arial, Helvetica, sans-serif">${escapeXml(opts.theme.caption)}</text>

    <circle cx="1020" cy="750" r="56" fill="${opts.theme.accent}" opacity=".96"/>
    <text x="1020" y="766" text-anchor="middle" font-size="32" font-weight="900" fill="#fff" font-family="Arial, Helvetica, sans-serif">✦</text>
  </svg>`;
  return Buffer.from(svg.trim(), 'utf8');
}

function levelKey(niveau: string): typeof SCHOOL_LEVEL_ORDER[number] | null {
  return (SCHOOL_LEVEL_ORDER as readonly string[]).includes(niveau) ? (niveau as typeof SCHOOL_LEVEL_ORDER[number]) : null;
}

function pickRepresentativeSections(sections: SectionDoc[]): SectionDoc[] {
  const byLevel = new Map<string, SectionDoc[]>();
  for (const section of sections) {
    const key = levelKey(section.niveau);
    if (!key) continue;
    if (!byLevel.has(key)) byLevel.set(key, []);
    byLevel.get(key)!.push(section);
  }

  return SCHOOL_LEVEL_ORDER
    .map((level) => byLevel.get(level)?.[0])
    .filter((section): section is SectionDoc => !!section);
}

async function insertManyChunked(model: mongoose.Model<any>, docs: LeanDoc[], chunkSize = 500): Promise<void> {
  for (let index = 0; index < docs.length; index += chunkSize) {
    await model.insertMany(docs.slice(index, index + chunkSize), { ordered: false });
  }
}

async function resolveSchool(selector: string): Promise<SchoolDoc | null> {
  let school: SchoolDoc | null = null;
  if (Types.ObjectId.isValid(selector)) {
    school = await School.findById(selector).lean().exec() as unknown as SchoolDoc | null;
  }
  if (!school) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    school = await School.findOne({ nom: new RegExp(escaped, 'i') }).lean().exec() as unknown as SchoolDoc | null;
  }
  return school;
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);

  const school = await resolveSchool(selectorArg);
  if (!school) throw new Error(`Ecole introuvable pour le selecteur "${selectorArg}".`);

  const schoolId = school._id;
  const schoolIdStr = schoolId.toString();
  const sections = await Section.find({ ecoleId: schoolId }).lean().exec() as unknown as SectionDoc[];
  const targetSections = pickRepresentativeSections(sections);

  if (targetSections.length === 0) {
    throw new Error(`Aucune classe representative trouvee pour ${school.nom}.`);
  }

  const staff = await User.findOne({
    ecoleId: schoolIdStr,
    roles: { $in: ['DIRECTEUR', 'ADMIN', 'ENSEIGNANT', 'ATSEM'] },
  }).sort({ createdAt: 1 }).lean().exec() as unknown as { _id?: string } | null;
  const authorId = staff?._id?.toString() ?? schoolIdStr;

  const schoolDays = buildSchoolDays(START_ISO, toArg);
  const postsBatch: LeanDoc[] = [];
  const perLevelCount = new Map<string, number>();

  if (!dryRun) {
    await PostDuJour.deleteMany({ ecoleId: schoolId });
  }

  let client: Minio.Client | null = null;
  let bucket = '';
  if (!dryRun) {
    client = createMinioClient();
    bucket = process.env.MINIO_BUCKET_PHOTOS!;
  }

  for (const [sectionIndex, section] of targetSections.entries()) {
    const schedule = schoolDays.filter((_, dayIndex) => (dayIndex + sectionIndex * 2) % 8 === 0);
    perLevelCount.set(section.niveau, schedule.length);

    for (const dateIso of schedule) {
      const theme = pickTheme(section, dateIso);
      const objectPath = `${schoolIdStr}/posts-du-jour/${section._id.toString()}/${dateIso}.svg`;
      if (!dryRun) {
        const buffer = buildVisual({ schoolName: school.nom, section, dateIso, theme });
        await client!.putObject(bucket, objectPath, buffer, buffer.length, {
          'Content-Type': 'image/svg+xml',
        });
      }
      postsBatch.push({
        ecoleId: schoolId,
        sectionId: section._id,
        date: dateIso,
        minioPath: objectPath,
        legende: `${section.nom} - ${theme.caption}`,
        auteurId: authorId,
        sourceDemo: MARKER,
        anneeScol: ANNEE_SCOL,
      });
    }
  }

  if (!dryRun) {
    await insertManyChunked(PostDuJour, postsBatch, 500);
  }

  console.log(`Seed journal de vie pret pour: ${school.nom}`);
  console.log(`Periode: ${START_ISO} -> ${toArg}${dryRun ? ' (dry-run)' : ''}`);
  console.log(`Classes representatives: ${targetSections.length}`);
  console.log(`Posts generes: ${postsBatch.length}`);
  for (const section of targetSections) {
    console.log(`- ${section.niveau} ${section.nom}: ${perLevelCount.get(section.niveau) ?? 0} posts`);
  }
  if (!dryRun) {
    console.log('Visuels SVG charges dans MinIO et posts-du-jour mis a jour.');
  }

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error('Seed echoue:', error);
  try { await mongoose.disconnect(); } catch {}
  process.exit(1);
});
