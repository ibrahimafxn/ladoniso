/**
 * Seed additif « pédagogie complémentaire » pour une école existante.
 *
 * Complète un établissement déjà seedé (seed-school-demo + seed-demo-extras)
 * avec des familles de données jusqu'ici absentes de la démo :
 *   - Animations pédagogiques (activités de classe, photos)
 *   - Carnet numérique (observations qualitatives enseignant → élève)
 *   - Aide à la maison (guides pédagogiques, recommandations parentales,
 *     retours parents)
 *   - Paramètres SMS (config par type d'envoi, un document par école)
 *
 * Usage :
 *   node scripts/seed-demo-pedagogie.cjs <ecoleId>
 *
 * Additif : nettoie uniquement les données de démonstration rattachées à
 * cette école (sourceDemo=DEMO_MARKER) avant de les réinsérer. Ré-exécution
 * sûre.
 */
require('./load-env.cjs');
const mongoose = require('mongoose');
const zlib = require('zlib');
const crypto = require('crypto');
const Minio = require('minio');

if (process.env.NODE_ENV === 'production') {
  console.error("Refus d'exécution : NODE_ENV=production.");
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const ecoleIdArg = process.argv[2];
if (!ecoleIdArg || !mongoose.Types.ObjectId.isValid(ecoleIdArg)) {
  console.error('Usage : node scripts/seed-demo-pedagogie.cjs <ecoleId>');
  process.exit(1);
}
const ECOLE_ID = new mongoose.Types.ObjectId(ecoleIdArg);
const DEMO_MARKER = 'demo-pedagogie';

// ── Collections (schémas souples) ──────────────────────────────────────────
const loose = (name, collection) =>
  mongoose.model(name, new mongoose.Schema({}, { collection, strict: false }));
const School               = loose('XPedSchool', 'schools');
const User                 = loose('XPedUser', 'users');
const Section               = loose('XPedSection', 'sections');
const Eleve                = loose('XPedEleve', 'eleves');
const Evaluation           = loose('XPedEvaluation', 'evaluations');
const Acquis                = loose('XPedAcquis', 'acquis');
const Animation             = loose('XPedAnimation', 'animations_pedagogiques');
const Observation           = loose('XPedObservation', 'observations');
const GuidePedagogique       = loose('XPedGuide', 'guides_pedagogiques');
const RecommandationParentale = loose('XPedRecommandation', 'recommandations_parentales');
const FeedbackAideMaison     = loose('XPedFeedback', 'feedback_aide_maison');
const SmsSettings           = loose('XPedSmsSettings', 'sms_settings');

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
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d; };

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
function gradientPng(w, h, c1, c2) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8 bits, RGB
  const raw = Buffer.alloc(h * (1 + w * 3));
  const cx = w * 0.32, cy = h * 0.28, rMax = Math.hypot(w, h);
  for (let y = 0; y < h; y++) {
    const rs = y * (1 + w * 3);
    raw[rs] = 0;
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

// ── Classification cycle (miroir de NIVEAU_TO_CYCLE côté backend) ─────────
const CYCLE_PAR_NIVEAU = {
  TPS: 'maternelle', PS: 'maternelle', MS: 'maternelle', GS: 'maternelle',
  CP1: 'primaire', CP2: 'primaire', CE1: 'primaire', CE2: 'primaire', CM1: 'primaire', CM2: 'primaire',
  '6e': 'college', '5e': 'college', '4e': 'college', '3e': 'college',
  '2nde': 'lycee', '1ere': 'lycee', Tle: 'lycee',
};

// ── Données de démo ────────────────────────────────────────────────────────
const PERIODES = ['2025-T1', '2025-T2', '2025-T3'];

const ANIMATIONS_TEMPLATES = [
  { titre: 'Atelier peinture et couleurs', description: "Découverte des couleurs primaires à travers un atelier collectif.", pal: [[219, 39, 119], [234, 88, 12]] },
  { titre: 'Séance de motricité', description: "Parcours moteur dans la cour : équilibre, sauts, coordination.", pal: [[22, 163, 74], [13, 148, 136]] },
  { titre: 'Lecture partagée', description: "Moment de lecture en petit groupe autour d'un album jeunesse.", pal: [[37, 99, 235], [124, 58, 237]] },
  { titre: 'Expérience scientifique', description: "Petite expérience de découverte du monde (flotte / coule).", pal: [[14, 165, 233], [22, 101, 52]] },
  { titre: 'Chant et comptines', description: "Séance de chant collectif pour travailler le langage oral.", pal: [[220, 38, 38], [234, 179, 8]] },
  { titre: 'Sortie pédagogique', description: "Visite éducative en lien avec le programme du trimestre.", pal: [[51, 65, 85], [37, 99, 235]] },
  { titre: 'Travaux manuels', description: "Fabrication d'objets en matériaux recyclés.", pal: [[124, 58, 237], [219, 39, 119]] },
  { titre: 'Jeux collectifs', description: "Jeux de coopération pour renforcer la cohésion de classe.", pal: [[234, 88, 12], [220, 38, 38]] },
];

const OBSERVATIONS_TEMPLATES = [
  "Participe activement aux échanges en classe et pose des questions pertinentes.",
  "A besoin d'un rappel régulier des consignes avant de se mettre au travail.",
  "Progrès net dans la prise de parole devant le groupe depuis le début de la période.",
  "Fait preuve d'entraide envers ses camarades lors des activités en petits groupes.",
  "Concentration fluctuante en fin de journée, à surveiller sur la période suivante.",
  "Autonomie croissante dans la réalisation des exercices individuels.",
  "Comportement calme et posé, bonne intégration au groupe classe.",
  "Quelques difficultés à respecter le tour de parole, travail en cours sur ce point.",
  "Très bonne mémorisation des consignes orales, transfert à l'écrit à consolider.",
  "Enthousiaste sur les activités manuelles, moins à l'aise sur les tâches répétitives.",
  "A gagné en confiance pour s'exprimer devant la classe entière.",
  "Sollicite l'adulte de manière appropriée en cas de difficulté.",
];

const GUIDES_TEMPLATES = {
  maternelle: [
    { domaine: 'Langage', titre: 'Enrichir le vocabulaire du quotidien', objectifParent: "Aider l'enfant à nommer et décrire ce qui l'entoure.", activites: [
      { titre: 'Le jeu du panier de mots', consigne: "Nommer 5 objets de la maison avec l'enfant et les décrire (couleur, forme, usage).", dureeMinutes: 10 },
      { titre: 'Histoire du soir', consigne: "Lire une courte histoire et poser 2 questions simples sur ce qui vient d'être lu.", dureeMinutes: 15 },
    ] },
    { domaine: 'Mathématiques', titre: 'Compter et comparer au quotidien', objectifParent: "Familiariser l'enfant avec les petites quantités.", activites: [
      { titre: 'Compter la table', consigne: "Compter ensemble le nombre de couverts, assiettes ou fruits sur la table.", dureeMinutes: 8 },
      { titre: 'Plus grand, plus petit', consigne: "Comparer deux objets du quotidien et dire lequel est le plus grand.", dureeMinutes: 8 },
    ] },
    { domaine: 'Autonomie', titre: "Encourager les petits gestes du quotidien", objectifParent: "Renforcer la confiance en soi par l'autonomie.", activites: [
      { titre: "S'habiller seul", consigne: "Laisser l'enfant essayer de s'habiller seul, en l'aidant seulement si besoin.", dureeMinutes: 10 },
    ] },
  ],
  primaire: [
    { matiere: 'FR', titre: 'Consolider la lecture à voix haute', objectifParent: "Améliorer la fluidité et la compréhension de lecture.", activites: [
      { titre: 'Lecture chronométrée', consigne: "Lire un court texte à voix haute pendant 5 minutes, sans corriger immédiatement.", dureeMinutes: 10 },
      { titre: 'Questions de compréhension', consigne: "Poser 3 questions simples sur le texte lu.", dureeMinutes: 10 },
    ] },
    { matiere: 'MATH', titre: 'Automatiser les tables de calcul', objectifParent: "Gagner en rapidité sur les opérations de base.", activites: [
      { titre: 'Flash calcul', consigne: "Poser 10 petites opérations à l'oral, chronométrer et corriger ensemble.", dureeMinutes: 10 },
    ] },
  ],
  college: [
    { matiere: 'FR', titre: "Travailler l'orthographe grammaticale", objectifParent: "Réduire les erreurs récurrentes d'accord.", activites: [
      { titre: 'Dictée courte', consigne: "Faire une dictée de 5 phrases centrées sur les accords sujet-verbe.", dureeMinutes: 15 },
    ] },
    { matiere: 'MATH', titre: 'Renforcer le calcul mental', objectifParent: "Consolider les bases avant les notions plus complexes.", activites: [
      { titre: 'Séquence calcul mental', consigne: "10 opérations variées (addition, multiplication) en temps limité.", dureeMinutes: 10 },
    ] },
  ],
  lycee: [
    { matiere: 'MATH', titre: 'Méthodologie de résolution de problèmes', objectifParent: "Structurer la démarche face à un exercice.", activites: [
      { titre: 'Exercice guidé', consigne: "Reprendre un exercice du cours et identifier les étapes de résolution avec l'élève.", dureeMinutes: 20 },
    ] },
    { matiere: 'PHILO', titre: "Structurer une dissertation", objectifParent: "Aider à organiser les idées avant la rédaction.", activites: [
      { titre: 'Plan détaillé', consigne: "Construire ensemble un plan en 3 parties à partir d'un sujet du cours.", dureeMinutes: 20 },
    ] },
  ],
};

const MOTIFS_RECOMMANDATION = [
  'Score en retrait sur les dernières évaluations du domaine.',
  'Compétence non encore acquise malgré plusieurs évaluations.',
  "Progression à consolider avant la période suivante.",
  'Écart identifié par rapport à la moyenne de la classe.',
];

const MOTIFS_REFUS = [
  'Recommandation redondante avec un guide déjà publié récemment.',
  "Contenu à ajuster avant publication auprès des familles.",
];

function cycleFor(section) {
  return CYCLE_PAR_NIVEAU[section?.niveau] ?? 'primaire';
}

function guidesForCycle(cycle) {
  return GUIDES_TEMPLATES[cycle] ?? GUIDES_TEMPLATES.primaire;
}

async function enrichAnimations(sections, users, directeur) {
  await Animation.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: DEMO_MARKER });
  const docs = [];
  let uploaded = 0;

  for (const section of sections) {
    const enseignant = users.find((u) => String(u._id) === String(section.enseignantId));
    const auteurId = String(enseignant?._id || directeur._id);
    const nbAnimations = range(2, 3);
    const templates = [...ANIMATIONS_TEMPLATES].sort(() => Math.random() - 0.5).slice(0, nbAnimations);

    for (const tpl of templates) {
      const nbMedias = range(2, 4);
      const medias = [];
      for (let i = 0; i < nbMedias; i++) {
        const shift = (k) => tpl.pal[k].map((v) => Math.max(0, Math.min(255, v + range(-20, 20))));
        const png = gradientPng(640, 480, shift(0), shift(1));
        const objectPath = `${ecoleIdArg}/animations/${section._id}/${crypto.randomUUID()}.png`;
        await uploadBuffer(objectPath, png, 'image/png');
        uploaded++;
        medias.push({ minioPath: objectPath, type: 'photo', legende: `${tpl.titre} — ${section.nom}` });
      }
      docs.push({
        ecoleId: ECOLE_ID,
        titre: tpl.titre,
        description: tpl.description,
        sectionId: section._id,
        eleveId: null,
        medias,
        createdBy: auteurId,
        sourceDemo: DEMO_MARKER,
        createdAt: daysAgo(range(2, 120)),
        updatedAt: new Date(),
      });
    }
  }
  await Animation.insertMany(docs);
  return { count: docs.length, uploaded };
}

