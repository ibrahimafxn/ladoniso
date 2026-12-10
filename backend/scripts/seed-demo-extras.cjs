/**
 * Seed additif « démonstration commerciale » pour une école existante.
 *
 * Complète un établissement déjà seedé (seed-school-demo) avec les
 * fonctionnalités utiles pour une démonstration complète.
 *
 * Usage :
 *   node scripts/seed-demo-extras.cjs <ecoleId>
 *
 * Additif : nettoie uniquement les données de présentation rattachées à
 * cette école avant de les réinsérer. Ré-exécution sûre.
 */
require('./load-env.cjs');
const mongoose = require('mongoose');
const zlib = require('zlib');
const crypto = require('crypto');
const Minio = require('minio');
const { hashSync } = require('bcryptjs');

if (process.env.NODE_ENV === 'production') {
  console.error("Refus d'exécution : NODE_ENV=production.");
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const ecoleIdArg = process.argv[2];
if (!ecoleIdArg || !mongoose.Types.ObjectId.isValid(ecoleIdArg)) {
  console.error('Usage : node scripts/seed-demo-extras.cjs <ecoleId>');
  process.exit(1);
}
const ECOLE_ID = new mongoose.Types.ObjectId(ecoleIdArg);
// Suffixe court dérivé de l'ecoleId — évite les collisions d'email global
// (index unique `users.email`) quand ce script tourne pour plusieurs écoles :
// des adresses fixes comme 'orientation@demo-doniso.ci' entraient sinon en
// conflit dès la deuxième école seedée (E11000 duplicate key).
const ECOLE_EMAIL_SUFFIX = ecoleIdArg.slice(-6);
// SEC-FIX : mot de passe lu depuis l'environnement (jamais versionné).
const DEMO_PASSWORD = (process.env.DEMO_SEED_PASSWORD || '').trim();
if (DEMO_PASSWORD.length < 12) {
  console.error('[seed] DEMO_SEED_PASSWORD absente ou trop courte (min 12 caractères).');
  process.exit(1);
}
// Marqueur générique (école-agnostique) — historiquement 'danane-presentation',
// renommé pour un script devenu réutilisable pour n'importe quelle école.
const DEMO_MARKER = 'demo-presentation';
// Renseigné dès la récupération de l'école dans main() ; utilisé par les
// documents générés (consentements, documents école) au lieu du nom d'un
// établissement en dur.
let SCHOOL_NAME = 'l’établissement';

const DEMO_ENRICHMENTS = [
  { id: 'profile_photos', label: 'Photos profils élèves / enseignants / parents' },
  { id: 'bulletins_realistes', label: 'Bulletins et notes plus réalistes' },
  { id: 'justificatifs_absence', label: 'Justificatifs d’absence' },
  { id: 'consentements_image', label: 'Consentements image' },
  { id: 'orientation_lycee', label: 'Orientation lycée' },
  { id: 'annuaire_enrichi', label: 'Annuaire enrichi' },
  { id: 'inscriptions_transferts', label: 'Inscriptions et transferts' },
  { id: 'pilotage_statistiques', label: 'Pilotage et statistiques' },
  { id: 'documents_ecole', label: 'Documents école' },
  { id: 'vie_scolaire_secondaire', label: 'Vie scolaire secondaire' },
];

// ── Collections (schémas souples) ──────────────────────────────────────────
const loose = (name, collection) =>
  mongoose.model(name, new mongoose.Schema({}, { collection, strict: false }));
const School        = loose('XSchool', 'schools');
const User          = loose('XUser', 'users');
const Section       = loose('XSection', 'sections');
const Eleve         = loose('XEleve', 'eleves');
const Galerie       = loose('XGalerie', 'galerie_photos');
const Evenement     = loose('XEvenement', 'evenements');
const Notification  = loose('XNotification', 'notifications');
const Appreciation  = loose('XAppreciation', 'appreciations');
const Presence      = loose('XPresenceExtra', 'presences');
const Evaluation    = loose('XEvaluationExtra', 'evaluations');
const Portfolio     = loose('XPortfolioExtra', 'portfolio_items');
const Pointage      = loose('XPointageExtra', 'pointages');
const SmsLog        = loose('XSmsLogExtra', 'sms_logs');
const DocumentEcole = loose('XDocumentEcoleExtra', 'ecole_documents');
const Orientation   = loose('XOrientationExtra', 'orientation_suivis');
const VieScolaire   = loose('XVieScolaireExtra', 'vie_scolaire_incidents');
const PilotageSnap  = loose('XPilotageSnapExtra', 'pilotage_snapshots');

// ── MinIO / Cloudflare R2 ──────────────────────────────────────────────────
const BUCKET = process.env.MINIO_BUCKET_PHOTOS;
const minio = new Minio.Client({
  endPoint:  process.env.MINIO_ENDPOINT,
  port:      parseInt(process.env.MINIO_PORT, 10),
  useSSL:    process.env.MINIO_USE_SSL === 'true',
  accessKey: process.env.MINIO_ACCESS_KEY,
  secretKey: process.env.MINIO_SECRET_KEY,
  region:    process.env.MINIO_REGION ?? 'auto',
});

// ── Utilitaires ────────────────────────────────────────────────────────────
const pick  = (a) => a[Math.floor(Math.random() * a.length)];
const range = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const slug  = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d; };
const at = (y, m, d, h = 9) => new Date(y, m - 1, d, h, 0, 0);
const todayIso = () => new Date().toISOString().slice(0, 10);
const publicUrl = (objectPath) => {
  const base = (process.env.MINIO_PUBLIC_URL || '').replace(/\/$/, '');
  return base ? `${base}/${objectPath}` : objectPath;
};
const hasImageConsent = (eleve) => !!eleve.consentementImage?.accord && !eleve.consentementImage?.dateRetrait;

async function ensureBucket() {
  if (!BUCKET) throw new Error('MINIO_BUCKET_PHOTOS manquant.');
  if (!(await minio.bucketExists(BUCKET))) {
    await minio.makeBucket(BUCKET, process.env.MINIO_REGION ?? 'auto');
  }
}

async function uploadBuffer(objectPath, buffer, contentType) {
  await minio.putObject(BUCKET, objectPath, buffer, buffer.length, { 'Content-Type': contentType });
  return objectPath;
}

