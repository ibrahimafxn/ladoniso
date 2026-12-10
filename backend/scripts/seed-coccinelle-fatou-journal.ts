/**
 * Seed cible pour enrichir le journal de vie et la galerie de Fatou Ouattara en TPS A.
 *
 * Usage:
 *   npm run seed:coccinelle-fatou-journal -- [ecoleId|nom_ou_partie_du_nom] [--to=YYYY-MM-DD] [--dry-run]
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
const MARKER = 'coccinelle-fatou-journal-2025-2026';

const args = process.argv.slice(2);
const selectorArg = args.find((arg) => !arg.startsWith('--')) ?? 'coccinelle montessori';
const dryRun = args.includes('--dry-run');
const toArg = args.find((arg) => arg.startsWith('--to='))?.split('=')[1] ?? DEFAULT_TO_ISO;

if (!/^\d{4}-\d{2}-\d{2}$/.test(toArg)) {
  console.error('--to doit etre au format YYYY-MM-DD');
  process.exit(1);
}

const School = mongoose.model('FatouJournalSchool', new mongoose.Schema({}, { collection: 'schools', strict: false }));
const Section = mongoose.model('FatouJournalSection', new mongoose.Schema({}, { collection: 'sections', strict: false }));
const Eleve = mongoose.model('FatouJournalEleve', new mongoose.Schema({}, { collection: 'eleves', strict: false }));
const User = mongoose.model('FatouJournalUser', new mongoose.Schema({}, { collection: 'users', strict: false }));
const VieQuotidienne = mongoose.model('FatouJournalVie', new mongoose.Schema({}, { collection: 'vie_quotidienne', strict: false }));
const Appreciation = mongoose.model('FatouJournalAppreciation', new mongoose.Schema({}, { collection: 'appreciations', strict: false }));
const Acquis = mongoose.model('FatouJournalAcquis', new mongoose.Schema({}, { collection: 'acquis', strict: false }));
const PostDuJour = mongoose.model('FatouJournalPost', new mongoose.Schema({}, { collection: 'posts_du_jour', strict: false }));
const GaleriePhoto = mongoose.model('FatouJournalGalerie', new mongoose.Schema({}, { collection: 'galerie_photos', strict: false }));

type LeanDoc = Record<string, unknown>;

const JOURNAL_COMMENTS = [
  'Fatou a commence la journee sereinement, puis a pris sa place dans le rituel du matin avec beaucoup de confiance.',
  'Elle a choisi seule son plateau de tri et a termine l activite en rangeant le materiel correctement.',
  'Fatou verbalise mieux ses besoins et sollicite l adulte avec des phrases plus precises.',
  'Tres beau moment de cooperation avec deux camarades pendant l atelier de transvasement.',
  'Elle a participe au regroupement en chantant et en suivant le rythme avec les gestes.',
  'Fatou a observe longtemps avant de se lancer, puis elle a reussi l activite avec application.',
  'Elle a montre de la concentration sur le tracage vertical et accepte de recommencer pour progresser.',
  'Moment calme apres le repas: Fatou s est reposee sans difficulte et s est reveillee disponible.',
  'Elle a identifie plusieurs images du vocabulaire de la classe et les a nommees spontanement.',
  'Fatou a aide a distribuer les gobelets et a respecte les consignes de vie collective.',
  'Elle prend plaisir aux activites sensorielles et manipule avec des gestes de plus en plus fins.',
  'Fatou a raconte une partie de sa matinee en montrant sa production avec fierte.',
];

const ACTIVITES = [
  ['Rituel de bienvenue', 'Comptine des prenoms', 'Atelier de tri couleurs'],
  ['Vie pratique', 'Transvasement graines', 'Rangement autonome'],
  ['Langage oral', 'Imagier des animaux', 'Ecoute active'],
  ['Motricite fine', 'Pinces et perles', 'Coordination main-oeil'],
  ['Peinture libre', 'Empreintes rondes', 'Nettoyage du materiel'],
  ['Parcours moteur', 'Marcher sur la ligne', 'Equilibre'],
  ['Atelier Montessori', 'Tour rose', 'Comparaison grand/petit'],
  ['Graphisme', 'Traces verticales', 'Tableau sensoriel'],
  ['Lecture offerte', 'Album de classe', 'Reformulation'],
  ['Musique', 'Jeux de rythme', 'Ecoute des sons'],
  ['Jardinage', 'Arrosage des plantes', 'Observation'],
  ['Jeu symbolique', 'Coin maison', 'Langage social'],
];

const MENUS = [
  ['Riz aux legumes', 'Banane', 'Eau'],
  ['Attieke poisson doux', 'Orange', 'Eau'],
  ['Pates sauce tomate', 'Yaourt', 'Eau'],
  ['Poulet, semoule et carottes', 'Ananas', 'Eau'],
  ['Haricots verts et omelette', 'Compote', 'Eau'],
];

const ACQUIS = [
  ['Langage oral', 'Oser prendre la parole dans le petit groupe', 'acquis', 'Fatou s exprime davantage et attend son tour.'],
  ['Langage oral', 'Nommer les objets usuels de la classe', 'acquis', 'Vocabulaire de classe bien installe.'],
  ['Langage ecrit', 'Ecouter une histoire courte jusqu au bout', 'acquis', 'Attention stable pendant la lecture offerte.'],
  ['Langage ecrit', 'Reconnaitre son etiquette prenom', 'en_cours', 'Elle la retrouve souvent avec un indice visuel.'],
  ['Motricite fine', 'Utiliser pince, perles et petits objets avec precision', 'acquis', 'Gestes plus maitrises depuis janvier.'],
  ['Motricite', 'Participer a un parcours moteur simple', 'acquis', 'Bonne aisance et respect des consignes.'],
  ['Explorer le monde', 'Trier selon une couleur ou une forme', 'acquis', 'Tri autonome sur plusieurs ateliers.'],
  ['Explorer le monde', 'Comparer petit, moyen, grand', 'en_cours', 'Bonne progression avec les tours et cubes.'],
  ['Vie sociale', 'Partager le materiel et attendre son tour', 'acquis', 'Interactions plus apaisees avec les camarades.'],
  ['Vie sociale', 'Ranger son espace apres activite', 'acquis', 'Rituel de rangement bien compris.'],
  ['Arts', 'Produire une trace volontaire avec differents outils', 'acquis', 'Elle varie les gestes et commente sa production.'],
  ['Autonomie', 'Se preparer pour la sieste avec peu d aide', 'acquis', 'Autonomie reguliere depuis le deuxieme trimestre.'],
];

const PHOTO_MOMENTS = [
  ['Accueil en douceur', 'Fatou retrouve son casier et installe son etiquette avec le sourire.', 'accueil'],
  ['Atelier de transvasement', 'Concentration sur les gestes precis, cuillere apres cuillere.', 'atelier'],
  ['Tour rose Montessori', 'Fatou compare les volumes et reconstruit la tour avec methode.', 'montessori'],
  ['Imagier des animaux', 'Elle nomme, pointe et reformule devant le petit groupe.', 'langage'],
  ['Graphisme vertical', 'Premiers tracages plus reguliers sur support grand format.', 'graphisme'],
  ['Peinture coccinelle', 'Creation rouge et noire pour illustrer la classe TPS A.', 'arts'],
  ['Parcours moteur', 'Equilibre, marche lente et passage dans le tunnel.', 'motricite'],
  ['Jardin de classe', 'Observation des feuilles et arrosage des petites plantes.', 'jardin'],
  ['Ronde musicale', 'Fatou suit le rythme et accompagne la chanson avec les gestes.', 'musique'],
  ['Lecture offerte', 'Temps calme autour de l album du jour.', 'lecture'],
  ['Jeu symbolique', 'Elle construit un scenario simple avec ses camarades.', 'jeu'],
  ['Fierte du vendredi', 'Fatou presente son travail et le range dans son portfolio.', 'portfolio'],
];

function createMinioClient(): Minio.Client {
  const endpoint = process.env.MINIO_ENDPOINT;
  const port = process.env.MINIO_PORT;
  const accessKey = process.env.MINIO_ACCESS_KEY;
  const secretKey = process.env.MINIO_SECRET_KEY;
  const bucket = process.env.MINIO_BUCKET_PHOTOS;
  if (!endpoint || !port || !accessKey || !secretKey || !bucket) {
    throw new Error('Variables MinIO manquantes pour uploader les images.');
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
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function safeSegment(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 72) || 'item';
}

function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function schoolDays(fromIso: string, toIso: string): string[] {
  const days: string[] = [];
  const cur = new Date(`${fromIso}T00:00:00.000Z`);
  const end = new Date(`${toIso}T00:00:00.000Z`);
  while (cur <= end) {
    const day = cur.getUTCDay();
    if (day !== 0 && day !== 6) days.push(dateOnly(cur));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return days;
}

function pickSpread<T>(items: T[], count: number): T[] {
  if (items.length <= count) return items;
  const selected: T[] = [];
  const step = (items.length - 1) / (count - 1);
  for (let i = 0; i < count; i++) selected.push(items[Math.round(i * step)]);
  return selected;
}

function buildFatouImage(opts: { title: string; caption: string; date: string; variant: number; }): Buffer {
  const palettes = [
    ['#db2777', '#f9a8d4', '#0d9488', '#fef3c7'],
    ['#0f766e', '#99f6e4', '#f59e0b', '#fff7ed'],
    ['#7c3aed', '#c4b5fd', '#ec4899', '#fdf2f8'],
    ['#2563eb', '#bfdbfe', '#16a34a', '#f0fdf4'],
  ];
  const [primary, soft, accent, paper] = palettes[opts.variant % palettes.length];
  const svg = `
  <svg xmlns="http://www.w3.org/2000/svg" width="1400" height="1000" viewBox="0 0 1400 1000">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${soft}"/>
        <stop offset="100%" stop-color="${paper}"/>
      </linearGradient>
      <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="18" stdDeviation="24" flood-color="#0f172a" flood-opacity=".18"/>
      </filter>
    </defs>
    <rect width="1400" height="1000" rx="48" fill="url(#bg)"/>
    <circle cx="1160" cy="170" r="150" fill="#fff" opacity=".42"/>
    <circle cx="230" cy="820" r="210" fill="${accent}" opacity=".14"/>
    <g filter="url(#shadow)">
      <rect x="105" y="90" width="1190" height="820" rx="44" fill="#fff" opacity=".92"/>
    </g>
    <rect x="155" y="135" width="270" height="52" rx="26" fill="${primary}"/>
    <text x="290" y="170" text-anchor="middle" font-size="22" font-weight="900" fill="#fff" font-family="Arial, Helvetica, sans-serif">TPS A - Fatou Ouattara</text>
    <text x="155" y="270" font-size="54" font-weight="900" fill="#0f172a" font-family="Arial, Helvetica, sans-serif">${escapeXml(opts.title)}</text>
    <text x="155" y="325" font-size="26" font-weight="700" fill="#334155" font-family="Arial, Helvetica, sans-serif">${escapeXml(opts.date)}</text>

    <g transform="translate(185 430)">
      <rect x="0" y="0" width="440" height="300" rx="34" fill="${paper}" stroke="${soft}" stroke-width="8"/>
      <circle cx="138" cy="118" r="58" fill="#fde7c8"/>
      <path d="M86 97c25-64 118-64 144 0-34-24-108-24-144 0z" fill="#111827"/>
      <path d="M88 205c12-78 152-78 164 0l22 76H66z" fill="${primary}"/>
      <circle cx="115" cy="114" r="7" fill="#0f172a"/>
      <circle cx="164" cy="114" r="7" fill="#0f172a"/>
      <path d="M120 154c24 18 46 18 70 0" stroke="#0f172a" stroke-width="8" stroke-linecap="round" fill="none"/>
      <rect x="285" y="70" width="100" height="28" rx="14" fill="${accent}" opacity=".85"/>
      <rect x="285" y="128" width="120" height="24" rx="12" fill="${primary}" opacity=".82"/>
      <rect x="285" y="184" width="78" height="24" rx="12" fill="${soft}"/>
    </g>

    <g transform="translate(705 410)">
      <rect x="0" y="0" width="430" height="320" rx="34" fill="${primary}" opacity=".10"/>
      <circle cx="88" cy="82" r="36" fill="${accent}"/>
      <rect x="148" y="55" width="205" height="22" rx="11" fill="${primary}"/>
      <rect x="148" y="105" width="245" height="22" rx="11" fill="${accent}" opacity=".7"/>
      <rect x="58" y="175" width="315" height="92" rx="24" fill="#fff"/>
      <text x="215" y="230" text-anchor="middle" font-size="30" font-weight="900" fill="${primary}" font-family="Arial, Helvetica, sans-serif">Doniso</text>
    </g>

    <rect x="155" y="775" width="1090" height="82" rx="26" fill="#f8fafc" stroke="#e2e8f0"/>
    <text x="195" y="826" font-size="28" font-weight="800" fill="#0f172a" font-family="Arial, Helvetica, sans-serif">${escapeXml(opts.caption.slice(0, 78))}</text>
  </svg>`;
  return Buffer.from(svg.trim(), 'utf8');
}

async function resolveSchool(selector: string): Promise<any | null> {
  if (Types.ObjectId.isValid(selector)) {
    const byId = await School.findById(selector).lean().exec();
    if (byId) return byId;
  }
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return School.findOne({ nom: new RegExp(escaped, 'i') }).lean().exec();
}

async function uploadSvg(client: Minio.Client, bucket: string, objectPath: string, buffer: Buffer): Promise<void> {
  await client.putObject(bucket, objectPath, buffer, buffer.length, { 'Content-Type': 'image/svg+xml' });
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);

  const school = await resolveSchool(selectorArg);
  if (!school?._id) throw new Error(`Ecole introuvable pour "${selectorArg}".`);

  const section = await Section.findOne({ ecoleId: school._id, nom: /^TPS A$/i, active: true }).lean().exec() as any;
  if (!section?._id) throw new Error('Section TPS A introuvable pour cette ecole.');

  const eleve = await Eleve.findOne({
    ecoleId: school._id,
    sectionId: section._id,
    prenom: /^Fatou$/i,
    nom: /^Ouattara$/i,
  }).lean().exec() as any;
  if (!eleve?._id) throw new Error('Fatou Ouattara en TPS A est introuvable.');

  const staff = await User.findOne({
    ecoleId: school._id.toString(),
    roles: { $in: ['ENSEIGNANT', 'ATSEM', 'DIRECTEUR', 'ADMIN'] },
  }).sort({ createdAt: 1 }).lean().exec() as any;
  const auteurId = staff?._id?.toString() ?? school._id.toString();

  const days = schoolDays(START_ISO, toArg);
  const journalDays = pickSpread(days, 72);
  const mediaDays = pickSpread(days.slice(5), 28);
  const postDays = pickSpread(days.slice(10), 14);

  const schoolId = school._id as Types.ObjectId;
  const sectionId = section._id as Types.ObjectId;
  const eleveId = eleve._id as Types.ObjectId;

  if (!dryRun) {
    await Promise.all([
      VieQuotidienne.deleteMany({ eleveId, sourceDemo: MARKER }),
      Appreciation.deleteMany({ eleveId, sourceDemo: MARKER }),
      Acquis.deleteMany({ eleveId, sourceDemo: MARKER }),
      GaleriePhoto.deleteMany({ eleveId, sourceDemo: MARKER }),
      PostDuJour.deleteMany({ sectionId, sourceDemo: MARKER }),
    ]);
  }

  const bucket = process.env.MINIO_BUCKET_PHOTOS ?? '';
  const client = dryRun ? null : createMinioClient();

  const vieDocs = journalDays.map((day, index) => {
    const [platPrincipal, dessert, boisson] = MENUS[index % MENUS.length];
    return {
      ecoleId: schoolId,
      eleveId,
      date: day,
      repas: index % 9 === 0 ? 'moyen' : 'bien',
      menuCantine: [platPrincipal, dessert, boisson],
      platPrincipal,
      accompagnement: index % 2 === 0 ? 'Legumes doux' : 'Salade de fruits',
      dessert,
      boisson,
      sieste: index % 8 === 0 ? 'courte' : 'bonne',
      humeur: index % 10 === 0 ? 'fatigue' : index % 3 === 0 ? 'concentre' : 'heureux',
      activites: ACTIVITES[index % ACTIVITES.length],
      commentaire: JOURNAL_COMMENTS[index % JOURNAL_COMMENTS.length],
      medicamentAdministre: false,
      noteMedicament: null,
      auteurId,
      sourceDemo: MARKER,
      createdAt: new Date(`${day}T15:20:00.000Z`),
      updatedAt: new Date(`${day}T15:20:00.000Z`),
    };
  });

  const acquisDocs: LeanDoc[] = [];
  for (const periode of ['2025-S1', '2025-S2', '2026-S1', '2025-2026']) {
    for (const [domaine, competence, niveau, commentaire] of ACQUIS) {
      acquisDocs.push({
        ecoleId: schoolId,
        eleveId,
        competence,
        domaine,
        niveau,
        commentaire,
        saisiPar: auteurId,
        periode,
        sourceDemo: MARKER,
        createdAt: new Date(periode === '2025-S1' ? '2025-11-28T11:00:00.000Z' : periode === '2025-S2' ? '2026-02-27T11:00:00.000Z' : '2026-05-15T11:00:00.000Z'),
        updatedAt: new Date(periode === '2025-S1' ? '2025-11-28T11:00:00.000Z' : periode === '2025-S2' ? '2026-02-27T11:00:00.000Z' : '2026-05-15T11:00:00.000Z'),
      });
    }
  }

  const appreciations = [
    ['2025-2026', 'Fatou a pris confiance depuis la rentree. Elle participe davantage aux rituels et entre progressivement dans les apprentissages de TPS.'],
    ['2025-2026', 'Les activites de vie pratique l aident beaucoup: elle gagne en precision, en autonomie et en capacite a terminer une tache.'],
    ['2025-2026', 'Tres belle progression en langage oral. Fatou nomme mieux les objets de la classe et commence a raconter ce qu elle a fait.'],
    ['2025-2026', 'Fatou est maintenant bien installee dans le groupe. Elle coopere avec ses camarades et montre de la fierte dans ses productions.'],
  ].map(([periode, texte], index) => ({
    ecoleId: schoolId,
    eleveId,
    periode,
    texte,
    auteurId,
    sourceDemo: MARKER,
    createdAt: new Date(['2025-10-17', '2025-12-12', '2026-03-06', '2026-05-15'][index] + 'T12:00:00.000Z'),
    updatedAt: new Date(['2025-10-17', '2025-12-12', '2026-03-06', '2026-05-15'][index] + 'T12:00:00.000Z'),
  }));

  const galleryDocs: LeanDoc[] = [];
  const postDocs: LeanDoc[] = [];
  const schoolIdStr = schoolId.toString();
  const album = 'Fatou Ouattara - TPS A - Journal de vie';

  for (let i = 0; i < mediaDays.length; i++) {
    const day = mediaDays[i];
    const [title, caption, slug] = PHOTO_MOMENTS[i % PHOTO_MOMENTS.length];
    const objectPath = `${schoolIdStr}/eleves/${eleveId.toString()}/journal/${day}-${String(i + 1).padStart(2, '0')}-${slug}.svg`;
    if (client) {
      await uploadSvg(client, bucket, objectPath, buildFatouImage({ title, caption, date: day, variant: i }));
    }
    const createdAt = new Date(`${day}T10:${String(10 + (i % 40)).padStart(2, '0')}:00.000Z`);
    galleryDocs.push({
      ecoleId: schoolId,
      sectionId,
      eleveId,
      album,
      minioPath: objectPath,
      legende: `${title} - ${caption}`,
      uploadedBy: auteurId,
      sourceDemo: MARKER,
      createdAt,
      updatedAt: createdAt,
    });
  }

  for (let i = 0; i < postDays.length; i++) {
    const day = postDays[i];
    const [title, caption, slug] = PHOTO_MOMENTS[(i + 2) % PHOTO_MOMENTS.length];
    const objectPath = `${schoolIdStr}/posts-du-jour/tps-a/fatou-${day}-${slug}.svg`;
    if (client) {
      await uploadSvg(client, bucket, objectPath, buildFatouImage({ title, caption, date: day, variant: i + 7 }));
    }
    postDocs.push({
      ecoleId: schoolId,
      sectionId,
      date: day,
      minioPath: objectPath,
      legende: `TPS A - Fatou: ${caption}`,
      auteurId,
      sourceDemo: MARKER,
      createdAt: new Date(`${day}T16:00:00.000Z`),
      updatedAt: new Date(`${day}T16:00:00.000Z`),
    });
  }

  if (!dryRun) {
    await VieQuotidienne.insertMany(vieDocs, { ordered: false });
    await Acquis.insertMany(acquisDocs, { ordered: false });
    await Appreciation.insertMany(appreciations, { ordered: false });
    await GaleriePhoto.insertMany(galleryDocs, { ordered: false });
    for (const doc of postDocs) {
      const exists = await PostDuJour.exists({ sectionId, date: doc.date });
      if (!exists) await PostDuJour.create(doc);
    }
  }

  const insertedPosts = dryRun ? postDocs.length : await PostDuJour.countDocuments({ sectionId, sourceDemo: MARKER });
  console.log(`Seed Fatou pret pour: ${school.nom}`);
  console.log(`Eleve: ${eleve.prenom} ${eleve.nom} - ${section.nom}`);
  console.log(`Periode: ${START_ISO} -> ${toArg}${dryRun ? ' (dry-run)' : ''}`);
  console.log(`Journal de vie: ${vieDocs.length}`);
  console.log(`Acquis: ${acquisDocs.length}`);
  console.log(`Appreciations: ${appreciations.length}`);
  console.log(`Galerie eleve: ${galleryDocs.length}`);
  console.log(`Posts du jour TPS A visibles parent: ${insertedPosts}`);

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error('Seed echoue:', error);
  try { await mongoose.disconnect(); } catch {}
  process.exit(1);
});