async function enrichObservations(sections, eleves, users, directeur) {
  await Observation.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: DEMO_MARKER });
  const sectionsById = Object.fromEntries(sections.map((s) => [String(s._id), s]));
  const docs = [];

  for (const [index, eleve] of eleves.entries()) {
    const section = sectionsById[String(eleve.sectionId)];
    if (!section) continue;
    const cycle = cycleFor(section);
    const enseignant = users.find((u) => String(u._id) === String(section.enseignantId));
    const auteurId = String(enseignant?._id || directeur._id);
    const auteurNom = enseignant ? `${enseignant.prenom} ${enseignant.nom}` : `${directeur.prenom} ${directeur.nom}`;

    const nbPeriodes = index % 5 === 0 ? 3 : 2; // couverture large, un cinquième des élèves sur les 3 périodes
    const periodes = PERIODES.slice(0, nbPeriodes);

    for (const periode of periodes) {
      const visibleParent = Math.random() < 0.72;
      docs.push({
        ecoleId: ECOLE_ID,
        eleveId: eleve._id,
        auteurId,
        auteurNom,
        cycle,
        periode,
        texteChiffre: encrypt(pick(OBSERVATIONS_TEMPLATES)),
        visibleParent,
        valideePar: visibleParent ? String(directeur._id) : null,
        valideeAt: visibleParent ? daysAgo(range(1, 60)) : null,
        sourceDemo: DEMO_MARKER,
        createdAt: daysAgo(range(5, 150)),
        updatedAt: new Date(),
      });
    }
  }
  await Observation.insertMany(docs);
  return { count: docs.length };
}