function pdfEscape(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function simplePdf(title, lines) {
  const textLines = [
    `BT /F1 18 Tf 50 790 Td (${pdfEscape(title)}) Tj ET`,
    ...lines.map((line, index) => `BT /F1 10 Tf 50 ${750 - index * 18} Td (${pdfEscape(line)}) Tj ET`),
  ];
  const stream = textLines.join('\n');
  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj',
    '4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    `5 0 obj << /Length ${Buffer.byteLength(stream, 'utf8')} >> stream\n${stream}\nendstream endobj`,
  ];
  let body = '%PDF-1.4\n';
  const offsets = [0];
  for (const object of objects) {
    offsets.push(Buffer.byteLength(body, 'utf8'));
    body += `${object}\n`;
  }
  const xrefAt = Buffer.byteLength(body, 'utf8');
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  body += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return Buffer.from(body, 'utf8');
}

function encrypt(value) {
  const raw = process.env.ENCRYPTION_KEY;
  if (!raw || !/^[0-9a-fA-F]{64}$/.test(raw)) {
    throw new Error('ENCRYPTION_KEY invalide ou absente: chiffrement seed impossible.');
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(raw, 'hex'), iv, { authTagLength: 16 });
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString('hex'), tag.toString('hex'), encrypted.toString('hex')].join(':');
}

// ── Générateur PNG (dégradé) — pur Node, sans dépendance ──────────────────
const CRC = (() => {
  const t = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const tb = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([tb, data])), 0);
  return Buffer.concat([len, tb, data, crc]);
}
/** Dégradé diagonal entre deux couleurs + halo lumineux doux. */
function gradientPng(w, h, c1, c2) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8 bits, RGB
  const raw = Buffer.alloc(h * (1 + w * 3));
  const cx = w * 0.32, cy = h * 0.28, rMax = Math.hypot(w, h);
  for (let y = 0; y < h; y++) {
    const rs = y * (1 + w * 3);
    raw[rs] = 0; // filtre "none"
    for (let x = 0; x < w; x++) {
      const t = (x / w + y / h) / 2;
      const halo = Math.max(0, 1 - Math.hypot(x - cx, y - cy) / (rMax * 0.55)) * 38;
      const p = rs + 1 + x * 3;
      raw[p]     = Math.min(255, Math.round(c1[0] + (c2[0] - c1[0]) * t + halo));
      raw[p + 1] = Math.min(255, Math.round(c1[1] + (c2[1] - c1[1]) * t + halo));
      raw[p + 2] = Math.min(255, Math.round(c1[2] + (c2[2] - c1[2]) * t + halo));
    }
  }
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ── Données de démo ────────────────────────────────────────────────────────
const ALBUMS = [
  { nom: 'Rentrée scolaire 2025-2026',            pal: [[49, 46, 129], [14, 165, 233]],  section: false, n: 6 },
  { nom: "Journée d'intégration des 2ndes",        pal: [[13, 148, 136], [22, 163, 74]],   section: '2nde A', n: 6 },
  { nom: 'Sortie pédagogique au Mont Tonkpi',      pal: [[22, 101, 52], [202, 138, 4]],    section: false, n: 7 },
  { nom: 'Journées culturelles du lycée',          pal: [[124, 58, 237], [219, 39, 119]],  section: false, n: 8 },
  { nom: 'Tournoi sportif inter-classes',          pal: [[234, 88, 12], [220, 38, 38]],    section: false, n: 7 },
  { nom: 'Club scientifique — exposition',         pal: [[37, 99, 235], [67, 56, 202]],    section: '1ere D A', n: 5 },
  { nom: 'Cérémonie de remise des bulletins',      pal: [[51, 65, 85], [37, 99, 235]],     section: false, n: 5 },
  { nom: 'Chorale & spectacle de fin d\'année',    pal: [[219, 39, 119], [139, 92, 246]],  section: false, n: 6 },
];

const APPRECIATIONS = [
  'Élève sérieux et appliqué. Les résultats sont à la hauteur des efforts fournis, continuez ainsi.',
  "Trimestre satisfaisant dans l'ensemble. Une participation plus active en classe consoliderait ces acquis.",
  "Bon trimestre. L'élève fait preuve de rigueur et d'un réel intérêt pour les enseignements.",
  'Des difficultés persistent dans les matières scientifiques. Un travail régulier à la maison est indispensable.',
  "Résultats encourageants. L'investissement progresse, il faut maintenir ce cap.",
  'Élève discret mais travailleur. Gagnerait à prendre davantage la parole en classe.',
  'Ensemble correct. Attention au relâchement constaté en fin de trimestre.',
  'Très bon trimestre. Félicitations du conseil de classe pour le sérieux et l\'autonomie.',
  "Trimestre en demi-teinte. Le potentiel est réel mais l'assiduité doit être renforcée.",
  'Comportement exemplaire et travail soutenu. Un moteur pour la classe.',
  'Quelques absences ont pénalisé la progression. Un rattrapage des cours manqués est attendu.',
  'Bons réflexes méthodologiques. Il reste à gagner en régularité dans les devoirs surveillés.',
  "Élève motivé qui s'accroche malgré les difficultés. Les progrès sont visibles.",
  "Trimestre solide. Le projet d'orientation se précise, c'est encourageant.",
  "Doit fournir un effort plus constant pour homogénéiser les résultats d'une matière à l'autre.",
];

const MATIERES_PAR_SERIE = {
  A2: [
    ['Français', 4], ['Philosophie', 4], ['Anglais', 4],
    ['Histoire-Géographie', 3], ['Mathématiques', 2], ['EPS', 1],
  ],
  D: [
    ['Mathématiques', 5], ['Physique-Chimie', 5], ['SVT', 5],
    ['Français', 3], ['Anglais', 2], ['Philosophie', 2],
  ],
  DEFAULT: [
    ['Français', 3], ['Mathématiques', 5], ['Physique-Chimie', 4],
    ['SVT', 3], ['Anglais', 2], ['Histoire-Géographie', 2],
  ],
};

