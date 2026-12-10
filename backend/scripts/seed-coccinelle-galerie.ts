/**
 * Seed massif de galerie pour la presentation Coccinelle.
 *
 * Usage:
 *   npm run seed:coccinelle-galerie -- <ecoleId|nom_ou_partie_du_nom> [--to=YYYY-MM-DD] [--dry-run]
 *
 * Le script s'appuie sur l'agenda existant de l'ecole et cree plusieurs
 * images artificielles par evenement dans `galerie_photos`.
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
const START_ISO = '2025-09-08';
const DEFAULT_TO_ISO = new Date().toISOString().slice(0, 10);
const MARKER = 'coccinelle-galerie-agenda-2025-2026';

const args = process.argv.slice(2);
const selectorArg = args.find((arg) => !arg.startsWith('--')) ?? 'coccinelle montessori';
const dryRun = args.includes('--dry-run');
const toArg = args.find((arg) => arg.startsWith('--to='))?.split('=')[1] ?? DEFAULT_TO_ISO;

if (!/^\d{4}-\d{2}-\d{2}$/.test(toArg)) {
  console.error('--to doit etre au format YYYY-MM-DD');
  process.exit(1);
}

const School = mongoose.model('CoccinelleGalerieSchool', new mongoose.Schema({}, { collection: 'schools', strict: false }));
const User = mongoose.model('CoccinelleGalerieUser', new mongoose.Schema({}, { collection: 'users', strict: false }));
const Section = mongoose.model('CoccinelleGalerieSection', new mongoose.Schema({}, { collection: 'sections', strict: false }));
const Evenement = mongoose.model('CoccinelleGalerieEvenement', new mongoose.Schema({}, { collection: 'evenements', strict: false }));
const GaleriePhoto = mongoose.model('CoccinelleGaleriePhoto', new mongoose.Schema({}, { collection: 'galerie_photos', strict: false }));

type LeanDoc = Record<string, unknown>;

type SchoolDoc = {
  _id: Types.ObjectId;
  nom: string;
};

type SectionDoc = {
  _id: Types.ObjectId;
  nom: string;
  niveau: string;
  serie?: string | null;
};

type EventDoc = {
  _id: Types.ObjectId;
  ecoleId: Types.ObjectId;
  titre: string;
  description?: string | null;
  dateDebut: Date;
  dateFin: Date;
  type: string;
  sectionId?: Types.ObjectId | null;
  visibleParents?: boolean;
  creePar?: Types.ObjectId | string | null;
};

type ShotDef = {
  slug: string;
  title: string;
  caption: string;
  layout: 'group' | 'workshop' | 'detail' | 'outdoor' | 'presentation' | 'souvenir';
};

type Palette = readonly [string, string, string, string];

const SHOTS: ShotDef[] = [
  {
    slug: 'accueil',
    title: 'Accueil des familles',
    caption: 'Arrivee progressive, sourires et installation dans le rythme de la journee.',
    layout: 'group',
  },
  {
    slug: 'atelier',
    title: 'Atelier guide',
    caption: 'Manipulation, observation et entraide autour de l activite pedagogique.',
    layout: 'workshop',
  },
  {
    slug: 'details',
    title: 'Details du travail',
    caption: 'Zoom sur le materiel, les productions et les gestes d apprentissage.',
    layout: 'detail',
  },
  {
    slug: 'classe',
    title: 'Vie de classe',
    caption: 'Temps collectif, consignes partagees et progression visible des enfants.',
    layout: 'presentation',
  },
  {
    slug: 'exterieur',
    title: 'Moment en mouvement',
    caption: 'Activite motrice, decouverte ou pause active dans un cadre securise.',
    layout: 'outdoor',
  },
  {
    slug: 'souvenir',
    title: 'Souvenir de la journee',
    caption: 'Une trace visuelle claire pour raconter l evenement aux familles.',
    layout: 'souvenir',
  },
];

const PALETTES: Record<string, Palette> = {
  ACTIVITE: ['#0f766e', '#14b8a6', '#f59e0b', '#fef3c7'],
  SORTIE: ['#1d4ed8', '#38bdf8', '#22c55e', '#dcfce7'],
  REUNION: ['#4338ca', '#8b5cf6', '#f97316', '#ffedd5'],
  RAPPEL: ['#b45309', '#f59e0b', '#0ea5e9', '#e0f2fe'],
  INTERVENANT: ['#be123c', '#fb7185', '#7c3aed', '#f5f3ff'],
  RYTHME: ['#047857', '#84cc16', '#2563eb', '#dbeafe'],
  CONGE: ['#475569', '#94a3b8', '#0f766e', '#ecfdf5'],
  AUTRE: ['#0f172a', '#64748b', '#f97316', '#fff7ed'],
};

function createMinioClient(): Minio.Client {
  const endpoint = process.env.MINIO_ENDPOINT;
  const port = process.env.MINIO_PORT;
  const accessKey = process.env.MINIO_ACCESS_KEY;
  const secretKey = process.env.MINIO_SECRET_KEY;
  const bucket = process.env.MINIO_BUCKET_PHOTOS;
  if (!endpoint || !port || !accessKey || !secretKey || !bucket) {
    throw new Error('Variables MinIO manquantes pour uploader les images de galerie.');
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

function safeSegment(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72) || 'album';
}

function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function monthLabel(date: Date): string {
  const labels = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
  return `${labels[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

function hashSeed(value: string): number {
  let seed = 2166136261;
  for (let i = 0; i < value.length; i++) {
    seed ^= value.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  return seed >>> 0;
}

function pickPalette(type: string): Palette {
  return PALETTES[type] ?? PALETTES.AUTRE;
}

function drawChildren(layout: ShotDef['layout'], palette: Palette): string {
  const [primary, secondary, accent] = palette;
  if (layout === 'detail') {
    return `
      <g transform="translate(160,390)">
        <rect x="0" y="0" width="260" height="180" rx="28" fill="rgba(255,255,255,.92)"/>
        <circle cx="70" cy="70" r="32" fill="${accent}"/>
        <rect x="122" y="44" width="90" height="18" rx="9" fill="${primary}"/>
        <rect x="122" y="82" width="126" height="18" rx="9" fill="${secondary}"/>
        <rect x="52" y="122" width="170" height="20" rx="10" fill="rgba(15,23,42,.16)"/>
      </g>
      <g transform="translate(560,390)">
        <rect x="0" y="0" width="360" height="180" rx="28" fill="rgba(255,255,255,.18)" stroke="rgba(255,255,255,.28)"/>
        <path d="M52 124c60-80 110-24 154-78 38 58 76 42 110 102H52z" fill="rgba(255,255,255,.35)"/>
        <circle cx="82" cy="62" r="24" fill="${accent}"/>
      </g>`;
  }
  if (layout === 'outdoor') {
    return `
      <path d="M80 640c160-92 260-28 380-72 150-56 250-96 410-18 110 54 196 20 270-28v226H80z" fill="rgba(255,255,255,.22)"/>
      <circle cx="940" cy="178" r="64" fill="${accent}" opacity=".92"/>
      <g transform="translate(230,440)">
        ${childFigure(0, 40, primary, accent)}
        ${childFigure(150, 0, secondary, accent)}
        ${childFigure(300, 56, primary, accent)}
        ${childFigure(450, 12, secondary, accent)}
      </g>`;
  }
  if (layout === 'presentation') {
    return `
      <rect x="142" y="390" width="410" height="230" rx="26" fill="rgba(255,255,255,.90)"/>
      <rect x="190" y="436" width="314" height="28" rx="14" fill="${primary}"/>
      <rect x="190" y="492" width="230" height="20" rx="10" fill="${secondary}"/>
      <rect x="190" y="538" width="270" height="20" rx="10" fill="rgba(15,23,42,.18)"/>
      <g transform="translate(660,420)">
        ${childFigure(0, 28, secondary, accent)}
        ${childFigure(138, 0, primary, accent)}
        ${childFigure(276, 34, secondary, accent)}
      </g>`;
  }
  if (layout === 'souvenir') {
    return `
      <g transform="translate(168,358) rotate(-5)">
        <rect x="0" y="0" width="330" height="260" rx="18" fill="#fff"/>
        <rect x="28" y="28" width="274" height="168" rx="14" fill="rgba(15,23,42,.10)"/>
        ${childFigure(78, 74, primary, accent)}
        ${childFigure(178, 52, secondary, accent)}
      </g>
      <g transform="translate(610,360) rotate(4)">
        <rect x="0" y="0" width="330" height="260" rx="18" fill="#fff"/>
        <rect x="28" y="28" width="274" height="168" rx="14" fill="rgba(15,23,42,.10)"/>
        <circle cx="166" cy="112" r="58" fill="${accent}" opacity=".8"/>
        <path d="M76 160c58-76 132-78 190 0z" fill="${secondary}" opacity=".8"/>
      </g>`;
  }
  return `
    <g transform="translate(160,430)">
      ${childFigure(0, 28, primary, accent)}
      ${childFigure(130, 0, secondary, accent)}
      ${childFigure(260, 46, primary, accent)}
      ${childFigure(390, 8, secondary, accent)}
      ${childFigure(520, 38, primary, accent)}
    </g>
    <rect x="760" y="392" width="260" height="176" rx="30" fill="rgba(255,255,255,.18)" stroke="rgba(255,255,255,.28)"/>
    <circle cx="850" cy="478" r="46" fill="${accent}" opacity=".9"/>
    <rect x="920" y="436" width="70" height="18" rx="9" fill="rgba(255,255,255,.7)"/>
    <rect x="900" y="480" width="100" height="18" rx="9" fill="rgba(255,255,255,.5)"/>`;
}

function childFigure(x: number, y: number, color: string, accent: string): string {
  return `
    <g transform="translate(${x},${y})">
      <circle cx="38" cy="30" r="28" fill="#fde7c8"/>
      <path d="M10 94c4-38 52-38 56 0l8 90H2z" fill="${color}"/>
      <path d="M12 102c-30 20-38 48-26 64 12 14 34-8 52-28" stroke="${accent}" stroke-width="12" stroke-linecap="round" fill="none"/>
      <path d="M64 102c34 18 48 44 38 62-10 18-36-4-56-24" stroke="${accent}" stroke-width="12" stroke-linecap="round" fill="none"/>
      <rect x="10" y="178" width="18" height="56" rx="9" fill="#334155"/>
      <rect x="48" y="178" width="18" height="56" rx="9" fill="#334155"/>
    </g>`;
}

function buildGalleryImage(opts: {
  schoolName: string;
  event: EventDoc;
  section: SectionDoc | null;
  shot: ShotDef;
  sequence: number;
}): Buffer {
  const palette = pickPalette(opts.event.type);
  const [primary, secondary, accent, soft] = palette;
  const dateIso = dateOnly(opts.event.dateDebut);
  const title = opts.event.titre;
  const sectionLabel = opts.section
    ? `${opts.section.nom} - ${opts.section.niveau}${opts.section.serie ? ` ${opts.section.serie}` : ''}`
    : 'Toute l ecole';
  const svg = `
  <svg xmlns="http://www.w3.org/2000/svg" width="1400" height="1000" viewBox="0 0 1400 1000">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${primary}"/>
        <stop offset="100%" stop-color="${secondary}"/>
      </linearGradient>
      <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="22" stdDeviation="30" flood-color="#0f172a" flood-opacity=".24"/>
      </filter>
    </defs>
    <rect width="1400" height="1000" rx="48" fill="url(#bg)"/>
    <circle cx="1160" cy="150" r="170" fill="rgba(255,255,255,.12)"/>
    <circle cx="1240" cy="760" r="220" fill="rgba(255,255,255,.10)"/>
    <circle cx="170" cy="180" r="90" fill="${soft}" opacity=".28"/>
    <path d="M-20 790C220 670 390 840 600 730s340-146 520-48 280 72 340 12v326H-20z" fill="rgba(255,255,255,.11)"/>

    <g filter="url(#shadow)">
      <rect x="82" y="70" width="1236" height="836" rx="42" fill="rgba(255,255,255,.18)" stroke="rgba(255,255,255,.28)"/>
    </g>

    <rect x="126" y="112" width="290" height="48" rx="24" fill="rgba(255,255,255,.20)"/>
    <text x="271" y="144" text-anchor="middle" font-size="22" font-weight="900" fill="#fff" font-family="Arial, Helvetica, sans-serif">Galerie Doniso</text>
    <text x="126" y="220" font-size="28" font-weight="800" fill="rgba(255,255,255,.92)" font-family="Arial, Helvetica, sans-serif">${escapeXml(opts.schoolName)}</text>
    <text x="126" y="292" font-size="56" font-weight="900" fill="#fff" font-family="Arial, Helvetica, sans-serif">${escapeXml(title.slice(0, 42))}</text>
    <text x="126" y="342" font-size="26" font-weight="700" fill="rgba(255,255,255,.90)" font-family="Arial, Helvetica, sans-serif">${escapeXml(opts.shot.title)} - ${escapeXml(sectionLabel)}</text>

    ${drawChildren(opts.shot.layout, palette)}

    <rect x="126" y="748" width="1148" height="92" rx="28" fill="rgba(255,255,255,.18)" stroke="rgba(255,255,255,.22)"/>
    <text x="166" y="805" font-size="28" font-weight="800" fill="#fff" font-family="Arial, Helvetica, sans-serif">${escapeXml(opts.shot.caption)}</text>
    <text x="166" y="858" font-size="20" font-weight="700" fill="rgba(255,255,255,.82)" font-family="Arial, Helvetica, sans-serif">${escapeXml(dateIso)} - ${escapeXml(monthLabel(opts.event.dateDebut))} - image ${opts.sequence}</text>
    <circle cx="1218" cy="794" r="40" fill="${accent}" opacity=".96"/>
    <text x="1218" y="808" text-anchor="middle" font-size="30" font-weight="900" fill="#fff" font-family="Arial, Helvetica, sans-serif">${opts.sequence}</text>
  </svg>`;
  return Buffer.from(svg.trim(), 'utf8');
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

async function insertManyChunked(model: mongoose.Model<any>, docs: LeanDoc[], chunkSize = 500): Promise<void> {
  for (let index = 0; index < docs.length; index += chunkSize) {
    await model.insertMany(docs.slice(index, index + chunkSize), { ordered: false });
  }
}

function eventAlbumName(event: EventDoc): string {
  const date = dateOnly(event.dateDebut);
  return `${date} - ${event.titre}`;
}

function createdAtFor(event: EventDoc, sequence: number): Date {
  const created = new Date(event.dateDebut);
  created.setUTCHours(9 + Math.floor(sequence / 2), (sequence % 2) * 22, 0, 0);
  return created;
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);

  const school = await resolveSchool(selectorArg);
  if (!school) throw new Error(`Ecole introuvable pour le selecteur "${selectorArg}".`);

  const schoolId = school._id;
  const schoolIdStr = schoolId.toString();
  const sections = await Section.find({ ecoleId: schoolId }).lean().exec() as unknown as SectionDoc[];
  const sectionsById = new Map(sections.map((section) => [section._id.toString(), section]));

  const events = await Evenement.find({
    ecoleId: schoolId,
    visibleParents: true,
    dateDebut: { $gte: new Date(`${START_ISO}T00:00:00.000Z`), $lte: new Date(`${toArg}T23:59:59.999Z`) },
  }).sort({ dateDebut: 1 }).lean().exec() as unknown as EventDoc[];

  if (events.length === 0) {
    throw new Error(`Aucun evenement visible parent trouve pour ${school.nom}. Lance d'abord le seed de presentation.`);
  }

  const staff = await User.findOne({
    ecoleId: schoolIdStr,
    roles: { $in: ['DIRECTEUR', 'ADMIN', 'ENSEIGNANT', 'ATSEM'] },
  }).sort({ createdAt: 1 }).lean().exec() as unknown as { _id?: string } | null;
  const uploadedBy = staff?._id?.toString() ?? schoolIdStr;

  if (!dryRun) {
    await GaleriePhoto.deleteMany({ ecoleId: schoolId, sourceDemo: MARKER });
  }

  let client: Minio.Client | null = null;
  const bucket = process.env.MINIO_BUCKET_PHOTOS ?? '';
  if (!dryRun) client = createMinioClient();

  const photos: LeanDoc[] = [];
  const albums = new Set<string>();

  for (const event of events) {
    const eventDate = dateOnly(event.dateDebut);
    const album = eventAlbumName(event);
    const albumSlug = safeSegment(album);
    const section = event.sectionId ? (sectionsById.get(event.sectionId.toString()) ?? null) : null;
    const seed = hashSeed(`${event._id.toString()}:${eventDate}`);
    const shotCount = 7 + (seed % 4);
    albums.add(album);

    for (let index = 0; index < shotCount; index++) {
      const shot = SHOTS[(index + seed) % SHOTS.length];
      const sequence = index + 1;
      const objectPath = `${schoolIdStr}/galerie/${albumSlug}/${eventDate}-${String(sequence).padStart(2, '0')}-${shot.slug}.svg`;
      const legende = `${shot.title} - ${event.titre}. ${shot.caption}`;

      if (!dryRun && client) {
        const buffer = buildGalleryImage({ schoolName: school.nom, event, section, shot, sequence });
        await client.putObject(bucket, objectPath, buffer, buffer.length, {
          'Content-Type': 'image/svg+xml',
        });
      }

      const createdAt = createdAtFor(event, sequence);
      photos.push({
        ecoleId: schoolId,
        sectionId: event.sectionId ?? null,
        eleveId: null,
        album,
        minioPath: objectPath,
        legende,
        uploadedBy,
        sourceDemo: MARKER,
        agendaEventId: event._id,
        eventType: event.type,
        createdAt,
        updatedAt: createdAt,
      });
    }
  }

  if (!dryRun) {
    await insertManyChunked(GaleriePhoto, photos);
  }

  const byMonth = new Map<string, number>();
  for (const event of events) {
    const key = dateOnly(event.dateDebut).slice(0, 7);
    byMonth.set(key, (byMonth.get(key) ?? 0) + 1);
  }

  console.log(`Seed galerie pret pour: ${school.nom}`);
  console.log(`Periode: ${START_ISO} -> ${toArg}${dryRun ? ' (dry-run)' : ''}`);
  console.log(`Evenements agenda exploites: ${events.length}`);
  console.log(`Albums crees: ${albums.size}`);
  console.log(`Photos generees: ${photos.length}`);
  console.table(Object.fromEntries([...byMonth.entries()].sort()));
  if (!dryRun) console.log('Images SVG chargees dans MinIO et galerie_photos enrichi.');

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error('Seed echoue:', error);
  try { await mongoose.disconnect(); } catch {}
  process.exit(1);
});