async function enrichAideMaison(sections, eleves, directeur) {
  await GuidePedagogique.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: DEMO_MARKER });
  await RecommandationParentale.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: DEMO_MARKER });
  await FeedbackAideMaison.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: DEMO_MARKER });

  const cyclesPresents = [...new Set(sections.map(cycleFor))];
  const guideDocs = [];
  const guidesByCycle = {};

  for (const cycle of cyclesPresents) {
    const templates = guidesForCycle(cycle);
    guidesByCycle[cycle] = [];
    for (const [i, tpl] of templates.entries()) {
      const brouillon = i === templates.length - 1 && Math.random() < 0.3;
      const doc = {
        _id: new mongoose.Types.ObjectId(),
        ecoleId: ECOLE_ID,
        titre: tpl.titre,
        domaine: tpl.domaine ?? null,
        matiere: tpl.matiere ?? null,
        competence: null,
        langue: 'FR',
        dureeMinutes: tpl.activites.reduce((s, a) => s + a.dureeMinutes, 0),
        materiel: [],
        objectifParent: tpl.objectifParent,
        activites: tpl.activites,
        statut: brouillon ? 'brouillon' : 'valide',
        creePar: directeur._id,
        validePar: brouillon ? null : directeur._id,
        valideLe: brouillon ? null : daysAgo(range(10, 90)),
        sourceDemo: DEMO_MARKER,
        createdAt: daysAgo(range(15, 100)),
        updatedAt: new Date(),
      };
      guideDocs.push(doc);
      guidesByCycle[cycle].push(doc);
    }
  }
  await GuidePedagogique.insertMany(guideDocs);

  // Échantillon d'élèves pour les recommandations (environ un tiers).
  const echantillon = eleves.filter((_, i) => i % 3 === 0);
  const sectionsById = Object.fromEntries(sections.map((s) => [String(s._id), s]));
  const recoDocs = [];
  const feedbackDocs = [];

  for (const eleve of echantillon) {
    const section = sectionsById[String(eleve.sectionId)];
    if (!section) continue;
    const cycle = cycleFor(section);
    const guides = guidesByCycle[cycle];
    if (!guides || !guides.length) continue;
    const source = cycle === 'maternelle' ? 'acquis' : 'evaluation';

    const roll = Math.random();
    let statut = roll < 0.55 ? 'publiee' : roll < 0.75 ? 'validee' : roll < 0.90 ? 'candidate' : 'refusee';

    // Le vrai service (aide-maison.service.ts#validateRecommendation) exige
    // que le guide associé soit VALIDE avant de pouvoir passer en
    // validee/publiee — sans ce filtre, une recommandation pourrait
    // pointer vers un guide encore en brouillon, un état impossible en prod.
    const guidesValides = guides.filter((g) => g.statut === 'valide');
    if ((statut === 'publiee' || statut === 'validee') && guidesValides.length === 0) {
      statut = 'candidate';
    }
    const guide = (statut === 'publiee' || statut === 'validee') ? pick(guidesValides) : pick(guides);

    const doc = {
      _id: new mongoose.Types.ObjectId(),
      ecoleId: ECOLE_ID,
      eleveId: eleve._id,
      source,
      domaine: guide.domaine ?? guide.matiere ?? 'Général',
      matiere: guide.matiere ?? null,
      competence: null,
      motif: pick(MOTIFS_RECOMMANDATION),
      scorePriorite: range(35, 95),
      guideId: guide._id,
      statut,
      validePar: statut === 'refusee' ? null : (statut === 'candidate' ? null : directeur._id),
      valideLe: statut === 'candidate' || statut === 'refusee' ? null : daysAgo(range(5, 60)),
      publieLe: statut === 'publiee' ? daysAgo(range(1, 45)) : null,
      motifRefus: statut === 'refusee' ? pick(MOTIFS_REFUS) : null,
      sourceDemo: DEMO_MARKER,
      createdAt: daysAgo(range(10, 90)),
      updatedAt: new Date(),
    };
    recoDocs.push(doc);

    if (statut === 'publiee' && eleve.parentIds?.length && Math.random() < 0.5) {
      feedbackDocs.push({
        ecoleId: ECOLE_ID,
        eleveId: eleve._id,
        parentId: eleve.parentIds[0],
        recommandationId: doc._id,
        statut: pick(['vu', 'termine', 'utile', 'difficile']),
        commentaire: Math.random() < 0.4 ? "Merci, l'activité a bien plu à l'enfant." : null,
        sourceDemo: DEMO_MARKER,
        createdAt: daysAgo(range(1, 30)),
        updatedAt: new Date(),
      });
    }
  }
  await RecommandationParentale.insertMany(recoDocs);
  if (feedbackDocs.length) await FeedbackAideMaison.insertMany(feedbackDocs);

  return {
    guides: guideDocs.length,
    recommandations: recoDocs.length,
    publiees: recoDocs.filter((r) => r.statut === 'publiee').length,
    feedback: feedbackDocs.length,
  };
}