const ORIENTATION_PROJETS = [
  ['Université publique - Sciences économiques', 'Licence économie et gestion', 'Consolider mathématiques et expression écrite.'],
  ['Institut national polytechnique', 'Classes préparatoires scientifiques', 'Maintenir le niveau en mathématiques et physique.'],
  ['Université - Droit et administration', 'Licence droit public', 'Renforcer méthode, lecture et argumentation.'],
  ['École normale supérieure', 'Parcours enseignement', 'Projet cohérent avec la participation orale.'],
  ['BTS Gestion commerciale', 'BTS puis licence professionnelle', 'Prévoir un stage d’observation pendant les vacances.'],
  ['Médecine / sciences de la santé', 'PASS ou filière sciences biomédicales', 'Très bon investissement attendu en SVT.'],
];

const DOCUMENTS_ECOLE = [
  ['Règlement intérieur 2025-2026', 'Règles de vie, horaires, discipline et sanctions graduées.'],
  ['Calendrier scolaire et examens blancs', 'Dates clés, conseils de classe et périodes de compositions.'],
  ['Note d’information - justificatifs d’absence', 'Procédure de dépôt des justificatifs par les familles.'],
  ['Convocation réunion parents-professeurs', 'Organisation des rencontres familles et professeurs principaux.'],
  ['Guide orientation post-BAC', 'Repères pour les séries A2 et D, dossiers et échéances.'],
];

function sectionMatieres(section) {
  return MATIERES_PAR_SERIE[section?.serie] ?? MATIERES_PAR_SERIE.DEFAULT;
}

function sectionFor(eleve, sections) {
  return sections.find((section) => String(section._id) === String(eleve.sectionId)) || null;
}

function teacherFor(eleve, sections, directeur) {
  return sectionFor(eleve, sections)?.enseignantId || directeur._id;
}

function noteAround(base) {
  return Math.round(Math.max(4, Math.min(19, base + (Math.random() - 0.5) * 5)) * 100) / 100;
}

function groupElevesBySection(eleves) {
  const out = {};
  for (const eleve of eleves) {
    if (eleve.sectionId) (out[String(eleve.sectionId)] ||= []).push(eleve);
  }
  return out;
}

async function enrichAnnuaire(users) {
  await User.deleteMany({
    ecoleId: ecoleIdArg,
    email: { $in: [
      `vie-scolaire.${ECOLE_EMAIL_SUFFIX}@demo-doniso.ci`,
      `infirmerie.${ECOLE_EMAIL_SUFFIX}@demo-doniso.ci`,
      `comptabilite.${ECOLE_EMAIL_SUFFIX}@demo-doniso.ci`,
      `orientation.${ECOLE_EMAIL_SUFFIX}@demo-doniso.ci`,
    ] },
  });
  const passwordHash = hashSync(DEMO_PASSWORD, 10);
  const staff = [
    { email: `vie-scolaire.${ECOLE_EMAIL_SUFFIX}@demo-doniso.ci`, roles: ['ATSEM'], prenom: 'Mariam', nom: 'Soro', telephone: '+225 07 41 20 11 08' },
    { email: `infirmerie.${ECOLE_EMAIL_SUFFIX}@demo-doniso.ci`, roles: ['ATSEM'], prenom: 'Aïcha', nom: 'Bamba', telephone: '+225 05 32 18 44 90' },
    { email: `comptabilite.${ECOLE_EMAIL_SUFFIX}@demo-doniso.ci`, roles: ['ADMIN'], prenom: 'Karim', nom: 'Kouadio', telephone: '+225 01 23 70 64 18' },
    { email: `orientation.${ECOLE_EMAIL_SUFFIX}@demo-doniso.ci`, roles: ['ENSEIGNANT'], prenom: 'Estelle', nom: 'Guei', telephone: '+225 07 55 63 29 14' },
  ].map((u) => ({
    ...u,
    passwordHash,
    ecoleId: ecoleIdArg,
    mfaSecret: null,
    smsOptIn: true,
    sourceDemo: DEMO_MARKER,
  }));
  await User.insertMany(staff);
  return { count: staff.length, users: [...users, ...staff] };
}

async function enrichInscriptions(sections) {
  await Eleve.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: `${DEMO_MARKER}:inscription` });
  await User.deleteMany({ ecoleId: ecoleIdArg, email: /^parent\.inscription\./ });
  await mongoose.connection.collection('inscription_dossiers').deleteMany({ ecoleId: ECOLE_ID, sourceDemo: DEMO_MARKER });

  const passwordHash = hashSync(DEMO_PASSWORD, 10);
  const sectionCible = sections.find((s) => s.nom === '2nde A') || sections[0];
  const noms = ['Nguessan', 'Diomande', 'Zoungrana', 'Koffi', 'Keita', 'Gnahore'];
  const eleveDocs = [];
  const parentDocs = [];
  const dossierDocs = [];
  for (let i = 0; i < noms.length; i++) {
    const eleveId = new mongoose.Types.ObjectId();
    const parentId = new mongoose.Types.ObjectId();
    const prenom = pick(['Abel', 'Prisca', 'Lydie', 'Ismaël', 'Rita', 'Samuel']);
    const nom = noms[i];
    const affecte = i < 2;
    parentDocs.push({
      _id: parentId,
      email: `parent.inscription.${ECOLE_EMAIL_SUFFIX}.${i + 1}@demo-doniso.ci`,
      passwordHash,
      roles: ['PARENT'],
      ecoleId: ecoleIdArg,
      prenom: pick(['Paul', 'Aminata', 'Moussa', 'Odette']),
      nom,
      telephone: `+225 07 ${range(10, 99)} ${range(10, 99)} ${range(10, 99)} ${range(10, 99)}`,
      mfaSecret: null,
      smsOptIn: true,
      sourceDemo: `${DEMO_MARKER}:inscription`,
    });
    eleveDocs.push({
      _id: eleveId,
      ecoleId: ECOLE_ID,
      sectionId: affecte ? sectionCible._id : null,
      parentIds: [parentId],
      prenom,
      nom,
      dateNaissance: new Date(2010, range(0, 11), range(1, 28)),
      genre: i % 2 === 0 ? 'Garçon' : 'Fille',
      actif: true,
      inscritCantine: false,
      nationalite: 'CI',
      responsablesLegaux: [],
      consentementImage: { accord: i % 3 !== 0, dateSignature: daysAgo(range(5, 40)), dateRetrait: null },
      sourceDemo: `${DEMO_MARKER}:inscription`,
    });
    dossierDocs.push({
      ecoleId: ECOLE_ID,
      eleveId,
      sectionDemandeeId: sectionCible._id,
      statut: affecte ? 'affecte' : pick(['pieces_manquantes', 'en_attente', 'a_verifier']),
      pieces: {
        extraitNaissance: true,
        certificatScolarite: i !== 2,
        photoIdentite: i !== 3,
        fraisInscription: affecte,
      },
      origine: i === 4 ? 'Transfert entrant - Man' : 'Nouvelle inscription',
      sourceDemo: DEMO_MARKER,
      createdAt: daysAgo(range(3, 30)),
      updatedAt: new Date(),
    });
  }
  await User.insertMany(parentDocs);
  await Eleve.insertMany(eleveDocs);
  await mongoose.connection.collection('inscription_dossiers').insertMany(dossierDocs);
  return { eleves: eleveDocs.length, dossiers: dossierDocs.length };
}

async function enrichConsentementsImage(eleves) {
  const updates = [];
  let accords = 0;
  let refus = 0;
  let retraits = 0;
  for (let i = 0; i < eleves.length; i++) {
    const eleve = eleves[i];
    const state = i % 10 === 0 ? 'retrait' : (i % 4 === 0 ? 'refus' : 'accord');
    const path = `${ecoleIdArg}/documents/consentements/${eleve._id}.pdf`;
    let fichierSigneUrl = null;
    if (i < 30) {
      const pdf = simplePdf(`Consentement image - ${eleve.prenom} ${eleve.nom}`, [
        `Établissement: ${SCHOOL_NAME}`,
        `Responsable légal: ${eleve.responsablesLegaux?.[0]?.prenom ?? 'Parent'} ${eleve.nom}`,
        `Décision: ${state === 'accord' ? 'Accord' : state === 'refus' ? 'Refus' : 'Retrait'}`,
        `Usage: galerie, communication école-famille, activités pédagogiques.`,
      ]);
      await uploadBuffer(path, pdf, 'application/pdf');
      fichierSigneUrl = publicUrl(path);
    }
    const consentementImage = {
      accord: state === 'accord',
      dateSignature: daysAgo(range(10, 90)),
      fichierSigneUrl,
      dateRetrait: state === 'retrait' ? daysAgo(range(1, 8)) : null,
    };
    if (state === 'accord') accords++;
    if (state === 'refus') refus++;
    if (state === 'retrait') retraits++;
    eleve.consentementImage = consentementImage;
    updates.push(Eleve.updateOne({ _id: eleve._id }, { $set: { consentementImage } }));
  }
  await Promise.all(updates);
  return { accords, refus, retraits };
}

async function enrichProfilePhotos(eleves, users) {
  const eleveLimit = Math.min(eleves.length, 90);
  const parentUsers = users.filter((u) => (u.roles || []).includes('PARENT')).slice(0, 45);
  const staffUsers = users.filter((u) => !(u.roles || []).includes('PARENT'));
  let uploaded = 0;
  for (const [index, eleve] of eleves.slice(0, eleveLimit).entries()) {
    const path = `${ecoleIdArg}/profils/eleves/${eleve._id}.png`;
    const png = gradientPng(320, 320, [30 + index % 80, 90, 180], [210, 80 + index % 90, 120]);
    await uploadBuffer(path, png, 'image/png');
    await Eleve.updateOne({ _id: eleve._id }, { $set: { photoMinioPath: path } });
    eleve.photoMinioPath = path;
    uploaded++;
  }
  for (const [index, user] of [...staffUsers, ...parentUsers].entries()) {
    const role = (user.roles || [])[0] || 'user';
    const path = `${ecoleIdArg}/profils/users/${user._id}.png`;
    const png = gradientPng(320, 320, [20, 120 + index % 80, 140], [240, 180 - index % 80, 70]);
    await uploadBuffer(path, png, 'image/png');
    await User.updateOne({ _id: user._id }, { $set: { photoMinioPath: path, profilDemo: role } });
    uploaded++;
  }
  return { uploaded, eleves: eleveLimit, users: staffUsers.length + parentUsers.length };
}

async function enrichBulletinsRealistes(eleves, sections, directeur) {
  await Evaluation.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: `${DEMO_MARKER}:bulletins` });
  const docs = [];
  for (const eleve of eleves.filter((e) => e.sectionId)) {
    const section = sectionFor(eleve, sections);
    const matieres = sectionMatieres(section);
    const base = section?.niveau === 'Tle' ? 11.8 : 12.6;
    for (const [matiere, coefficient] of matieres) {
      docs.push({
        ecoleId: ECOLE_ID,
        eleveId: eleve._id,
        sectionId: eleve.sectionId,
        matiere,
        type: 'composition',
        note: noteAround(base),
        bareme: 20,
        coefficient,
        trimestre: 'T3',
        anneeScol: '2025-2026',
        dateEval: at(2026, 5, range(4, 18), 8),
        commentaire: `Seed presentation - composition T3 ${matiere}`,
        saisiPar: teacherFor(eleve, sections, directeur),
        sourceDemo: `${DEMO_MARKER}:bulletins`,
      });
      if (section?.niveau === 'Tle' && ['Mathématiques', 'Philosophie', 'Physique-Chimie', 'SVT'].includes(matiere)) {
        docs.push({
          ecoleId: ECOLE_ID,
          eleveId: eleve._id,
          sectionId: eleve.sectionId,
          matiere,
          type: 'examen_blanc',
          note: noteAround(base + 0.4),
          bareme: 20,
          coefficient: coefficient + 1,
          trimestre: 'T3',
          anneeScol: '2025-2026',
          dateEval: at(2026, 6, range(2, 6), 8),
          commentaire: `Seed presentation - BAC blanc ${matiere}`,
          saisiPar: teacherFor(eleve, sections, directeur),
          sourceDemo: `${DEMO_MARKER}:bulletins`,
        });
      }
    }
  }
  await Evaluation.insertMany(docs);
  return { count: docs.length };
}