async function enrichSmsSettings() {
  await SmsSettings.updateOne(
    { ecoleId: ECOLE_ID },
    {
      $setOnInsert: {
        ecoleId: ECOLE_ID,
        absenceEnabled: true,
        messageEnabled: true,
        bulletinEnabled: true,
        paiementRetardEnabled: true,
        compteCreéEnabled: true,
        agendaJ1Enabled: false,
        senderId: 'Doniso',
      },
    },
    { upsert: true },
  );
}

async function main() {
  await mongoose.connect(MONGO_URI);
  await ensureBucket();

  const school = await School.findById(ECOLE_ID).lean();
  if (!school) throw new Error('École introuvable : ' + ecoleIdArg);

  const sections = await Section.find({ ecoleId: ECOLE_ID }).lean();
  const eleves   = await Eleve.find({ ecoleId: ECOLE_ID }).lean();
  const users    = await User.find({ ecoleId: ecoleIdArg }).lean();
  if (!sections.length || !eleves.length) {
    throw new Error("École sans sections/élèves — lancez d'abord seed-school-demo.");
  }
  const directeur = users.find((u) => (u.roles || []).includes('DIRECTEUR'))
    || users.find((u) => (u.roles || []).includes('ADMIN'));
  if (!directeur) throw new Error('Aucun compte direction trouvé pour cette école.');

  console.log(`École : ${school.nom}`);
  console.log(`Sections ${sections.length} · Élèves ${eleves.length}`);

  const animStats = await enrichAnimations(sections, users, directeur);
  console.log(`Animations pédagogiques : ${animStats.count} (${animStats.uploaded} médias R2)`);

  const obsStats = await enrichObservations(sections, eleves, users, directeur);
  console.log(`Observations (carnet numérique) : ${obsStats.count}`);

  const aideStats = await enrichAideMaison(sections, eleves, directeur);
  console.log(`Guides pédagogiques : ${aideStats.guides}`);
  console.log(`Recommandations parentales : ${aideStats.recommandations} (dont ${aideStats.publiees} publiées)`);
  console.log(`Retours parents (feedback aide-maison) : ${aideStats.feedback}`);

  await enrichSmsSettings();
  console.log('Paramètres SMS : configuration par défaut créée (si absente)');

  console.log('\n── Seed pédagogie terminé ──');
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(err);
  try { await mongoose.disconnect(); } catch {}
  process.exit(1);
});