async function enrichJustificatifsAbsence(sections, directeur) {
  await Portfolio.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: `${DEMO_MARKER}:justificatif` });
  await mongoose.connection.collection('justificatifs_absence').deleteMany({ ecoleId: ECOLE_ID, sourceDemo: DEMO_MARKER });
  const absences = await Presence.find({ ecoleId: ECOLE_ID, statut: { $in: ['absent', 'justifie'] } }).limit(28).lean();
  const elevesMap = new Map((await Eleve.find({ _id: { $in: absences.map((p) => p.eleveId) } }).lean()).map((e) => [String(e._id), e]));
  const portfolioDocs = [];
  const justificationDocs = [];
  for (const [index, absence] of absences.entries()) {
    const eleve = elevesMap.get(String(absence.eleveId));
    if (!eleve) continue;
    const path = `${ecoleIdArg}/documents/justificatifs/${absence._id}.pdf`;
    const motif = pick(['Rendez-vous médical', 'Motif familial', 'Certificat médical', 'Convocation administrative']);
    const pdf = simplePdf(`Justificatif absence - ${eleve.prenom} ${eleve.nom}`, [
      `Date absence: ${new Date(absence.date).toLocaleDateString('fr-FR')}`,
      `Session: ${absence.session}`,
      `Motif: ${motif}`,
      `Statut dossier: ${index % 3 === 0 ? 'À vérifier' : 'Validé par la vie scolaire'}`,
    ]);
    await uploadBuffer(path, pdf, 'application/pdf');
    const portfolioId = new mongoose.Types.ObjectId();
    portfolioDocs.push({
      _id: portfolioId,
      ecoleId: ECOLE_ID,
      eleveId: absence.eleveId,
      titre: `Justificatif absence - ${new Date(absence.date).toISOString().slice(0, 10)}`,
      description: motif,
      typeFichier: 'document',
      minioPath: path,
      ajoutePar: String(teacherFor(eleve, sections, directeur)),
      domaine: null,
      competenceIds: [],
      commentaireEnseignant: 'Document transmis par la famille et classé dans le dossier élève.',
      niveauEleve: null,
      sourceDemo: `${DEMO_MARKER}:justificatif`,
    });
    justificationDocs.push({
      ecoleId: ECOLE_ID,
      presenceId: absence._id,
      eleveId: absence.eleveId,
      minioPath: path,
      motif,
      statut: index % 3 === 0 ? 'a_verifier' : 'valide',
      sourceDemo: DEMO_MARKER,
      createdAt: new Date(),
    });
  }
  if (portfolioDocs.length) await Portfolio.insertMany(portfolioDocs);
  if (justificationDocs.length) await mongoose.connection.collection('justificatifs_absence').insertMany(justificationDocs);
  return { count: justificationDocs.length };
}

async function enrichOrientationLycee(eleves, sections, users, directeur) {
  await Orientation.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: DEMO_MARKER });
  const orientationUser = users.find((u) => u.email === `orientation.${ECOLE_EMAIL_SUFFIX}@demo-doniso.ci`) || directeur;
  const docs = [];
  const messages = [];
  const terminales = eleves.filter((e) => ['Tle', '1ere'].includes(sectionFor(e, sections)?.niveau)).slice(0, 70);
  for (const eleve of terminales) {
    const [voeu, parcours, conseil] = pick(ORIENTATION_PROJETS);
    docs.push({
      ecoleId: ECOLE_ID,
      eleveId: eleve._id,
      sectionId: eleve.sectionId,
      voeuPrincipal: voeu,
      parcoursVise: parcours,
      avisProfPrincipal: conseil,
      rdvDate: at(2026, 5, range(10, 28), 14),
      statut: pick(['a_preparer', 'rdv_planifie', 'dossier_a_completer']),
      auteurId: orientationUser._id,
      sourceDemo: DEMO_MARKER,
      createdAt: daysAgo(range(1, 30)),
      updatedAt: new Date(),
    });
    if (eleve.parentIds?.[0]) {
      messages.push({
        ecoleId: ECOLE_ID,
        expediteurId: orientationUser._id,
        destinataireId: eleve.parentIds[0],
        sujet: `Orientation post-BAC - ${eleve.prenom} ${eleve.nom}`,
        corps: encrypt(`Un rendez-vous orientation est proposé pour finaliser le projet: ${parcours}.`),
        lu: Math.random() < 0.4,
        expireAt: new Date(Date.now() + 365 * 864e5),
        sourceDemo: `${DEMO_MARKER}:orientation`,
        createdAt: daysAgo(range(0, 12)),
      });
    }
  }
  if (docs.length) await Orientation.insertMany(docs);
  if (messages.length) await mongoose.connection.collection('messages').insertMany(messages);
  return { suivis: docs.length, messages: messages.length };
}

async function enrichPilotageStatistiques(eleves, sections) {
  await Pointage.deleteMany({ ecoleId: ECOLE_ID });
  await PilotageSnap.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: DEMO_MARKER });
  await SmsLog.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: DEMO_MARKER });
  const dates = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - i);
    return d.toISOString().slice(0, 10);
  });
  const pointages = [];
  for (const date of dates) {
    for (const eleve of eleves.filter((e) => e.sectionId).slice(0, 120)) {
      if (Math.random() < 0.12) continue;
      const late = Math.random() < 0.14;
      pointages.push({
        ecoleId: ECOLE_ID,
        eleveId: eleve._id,
        sectionId: eleve.sectionId,
        date,
        heureArrivee: late ? `08:${String(range(5, 45)).padStart(2, '0')}` : `07:${String(range(15, 55)).padStart(2, '0')}`,
        heureDepart: Math.random() < 0.62 ? `17:${String(range(0, 35)).padStart(2, '0')}` : null,
        sourceDemo: `${DEMO_MARKER}:pilotage`,
      });
    }
  }
  if (pointages.length) await Pointage.insertMany(pointages, { ordered: false });
  const smsLogs = eleves.filter((e) => e.parentIds?.[0]).slice(0, 45).map((e, index) => ({
    ecoleId: ECOLE_ID,
    destinataireId: e.parentIds[0],
    telephone: `+225 07 ${range(10, 99)} ${range(10, 99)} ${range(10, 99)} ${range(10, 99)}`,
    message: pick([
      `Absence enregistrée pour ${e.prenom}. Merci de consulter Doniso.`,
      `Un nouveau bulletin est disponible pour ${e.prenom}.`,
      `Rappel de paiement des frais scolaires de ${e.prenom}.`,
    ]),
    trigger: pick(['ABSENCE', 'BULLETIN', 'PAIEMENT_RETARD']),
    status: index % 8 === 0 ? 'failed' : pick(['queued', 'sent', 'delivered']),
    providerMessageId: `DEMO-SMS-${String(index + 1).padStart(4, '0')}`,
    errorMessage: index % 8 === 0 ? 'Numéro non joignable - démonstration' : null,
    expireAt: new Date(Date.now() + 90 * 864e5),
    sourceDemo: DEMO_MARKER,
  }));
  if (smsLogs.length) await SmsLog.insertMany(smsLogs);
  await PilotageSnap.create({
    ecoleId: ECOLE_ID,
    sourceDemo: DEMO_MARKER,
    date: todayIso(),
    indicateurs: {
      effectif: eleves.length,
      sections: sections.length,
      tauxOccupation: Math.round((eleves.filter((e) => e.sectionId).length / sections.reduce((s, x) => s + (x.capacite || 0), 0)) * 100),
      pai: eleves.filter((e) => !!e.sante).length,
      pointages: pointages.length,
    },
    createdAt: new Date(),
  });
  return { pointages: pointages.length, sms: smsLogs.length };
}

async function enrichDocumentsEcole(directeur) {
  await DocumentEcole.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: DEMO_MARKER });
  const docs = [];
  for (const [index, [titre, resume]] of DOCUMENTS_ECOLE.entries()) {
    const path = `${ecoleIdArg}/documents/ecole/${slug(titre)}.pdf`;
    const pdf = simplePdf(titre, [
      resume,
      'Public: familles, enseignants et direction.',
      `Établissement: ${SCHOOL_NAME}.`,
      'Document généré pour la démonstration Doniso.',
    ]);
    await uploadBuffer(path, pdf, 'application/pdf');
    docs.push({
      ecoleId: ECOLE_ID,
      titre,
      categorie: pick(['règlement', 'calendrier', 'note', 'convocation', 'orientation']),
      resume,
      minioPath: path,
      publicParents: true,
      publiePar: directeur._id,
      ordre: index + 1,
      sourceDemo: DEMO_MARKER,
      createdAt: daysAgo(range(1, 60)),
      updatedAt: new Date(),
    });
  }
  await DocumentEcole.insertMany(docs);
  return { count: docs.length };
}

async function enrichVieScolaireSecondaire(eleves, sections, users, directeur) {
  await VieScolaire.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: DEMO_MARKER });
  const vieScolaireUser = users.find((u) => u.email === `vie-scolaire.${ECOLE_EMAIL_SUFFIX}@demo-doniso.ci`) || directeur;
  const docs = [];
  const notifs = [];
  const candidates = eleves.filter((e) => e.sectionId).slice(0, 65);
  for (const [index, eleve] of candidates.entries()) {
    const type = pick(['retard', 'observation', 'convocation', 'exclusion_cours']);
    const severity = type === 'exclusion_cours' ? 'important' : (type === 'retard' ? 'normal' : 'suivi');
    docs.push({
      ecoleId: ECOLE_ID,
      eleveId: eleve._id,
      sectionId: eleve.sectionId,
      type,
      severite: severity,
      date: daysAgo(range(0, 25)),
      commentaire: pick([
        'Retard répété au premier cours, famille informée.',
        'Observation de comportement pendant l’étude surveillée.',
        'Convocation proposée pour faire le point avec la vie scolaire.',
        'Exclusion ponctuelle de cours avec retour accompagné.',
      ]),
      auteurId: vieScolaireUser._id,
      actionDemandee: type === 'convocation',
      sourceDemo: DEMO_MARKER,
      createdAt: new Date(),
    });
    if (index < 25 && eleve.parentIds?.[0]) {
      notifs.push({
        ecoleId: ECOLE_ID,
        destinataireId: eleve.parentIds[0],
        type: 'VIE_SCOLAIRE',
        priorite: severity === 'important' ? 'IMPORTANTE' : 'NORMALE',
        titre: `Vie scolaire - ${eleve.prenom}`,
        corps: 'Une information de vie scolaire a été ajoutée au dossier de votre enfant.',
        ressourceId: null,
        dedupeKey: null,
        lue: Math.random() < 0.35,
        expireAt: new Date(Date.now() + 90 * 864e5),
        sourceDemo: `${DEMO_MARKER}:vie-scolaire`,
        createdAt: daysAgo(range(0, 10)),
      });
    }
  }
  await VieScolaire.insertMany(docs);
  if (notifs.length) await Notification.insertMany(notifs);
  return { incidents: docs.length, notifications: notifs.length };
}

async function main() {
  await mongoose.connect(MONGO_URI);
  const school = await School.findById(ECOLE_ID).lean();
  if (!school) throw new Error('École introuvable : ' + ecoleIdArg);
  SCHOOL_NAME = school.nom || SCHOOL_NAME;

  const sections = await Section.find({ ecoleId: ECOLE_ID }).lean();
  let eleves     = await Eleve.find({ ecoleId: ECOLE_ID }).lean();
  let users      = await User.find({ ecoleId: ecoleIdArg }).lean();
  if (!sections.length || !eleves.length) {
    throw new Error('École sans sections/élèves — lancez d\'abord seed-school-demo.');
  }
  let directeur  = users.find((u) => (u.roles || []).includes('DIRECTEUR'))
    || users.find((u) => (u.roles || []).includes('ADMIN'));
  let enseignants = users.filter((u) => (u.roles || []).includes('ENSEIGNANT'));
  const sectionByName = Object.fromEntries(sections.map((s) => [s.nom, s]));
  let elevesBySection = groupElevesBySection(eleves);

  console.log(`École : ${school.nom}`);
  console.log(`Sections ${sections.length} · Élèves ${eleves.length} · Enseignants ${enseignants.length}`);
  await ensureBucket();

  // ═══ 1. ANNUAIRE ENRICHI ═══════════════════════════════════════════════════
  const annuaireStats = await enrichAnnuaire(users);
  users = await User.find({ ecoleId: ecoleIdArg }).lean();
  directeur = users.find((u) => (u.roles || []).includes('DIRECTEUR'))
    || users.find((u) => (u.roles || []).includes('ADMIN'));
  enseignants = users.filter((u) => (u.roles || []).includes('ENSEIGNANT'));

  // ═══ 2. INSCRIPTIONS / TRANSFERTS ══════════════════════════════════════════
  const inscriptionsStats = await enrichInscriptions(sections);
  eleves = await Eleve.find({ ecoleId: ECOLE_ID }).lean();
  users = await User.find({ ecoleId: ecoleIdArg }).lean();

  // ═══ 3. CONSENTEMENTS IMAGE ════════════════════════════════════════════════
  const consentStats = await enrichConsentementsImage(eleves);
  elevesBySection = groupElevesBySection(eleves);

  // ═══ 4. PHOTOS PROFILS ═════════════════════════════════════════════════════
  const profileStats = await enrichProfilePhotos(eleves, users);

  // ═══ 5. GALERIE (+ fichiers R2, consentement respecté) ════════════════════
  await Galerie.deleteMany({ ecoleId: ECOLE_ID });
  const galerieDocs = [];
  let uploaded = 0, uploadErrors = 0;

  for (const album of ALBUMS) {
    const sec = album.section ? sectionByName[album.section] : null;
    const albumSlug = slug(album.nom);
    for (let i = 0; i < album.n; i++) {
      // Variation de teinte par cliché
      const shift = (k) => album.pal[k].map((v, idx) =>
        Math.max(0, Math.min(255, v + range(-26, 26) + (idx === 1 ? i * 4 : 0))));
      const png = gradientPng(800, 540, shift(0), shift(1));
      const objectPath = `${ecoleIdArg}/galerie/${albumSlug}/${crypto.randomUUID()}.png`;
      try {
        await minio.putObject(BUCKET, objectPath, png, png.length, { 'Content-Type': 'image/png' });
        uploaded++;
      } catch (err) {
        uploadErrors++;
        console.warn(`  ⚠ upload R2 échoué (${objectPath}) : ${err.message}`);
      }
      // ~1 cliché sur 3 rattaché à un élève précis (visible côté parent)
      let eleveId = null, sectionId = sec ? sec._id : null;
      const pool = (sec ? (elevesBySection[String(sec._id)] || []) : eleves).filter(hasImageConsent);
      if (i % 3 === 1 && pool.length) {
        const el = pick(pool);
        eleveId = el._id;
        sectionId = el.sectionId;
      }
      galerieDocs.push({
        ecoleId:    ECOLE_ID,
        sectionId,
        eleveId,
        album:      album.nom,
        minioPath:  objectPath,
        legende:    `${album.nom} — cliché ${i + 1}`,
        uploadedBy: String((sec && enseignants.find(e => String(e._id) === String(sec.enseignantId))?._id) || directeur._id),
        createdAt:  daysAgo(range(3, 180)),
        updatedAt:  new Date(),
      });
    }
    console.log(`  album « ${album.nom} » : ${album.n} clichés`);
  }
  await Galerie.insertMany(galerieDocs);

  // ═══ 6. AGENDA / ÉVÉNEMENTS ═══════════════════════════════════════════════
  await Evenement.deleteMany({ ecoleId: ECOLE_ID });
  const sec2ndeA = sectionByName['2nde A'];
  const evDefs = [
    ['Réunion de rentrée des familles',        at(2025, 9, 13, 10), at(2025, 9, 13, 12), 'REUNION', 'ecole'],
    ["Conseil de classe — 1er trimestre",      at(2025, 12, 8, 15),  at(2025, 12, 8, 18), 'REUNION', 'ecole'],
    ['Congés de Noël',                         at(2025, 12, 20, 0),  at(2026, 1, 5, 0),   'CONGE',   'ecole'],
    ['Devoir surveillé commun de Mathématiques', at(2026, 2, 10, 8),  at(2026, 2, 10, 10), 'RAPPEL',  'ecole'],
    ["Conseil de classe — 2e trimestre",       at(2026, 3, 16, 15),  at(2026, 3, 16, 18), 'REUNION', 'ecole'],
    ['Sortie pédagogique au Mont Tonkpi',      at(2026, 3, 25, 7),   at(2026, 3, 25, 17), 'SORTIE',  'familles'],
    ['Journées culturelles du lycée',          at(2026, 4, 22, 8),   at(2026, 4, 24, 16), 'ACTIVITE','ecole'],
    ['Intervenant — orientation post-BAC',     at(2026, 5, 12, 10),  at(2026, 5, 12, 12), 'INTERVENANT','section'],
    ['Réunion parents-professeurs',            at(2026, 5, 26, 16),  at(2026, 5, 26, 19), 'REUNION', 'familles'],
    ['Compétition sportive inter-classes',     at(2026, 5, 30, 8),   at(2026, 5, 30, 15), 'ACTIVITE','ecole'],
    ['BAC blanc — composition régionale',      at(2026, 6, 2, 7),    at(2026, 6, 6, 13),  'RAPPEL',  'ecole'],
    ["Conseil de classe — 3e trimestre",       at(2026, 6, 15, 15),  at(2026, 6, 15, 18), 'REUNION', 'ecole'],
    ['Spectacle de fin d\'année — chorale',    at(2026, 6, 19, 16),  at(2026, 6, 19, 19), 'ACTIVITE','familles'],
    ['Remise des bulletins du 3e trimestre',   at(2026, 6, 20, 9),   at(2026, 6, 20, 12), 'REUNION', 'familles'],
  ];
  const evDocs = evDefs.map(([titre, d1, d2, type, dest]) => ({
    ecoleId:       ECOLE_ID,
    titre,
    description:   `${titre} — organisé par l'établissement. Présence des familles souhaitée.`,
    dateDebut:     d1,
    dateFin:       d2,
    type,
    destinataires: dest,
    sectionId:     dest === 'section' && sec2ndeA ? sec2ndeA._id : null,
    coverMinioPath: null,
    creePar:       directeur._id,
    visibleParents: true,
    createdAt:     new Date(d1.getTime() - 14 * 864e5),
    updatedAt:     new Date(),
  }));
  await Evenement.insertMany(evDocs);

  // ═══ 7. NOTIFICATIONS IN-APP (parents) ════════════════════════════════════
  await Notification.deleteMany({ ecoleId: ECOLE_ID });
  const eleveByParent = {};
  for (const e of eleves) for (const p of (e.parentIds || [])) eleveByParent[String(p)] = e;
  const parents = users.filter((u) => (u.roles || []).includes('PARENT'));
  const NOTIFS = [
    (p) => ['NOUVEAU_MESSAGE', 'NORMALE', 'Nouveau message',
      "L'établissement vous a adressé un nouveau message. Consultez votre messagerie."],
    (p) => ['EVENEMENT_AJOUTE', 'NORMALE', "Nouvel événement à l'agenda",
      "Un événement vient d'être ajouté à l'agenda de l'établissement."],
    (p) => ['ABSENCE_ENREGISTREE', 'IMPORTANTE', 'Absence signalée',
      `Une absence de ${p ? p.prenom : 'votre enfant'} a été enregistrée. Merci de la justifier si nécessaire.`],
    (p) => ['PRESENCE_ENREGISTREE', 'NORMALE', 'Présence du jour',
      `${p ? p.prenom : 'Votre enfant'} a bien été pointé(e) présent(e) aujourd'hui.`],
    (p) => ['PHOTO_AJOUTEE', 'NORMALE', 'Nouvelle photo',
      'De nouvelles photos ont été ajoutées à la galerie de l\'établissement.'],
  ];
  const notifDocs = [];
  for (const parent of parents) {
    const enfant = eleveByParent[String(parent._id)] || null;
    const types = [...NOTIFS].sort(() => Math.random() - 0.5).slice(0, 3);
    types.forEach((fn, idx) => {
      const [type, priorite, titre, corps] = fn(enfant);
      const createdAt = daysAgo(range(0, 13));
      notifDocs.push({
        ecoleId:        ECOLE_ID,
        destinataireId: parent._id,
        type, priorite, titre, corps,
        ressourceId:    null,
        dedupeKey:      null,
        lue:            idx === 0 ? false : Math.random() < 0.5,
        createdAt,
        expireAt:       new Date(createdAt.getTime() + 90 * 864e5),
      });
    });
  }
  await Notification.insertMany(notifDocs);

  // ═══ 8. APPRÉCIATIONS TRIMESTRIELLES ══════════════════════════════════════
  await Appreciation.deleteMany({ ecoleId: ECOLE_ID });
  const ensBySection = {};
  for (const s of sections) ensBySection[String(s._id)] = String(s.enseignantId);
  const apprDocs = [];
  for (const e of eleves) {
    const auteurId = ensBySection[String(e.sectionId)] || String(directeur._id);
    for (const periode of ['T1', 'T2']) {
      apprDocs.push({
        ecoleId:  ECOLE_ID,
        eleveId:  e._id,
        periode,
        auteurId,
        texte:    pick(APPRECIATIONS),
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
    // 3e trimestre en cours : un échantillon
    if (Math.random() < 0.4) {
      apprDocs.push({
        ecoleId: ECOLE_ID, eleveId: e._id, periode: 'T3',
        auteurId: ensBySection[String(e.sectionId)] || String(directeur._id),
        texte: pick(APPRECIATIONS), createdAt: new Date(), updatedAt: new Date(),
      });
    }
  }
  await Appreciation.insertMany(apprDocs);

  // ═══ 9. BULLETINS RÉALISTES ═══════════════════════════════════════════════
  const bulletinStats = await enrichBulletinsRealistes(eleves, sections, directeur);

  // ═══ 10. JUSTIFICATIFS D'ABSENCE ══════════════════════════════════════════
  const justificatifStats = await enrichJustificatifsAbsence(sections, directeur);

  // ═══ 11. ORIENTATION LYCÉE ════════════════════════════════════════════════
  const orientationStats = await enrichOrientationLycee(eleves, sections, users, directeur);

  // ═══ 12. PILOTAGE / STATISTIQUES ══════════════════════════════════════════
  const pilotageStats = await enrichPilotageStatistiques(eleves, sections);

  // ═══ 13. DOCUMENTS ÉCOLE ══════════════════════════════════════════════════
  const documentsStats = await enrichDocumentsEcole(directeur);

  // ═══ 14. VIE SCOLAIRE SECONDAIRE ══════════════════════════════════════════
  const vieScolaireStats = await enrichVieScolaireSecondaire(eleves, sections, users, directeur);

  // ── Récapitulatif ─────────────────────────────────────────────────────────
  console.log('\n── Seed additif terminé ──');
  console.log(`Galerie     : ${galerieDocs.length} photos (${uploaded} fichiers R2 OK, ${uploadErrors} échecs)`);
  console.log(`Agenda      : ${evDocs.length} événements`);
  console.log(`Notifications : ${notifDocs.length} (pour ${parents.length} parents)`);
  console.log(`Appréciations : ${apprDocs.length} (T1, T2, échantillon T3)`);
  console.log(`Photos profils : ${profileStats.uploaded} fichiers (${profileStats.eleves} élèves, ${profileStats.users} users)`);
  console.log(`Bulletins réalistes : ${bulletinStats.count} notes T3 / examens blancs`);
  console.log(`Justificatifs : ${justificatifStats.count} documents d'absence`);
  console.log(`Consentements : ${consentStats.accords} accords, ${consentStats.refus} refus, ${consentStats.retraits} retraits`);
  console.log(`Orientation : ${orientationStats.suivis} suivis, ${orientationStats.messages} messages`);
  console.log(`Annuaire : ${annuaireStats.count} contacts staff ajoutés`);
  console.log(`Inscriptions : ${inscriptionsStats.eleves} élèves, ${inscriptionsStats.dossiers} dossiers`);
  console.log(`Pilotage : ${pilotageStats.pointages} pointages, ${pilotageStats.sms} SMS logs`);
  console.log(`Documents école : ${documentsStats.count}`);
  console.log(`Vie scolaire : ${vieScolaireStats.incidents} incidents, ${vieScolaireStats.notifications} notifications`);
  if (galerieDocs[0]) {
    const base = (process.env.MINIO_PUBLIC_URL || '').replace(/\/$/, '');
    console.log(`Exemple image : ${base}/${galerieDocs[0].minioPath}`);
  }
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('ERREUR :', err.message);
  process.exit(1);
});
