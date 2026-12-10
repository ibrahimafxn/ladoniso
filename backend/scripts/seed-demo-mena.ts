/**
 * Seed de démo MENA-CI — peuple la base avec des référentiels publics
 * DRENA/IEPP et un jeu d'écoles/KPI fictif mais réaliste pour présentation.
 *
 * Usage :
 *   npx ts-node -r tsconfig-paths/register scripts/seed-demo-mena.ts
 *   npx ts-node -r tsconfig-paths/register scripts/seed-demo-mena.ts --no-clean
 *
 * Le seed efface TOUJOURS les collections concernées avant de regénérer
 * (un jeu de démo doit pouvoir être relancé sans collision d'index unique).
 * Le flag --no-clean désactive ce nettoyage — à réserver à une base vide.
 * À NE JAMAIS lancer en production. Vérifiez votre MONGO_URI avant exécution.
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose, { Types } from 'mongoose';
import { hash } from 'bcryptjs';
import { DRENA_OFFICIELLES } from './data/drena-officielles';
import {
  IEPP_DELC_SOURCE,
  IEPP_OFFICIELLES_DELC,
} from './data/iepp-officielles-delc';
import { PRENOMS_F, PRENOMS_M, NOMS } from './lib/noms-ivoiriens';
import { requireSeedPassword } from './lib/seed-credentials';

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const CLEAN = !process.argv.includes('--no-clean');
// SEC-FIX : mots de passe lus depuis l'environnement (jamais versionnés).
const DEMO_PASSWORD = requireSeedPassword('DEMO_SEED_PASSWORD');
const ADMIN_PASSWORD = requireSeedPassword('ADMIN_SEED_PASSWORD');

function mongoUriPourLogs(uri: string): string {
  return uri.replace(/\/\/([^@/]+)@/, '//***@').replace(/\?.*$/, '?…');
}

if (process.env.NODE_ENV === 'production') {
  console.error(
    "⛔  Refus d'exécution : NODE_ENV=production. Ce script écrit des données fictives.",
  );
  process.exit(1);
}

// ═════════════════════════════════════════════════════════════════════════════
//  Référentiels CI
// ═════════════════════════════════════════════════════════════════════════════

interface DrenaRef {
  code: string;
  region: string;
  villes: string[];
}

const DEMO_DRENAS: DrenaRef[] = [
  {
    code: 'DRENA-ABJ-1',
    region: 'Abidjan 1',
    villes: ['Plateau', 'Treichville', 'Marcory'],
  },
  {
    code: 'DRENA-ABJ-2',
    region: 'Abidjan 2',
    villes: ['Yopougon', 'Songon', 'Anyama'],
  },
  { code: 'DRENA-ABJ-3', region: 'Abidjan 3', villes: ['Cocody', 'Abobo'] },
  {
    code: 'DRENA-ABJ-4',
    region: 'Abidjan 4',
    villes: ['Port-Bouët', 'Koumassi', 'Bingerville'],
  },
  { code: 'DRENA-BKE-1', region: 'Bouaké 1', villes: ['Bouaké', 'Sakassou'] },
  { code: 'DRENA-BKE-2', region: 'Bouaké 2', villes: ['Bouaké', 'Sakassou'] },
  { code: 'DRENA-KOR', region: 'Korhogo', villes: ['Korhogo'] },
  { code: 'DRENA-SP', region: 'San-Pédro', villes: ['San-Pédro', 'Tabou'] },
  {
    code: 'DRENA-YKR',
    region: 'Yamoussoukro',
    villes: ['Yamoussoukro', 'Toumodi'],
  },
  { code: 'DRENA-DLA', region: 'Daloa', villes: ['Daloa', 'Vavoua'] },
  { code: 'DRENA-GGN', region: 'Gagnoa', villes: ['Gagnoa', 'Oumé'] },
  { code: 'DRENA-MAN', region: 'Man', villes: ['Man'] },
  { code: 'DRENA-BDK', region: 'Bondoukou', villes: ['Bondoukou', 'Tanda'] },
];

const MATIERES_PRIMAIRE = [
  { code: 'FR', libelle: 'Français', coef: 4 },
  { code: 'MATH', libelle: 'Mathématiques', coef: 4 },
  { code: 'SCI', libelle: 'Sciences', coef: 2 },
  { code: 'HG', libelle: 'Histoire-Géo', coef: 2 },
  { code: 'EDHC', libelle: 'EDHC', coef: 1 },
];
const MATIERES_COLLEGE = [
  { code: 'FR', libelle: 'Français', coef: 4 },
  { code: 'MATH', libelle: 'Mathématiques', coef: 4 },
  { code: 'ANG', libelle: 'Anglais', coef: 3 },
  { code: 'SVT', libelle: 'SVT', coef: 2 },
  { code: 'PC', libelle: 'Physique-Chimie', coef: 2 },
  { code: 'HG', libelle: 'Histoire-Géo', coef: 2 },
];
const MATIERES_LYCEE = [
  { code: 'FR', libelle: 'Français', coef: 3 },
  { code: 'MATH', libelle: 'Mathématiques', coef: 5 },
  { code: 'PHIL', libelle: 'Philosophie', coef: 3 },
  { code: 'PC', libelle: 'Physique-Chimie', coef: 4 },
  { code: 'SVT', libelle: 'Sciences', coef: 3 },
  { code: 'ANG', libelle: 'Anglais', coef: 2 },
];

const NIVEAUX_MATERNELLE = ['TPS', 'PS', 'MS', 'GS'];
const NIVEAUX_PRIMAIRE = ['CP1', 'CP2', 'CE1', 'CE2', 'CM1', 'CM2'];
const NIVEAUX_COLLEGE = ['6e', '5e', '4e', '3e'];
const NIVEAUX_LYCEE = ['2nde', '1ere', 'Tle'];

const TYPES_ETAB = [
  { type: 'mixte', poids: 6 }, // les groupes scolaires multi-cycles sont fréquents en CI
  { type: 'primaire', poids: 3 },
  { type: 'lycee', poids: 3 },
  { type: 'college', poids: 2 },
  { type: 'maternelle', poids: 1 },
];

const DRENA_COORDS: Record<string, { lat: number; lng: number }> =
  Object.fromEntries(
    DRENA_OFFICIELLES.map((drena) => [
      drena.nom,
      { lat: drena.latitude, lng: drena.longitude },
    ]),
  );

// ═════════════════════════════════════════════════════════════════════════════
//  Schemas mongoose (lite, alignés sur la prod)
// ═════════════════════════════════════════════════════════════════════════════

const SchoolSchema = new mongoose.Schema(
  {
    nom: String,
    ville: String,
    pays: { type: String, default: 'CI' },
    typeEtablissement: String,
    adminEmail: String,
    statut: { type: String, default: 'active' },
    trialEndsAt: Date,
    devise: { type: String, default: 'XOF' },
    telephone: String,
    adresse: String,
    latitude: Number,
    longitude: Number,
    statutGeolocalisation: String,
    sourceGeolocalisation: String,
    typeGestion: String,
    numeroAgrement: String,
    codeIepp: String,
    regionDrena: String,
    adminCompteActif: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'schools' },
);

const SectionSchema = new mongoose.Schema(
  {
    ecoleId: mongoose.Schema.Types.ObjectId,
    nom: String,
    niveau: String,
    serie: String,
    enseignantId: mongoose.Schema.Types.ObjectId,
    capacite: Number,
    anneeScol: String,
    active: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'sections' },
);

const EleveSchema = new mongoose.Schema(
  {
    ecoleId: mongoose.Schema.Types.ObjectId,
    sectionId: mongoose.Schema.Types.ObjectId,
    parentIds: [mongoose.Schema.Types.ObjectId],
    nom: String,
    prenom: String,
    dateNaissance: Date,
    genre: String,
    actif: { type: Boolean, default: true },
    responsablesLegaux: { type: Array, default: [] },
    consentementImage: { type: Object, default: { accord: false } },
    vulnerabilite: { type: Object, default: null },
  },
  { timestamps: true, collection: 'eleves' },
);

const UserSchema = new mongoose.Schema(
  {
    email: { type: String, unique: true },
    passwordHash: String,
    roles: [String],
    ecoleId: String,
    nom: String,
    prenom: String,
    mfaSecret: { type: String, default: null },
    telephone: String,
    smsOptIn: { type: Boolean, default: true },
    scopeIepp: { type: String, default: null },
    scopeRegion: { type: String, default: null },
  },
  { timestamps: true, collection: 'users' },
);

const EvaluationSchema = new mongoose.Schema(
  {
    ecoleId: mongoose.Schema.Types.ObjectId,
    eleveId: mongoose.Schema.Types.ObjectId,
    sectionId: mongoose.Schema.Types.ObjectId,
    matiere: String,
    type: String,
    note: Number,
    bareme: { type: Number, default: 20 },
    coefficient: { type: Number, default: 1 },
    trimestre: String,
    anneeScol: String,
    dateEval: Date,
    commentaire: String,
    saisiPar: mongoose.Schema.Types.ObjectId,
  },
  { timestamps: true, collection: 'evaluations' },
);

const FraisSchema = new mongoose.Schema(
  {
    ecoleId: mongoose.Schema.Types.ObjectId,
    eleveId: mongoose.Schema.Types.ObjectId,
    libelle: String,
    type: String,
    montantDu: Number,
    montantPaye: { type: Number, default: 0 },
    statut: { type: String, default: 'IMPAYE' },
    anneeScol: String,
    dateEcheance: Date,
  },
  { timestamps: true, collection: 'frais' },
);

const PaiementSchema = new mongoose.Schema(
  {
    ecoleId: mongoose.Schema.Types.ObjectId,
    fraisId: mongoose.Schema.Types.ObjectId,
    eleveId: mongoose.Schema.Types.ObjectId,
    montant: Number,
    modePaiement: String,
    reference: String,
    saisiPar: String,
    numeroRecu: { type: String, unique: true },
    date: Date,
  },
  {
    timestamps: { createdAt: 'date', updatedAt: false },
    collection: 'paiements',
  },
);

const DrenaSchema = new mongoose.Schema(
  {
    code: { type: String, unique: true },
    nom: String,
    villeSiege: String,
    territoireAdministratif: String,
    actif: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'drena' },
);

const IeppSchema = new mongoose.Schema(
  {
    code: { type: String, unique: true },
    nom: String,
    drenaId: mongoose.Schema.Types.ObjectId,
    email: String,
    source: String,
    sourceUrl: String,
    sourcePage: Number,
    sourceRow: Number,
    niveauValidation: String,
    sourceDuplicateIndex: Number,
    actif: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'iepp' },
);

const FacilitySchema = new mongoose.Schema(
  {
    ecoleId: mongoose.Schema.Types.ObjectId,
    nom: String,
    type: String,
    superficie: Number,
    capacite: Number,
    etat: String,
    equipements: [String],
    actif: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'facilities' },
);

const TeacherProfileSchema = new mongoose.Schema(
  {
    ecoleId: mongoose.Schema.Types.ObjectId,
    enseignantId: { type: mongoose.Schema.Types.ObjectId, unique: true },
    statutEmploi: String,
    diplomes: { type: Array, default: [] },
    specialisation: String,
    anneeExperience: Number,
    dateEmbauche: Date,
    diplomePrincipal: String,
  },
  { timestamps: true, collection: 'teacher_profiles' },
);

const PresenceSchema = new mongoose.Schema(
  {
    ecoleId: mongoose.Schema.Types.ObjectId,
    eleveId: mongoose.Schema.Types.ObjectId,
    sectionId: mongoose.Schema.Types.ObjectId,
    date: Date,
    session: String,
    statut: String,
    note: String,
    saisiPar: String,
  },
  { timestamps: true, collection: 'presences' },
);

const AcquisSchema = new mongoose.Schema(
  {
    ecoleId: mongoose.Schema.Types.ObjectId,
    eleveId: mongoose.Schema.Types.ObjectId,
    competence: String,
    domaine: String,
    niveau: String,
    commentaire: String,
    saisiPar: String,
    periode: String,
  },
  { timestamps: true, collection: 'acquis' },
);

const School = mongoose.model('SeedSchool', SchoolSchema);
const Section = mongoose.model('SeedSection', SectionSchema);
const Eleve = mongoose.model('SeedEleve', EleveSchema);
const User = mongoose.model('SeedUser', UserSchema);
const Evaluation = mongoose.model('SeedEvaluation', EvaluationSchema);
const Frais = mongoose.model('SeedFrais', FraisSchema);
const Paiement = mongoose.model('SeedPaiement', PaiementSchema);
const Drena = mongoose.model('SeedDrena', DrenaSchema);
const Iepp = mongoose.model('SeedIepp', IeppSchema);
const Facility = mongoose.model('SeedFacility', FacilitySchema);
const TeacherProfile = mongoose.model(
  'SeedTeacherProfile',
  TeacherProfileSchema,
);
const Presence = mongoose.model('SeedPresence', PresenceSchema);
const Acquis = mongoose.model('SeedAcquis', AcquisSchema);

// ═════════════════════════════════════════════════════════════════════════════
//  Helpers
// ═════════════════════════════════════════════════════════════════════════════

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}
function range(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
function pickWeighted<T extends { poids: number }>(arr: T[]): T {
  const total = arr.reduce((s, x) => s + x.poids, 0);
  let r = Math.random() * total;
  for (const x of arr) {
    r -= x.poids;
    if (r <= 0) return x;
  }
  return arr[arr.length - 1];
}
/** Box-Muller pour générer des notes plausibles (queue bien dessinée). */
function gaussian(mean: number, std: number): number {
  const u = Math.random() || 0.0001;
  const v = Math.random() || 0.0001;
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) * std + mean;
}
function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function geolocalisationPour(region: string): {
  latitude: number;
  longitude: number;
  statutGeolocalisation: string;
  sourceGeolocalisation: string;
} {
  const centre = DRENA_COORDS[region];
  return {
    latitude: Number((centre.lat + (Math.random() - 0.5) * 0.12).toFixed(6)),
    longitude: Number((centre.lng + (Math.random() - 0.5) * 0.12).toFixed(6)),
    statutGeolocalisation: 'validee',
    sourceGeolocalisation: 'seed_demo_mena',
  };
}

function niveauxPourType(type: string): string[] {
  if (type === 'maternelle') return NIVEAUX_MATERNELLE;
  if (type === 'primaire') return NIVEAUX_PRIMAIRE;
  if (type === 'college') return NIVEAUX_COLLEGE;
  if (type === 'lycee') return NIVEAUX_LYCEE;
  // mixte : préscolaire + primaire dans 60% des cas, sinon mix collège+lycée
  return Math.random() < 0.6
    ? [...NIVEAUX_MATERNELLE.slice(2), ...NIVEAUX_PRIMAIRE]
    : [...NIVEAUX_COLLEGE, ...NIVEAUX_LYCEE.slice(0, 2)];
}

function matieresPourNiveau(niveau: string): typeof MATIERES_PRIMAIRE {
  if (NIVEAUX_PRIMAIRE.includes(niveau)) return MATIERES_PRIMAIRE;
  if (NIVEAUX_COLLEGE.includes(niveau)) return MATIERES_COLLEGE;
  if (NIVEAUX_LYCEE.includes(niveau)) return MATIERES_LYCEE;
  return MATIERES_PRIMAIRE;
}

function dateNaissancePourNiveau(niveau: string): Date {
  // Calage approximatif sur les âges typiques CI
  const ageMap: Record<string, number> = {
    TPS: 3,
    PS: 4,
    MS: 5,
    GS: 6,
    CP1: 7,
    CP2: 8,
    CE1: 9,
    CE2: 10,
    CM1: 11,
    CM2: 12,
    '6e': 13,
    '5e': 14,
    '4e': 15,
    '3e': 16,
    '2nde': 17,
    '1ere': 18,
    Tle: 19,
  };
  const age = ageMap[niveau] ?? 10;
  const annee = new Date().getFullYear() - age;
  const mois = range(1, 12);
  const jour = range(1, 28);
  return new Date(
    `${annee}-${String(mois).padStart(2, '0')}-${String(jour).padStart(2, '0')}`,
  );
}

function recentSchoolDates(count: number): Date[] {
  const dates: Date[] = [];
  const cursor = new Date();
  cursor.setHours(0, 0, 0, 0);
  while (dates.length < count) {
    const day = cursor.getDay();
    if (day !== 0 && day !== 6) dates.push(new Date(cursor));
    cursor.setDate(cursor.getDate() - 1);
  }
  return dates.reverse();
}

function statutPresence(): string {
  const r = Math.random();
  if (r < 0.82) return 'present';
  if (r < 0.9) return 'cantine';
  if (r < 0.96) return 'absent';
  return 'justifie';
}

function niveauAcquis(): string {
  const r = Math.random();
  if (r < 0.58) return 'acquis';
  if (r < 0.86) return 'en_cours';
  return 'non_evalue';
}

function etatLocal(): string {
  const r = Math.random();
  if (r < 0.68) return 'bon';
  if (r < 0.9) return 'acceptable';
  return 'degrade';
}

/**
 * DRENA proches des frontières Nord / Est — zones
 * où la part d'élèves déplacés internes et réfugiés est sensiblement
 * plus élevée. Sert à donner une distribution réaliste à la démo.
 */
const REGIONS_FRONTALIERES = new Set(['Korhogo', 'Bondoukou', 'Man']);

/**
 * Génère des marqueurs d'inclusion / vulnérabilité réalistes pour un
 * élève, avec un biais régional sur le déplacement. Distributions
 * calées sur les ordres de grandeur du système éducatif ivoirien.
 */
function genererVulnerabilite(region: string): Record<string, unknown> {
  const frontaliere = REGIONS_FRONTALIERES.has(region);
  const r = Math.random;

  // Handicap ~2,5 % des élèves
  const situationHandicap = r() < 0.025;
  let typeHandicap: string | null = null;
  let amenagementRequis = false;
  if (situationHandicap) {
    typeHandicap = pick([
      'moteur',
      'moteur',
      'moteur',
      'visuel',
      'visuel',
      'auditif',
      'auditif',
      'intellectuel',
      'intellectuel',
      'langage',
      'multiple',
      'autre',
    ]);
    amenagementRequis = r() < 0.6;
  }

  // Orphelins ~9 % (dont ~2 % orphelins totaux)
  const o = r();
  const orphelin = o < 0.02 ? 'total' : o < 0.09 ? 'partiel' : 'non';

  // Déplacement — fortement biaisé vers les régions frontalières
  const deplaceInterne = r() < (frontaliere ? 0.06 : 0.006);
  const enfantRefugie = r() < (frontaliere ? 0.025 : 0.003);

  // Risque de décrochage ~8 %
  const d = r();
  const risqueDecrochage =
    d < 0.025 ? 'eleve' : d < 0.08 ? 'surveille' : 'aucun';

  // Prise en charge sociale — corrélée à la vulnérabilité globale
  const vulnerable =
    situationHandicap || orphelin !== 'non' || deplaceInterne || enfantRefugie;
  const priseEnChargeSociale = r() < (vulnerable ? 0.45 : 0.08);

  return {
    situationHandicap,
    typeHandicap,
    amenagementRequis,
    orphelin,
    deplaceInterne,
    enfantRefugie,
    risqueDecrochage,
    priseEnChargeSociale,
    observations: null,
    miseAJour: new Date(),
  };
}

function nomEcole(type: string, ville: string, idx: number): string {
  const prefixesPrive = [
    'Groupe Scolaire',
    'Institut',
    'Cours',
    'École Internationale',
    'Lycée Pilote',
    'Collège Pilote',
  ];
  const prefixesConfess = [
    'Sainte-Marie',
    'Saint-Joseph',
    'Notre-Dame',
    'Cours Mahdi',
  ];
  const prefixesPublic = ['EPP', 'Lycée Moderne', 'Collège Moderne', 'CAFOP'];

  const noms = [
    'Pilote',
    'Excellence',
    'des Lagunes',
    'Houphouët-Boigny',
    'des Palmiers',
    'Bouna',
    'Treichville',
    'des Élites',
    'du Savoir',
    'Sankoré',
  ];

  const cat = Math.random();
  if (cat < 0.45) return `${pick(prefixesPrive)} ${pick(noms)} ${ville}`;
  if (cat < 0.65) return `${pick(prefixesConfess)} de ${ville}`;
  return `${pick(prefixesPublic)} ${ville} ${idx + 1}`;
}

// ═════════════════════════════════════════════════════════════════════════════
//  Seed
// ═════════════════════════════════════════════════════════════════════════════

interface Progress {
  drenas: number;
  iepps: number;
  schools: number;
  sections: number;
  eleves: number;
  users: number;
  directeurs: number;
  enseignants: number;
  teacherProfiles: number;
  facilities: number;
  presences: number;
  acquis: number;
  evaluations: number;
  frais: number;
  paiements: number;
}

async function seed(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  console.log(`Connecté à ${mongoUriPourLogs(MONGO_URI)}`);

  if (CLEAN) {
    console.log('🧹  Nettoyage des collections…');
    await Promise.all([
      mongoose.connection.db?.collection('drena').deleteMany({}),
      mongoose.connection.db?.collection('iepp').deleteMany({}),
      mongoose.connection.db?.collection('schools').deleteMany({}),
      mongoose.connection.db?.collection('sections').deleteMany({}),
      mongoose.connection.db?.collection('eleves').deleteMany({}),
      // On préserve les comptes SUPER_ADMIN (concepteur) — ils ne font pas
      // partie du jeu de démo et doivent survivre à un re-seed.
      mongoose.connection.db
        ?.collection('users')
        .deleteMany({ roles: { $ne: 'SUPER_ADMIN' } }),
      mongoose.connection.db?.collection('teacher_profiles').deleteMany({}),
      mongoose.connection.db?.collection('facilities').deleteMany({}),
      mongoose.connection.db?.collection('presences').deleteMany({}),
      mongoose.connection.db?.collection('acquis').deleteMany({}),
      mongoose.connection.db?.collection('evaluations').deleteMany({}),
      mongoose.connection.db?.collection('frais').deleteMany({}),
      mongoose.connection.db?.collection('paiements').deleteMany({}),
    ]);
  }

  const progress: Progress = {
    drenas: 0,
    iepps: 0,
    schools: 0,
    sections: 0,
    eleves: 0,
    users: 0,
    directeurs: 0,
    enseignants: 0,
    teacherProfiles: 0,
    facilities: 0,
    presences: 0,
    acquis: 0,
    evaluations: 0,
    frais: 0,
    paiements: 0,
  };

  const anneeScol = '2025-2026';
  let recuCounter = 0;
  const comptesDirection: string[] = [];

  // Référentiel territorial DRENA → IEPP, utilisé par la console institutionnelle.
  const drenaCodeToId = new Map<string, Types.ObjectId>();
  for (const ref of DRENA_OFFICIELLES) {
    const drenaId = new Types.ObjectId();
    await Drena.create({
      _id: drenaId,
      code: ref.code,
      nom: ref.nom,
      villeSiege: ref.villeSiege,
      territoireAdministratif: ref.territoireAdministratif,
      actif: true,
    });
    drenaCodeToId.set(ref.code, drenaId);
    progress.drenas++;
  }

  const ieppCodesParDrena = new Map<string, string[]>();
  for (const ref of IEPP_OFFICIELLES_DELC) {
    const drenaId = drenaCodeToId.get(ref.drenaCode);
    if (!drenaId)
      throw new Error(
        `DRENA absente du référentiel officiel : ${ref.drenaCode}`,
      );

    const ieppId = new Types.ObjectId();
    await Iepp.create({
      _id: ieppId,
      code: ref.code,
      nom: ref.nom,
      drenaId,
      email: ref.email,
      source: ref.source,
      sourceUrl: ref.sourceUrl,
      sourcePage: ref.sourcePage,
      sourceRow: ref.sourceRow,
      niveauValidation: ref.niveauValidation,
      sourceDuplicateIndex: ref.sourceDuplicateIndex,
      actif: true,
    });
    ieppCodesParDrena.set(ref.drenaCode, [
      ...(ieppCodesParDrena.get(ref.drenaCode) ?? []),
      ref.code,
    ]);
    progress.iepps++;
  }
  const ieppAbidjanPilotage = ieppCodesParDrena.get('DRENA-ABJ-1')?.[0];
  if (!ieppAbidjanPilotage)
    throw new Error(
      'Aucune IEPP DELC disponible pour le compte pilote Abidjan 1.',
    );

  // Écoles réparties sur un sous-ensemble de DRENA — distribution biaisée vers Abidjan (réaliste).
  // Bouaké 1 (index 4) densifié à 8 : porte le compte DREN démo (dren-bouake@drena.ci)
  // et héberge des anomalies de démonstration ciblées (alertes / priorités / drill-down IEPP).
  const nbEcolesParDrena = [4, 4, 3, 3, 8, 1, 2, 2, 2, 2, 2, 1, 2]; // total 36
  let ecoleGlobalIdx = 0;

  // Pour les top écoles, on veut une variance des moyennes — chaque école
  // se voit assigner un coefficient de "performance" entre 8 et 16.
  for (let d = 0; d < DEMO_DRENAS.length; d++) {
    const drena = DEMO_DRENAS[d];
    const nbEcoles = nbEcolesParDrena[d];
    const codesIeppDrena = ieppCodesParDrena.get(drena.code);
    if (!codesIeppDrena?.length) {
      throw new Error(`Aucune IEPP DELC disponible pour ${drena.code}.`);
    }

    const estDrenaDemo = drena.code === 'DRENA-BKE-1';

    for (let e = 0; e < nbEcoles; e++) {
      // Anomalies de démonstration sur la DRENA du compte DREN démo (Bouaké 1) :
      //   0 → aucun enseignant · 1 → géoloc absente · 2 → suréffectif · 3 → aucun élève actif
      const anomalie = estDrenaDemo && e < 4 ? e : null;
      const type = anomalie === 2 ? 'primaire' : pickWeighted(TYPES_ETAB).type;
      const ville = pick(drena.villes);
      const nom = nomEcole(type, ville, ecoleGlobalIdx);
      // Bouaké 1 : IEPP en round-robin → ≥3 IEPP distinctes, drill-down pleinement démontrable.
      const codeIepp = estDrenaDemo
        ? codesIeppDrena[e % codesIeppDrena.length]
        : pick(codesIeppDrena);
      ecoleGlobalIdx++;

      const ecoleId = new Types.ObjectId();
      const school = {
        _id: ecoleId,
        nom,
        ville,
        pays: 'CI',
        typeEtablissement: type,
        adminEmail: `admin${ecoleGlobalIdx}@${nom
          .toLowerCase()
          .replace(/[^a-z]/g, '')
          .slice(0, 12)}.ci`,
        statut:
          anomalie !== null
            ? 'active'
            : Math.random() < 0.85
              ? 'active'
              : Math.random() < 0.7
                ? 'trial'
                : 'suspended',
        trialEndsAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
        devise: 'XOF',
        telephone: `+225 ${range(1, 9)}${range(10, 99)} ${range(100, 999)} ${range(100, 999)}`,
        adresse: `Quartier ${pick(['Centre', 'Plateau', 'Belleville', 'Yopougon-Selmer', 'Akéikoi'])}, ${ville}`,
        ...(anomalie === 1
          ? {
              latitude: null,
              longitude: null,
              statutGeolocalisation: 'non_renseignee',
              sourceGeolocalisation: null,
            }
          : geolocalisationPour(drena.region)),
        typeGestion: pick([
          'prive_laic',
          'prive_catholique',
          'prive_protestant',
          'prive_musulman',
          'public',
        ]),
        numeroAgrement: `AG-${range(2010, 2024)}-${String(range(1, 9999)).padStart(4, '0')}`,
        codeIepp,
        regionDrena: drena.region,
        adminCompteActif: Math.random() < 0.9,
        // createdAt étalé sur les 18 derniers mois pour faire vivre la courbe d'adoption
        createdAt: new Date(
          Date.now() - range(0, 18) * 30 * 24 * 60 * 60 * 1000,
        ),
      };
      await School.create(school);
      progress.schools++;

      const pwd = await hash(DEMO_PASSWORD, 10);
      await User.create({
        _id: new Types.ObjectId(),
        email: school.adminEmail,
        passwordHash: pwd,
        roles: ['DIRECTEUR'],
        ecoleId: ecoleId.toString(),
        prenom: 'Direction',
        nom: nom.replace(
          /^(Groupe Scolaire|Institut|Cours|École Internationale|Lycée Pilote|Collège Pilote|EPP|Lycée Moderne|Collège Moderne|CAFOP)\s*/i,
          '',
        ),
        telephone: school.telephone,
        smsOptIn: true,
        mfaSecret: null,
      });
      progress.users++;
      progress.directeurs++;
      if (comptesDirection.length < 3) comptesDirection.push(school.adminEmail);

      const performance = 9 + Math.random() * 7; // moyenne base [9-16]
      const niveaux = niveauxPourType(type);

      // Sections : 1-3 par niveau
      const sectionDocs: Array<{
        _id: Types.ObjectId;
        nom: string;
        niveau: string;
      }> = [];
      for (const niveau of niveaux) {
        const nbClasses = range(1, 3);
        for (let c = 0; c < nbClasses; c++) {
          const sectionId = new Types.ObjectId();
          sectionDocs.push({
            _id: sectionId,
            nom: `${niveau}-${String.fromCharCode(65 + c)}`,
            niveau,
          });
          await Section.create({
            _id: sectionId,
            ecoleId,
            nom: `${niveau}-${String.fromCharCode(65 + c)}`,
            niveau,
            capacite: range(25, 45),
            anneeScol,
            active: true,
          });
          progress.sections++;
        }
      }

      // Inventaire des locaux — indispensable pour STATMEN et la qualité fiche école.
      const facilityBatch: Array<Record<string, unknown>> = [
        ...sectionDocs.map((section, idx) => ({
          ecoleId,
          nom: `Salle ${section.nom}`,
          type: 'salle_classe',
          superficie: range(38, 72),
          capacite: range(28, 48),
          etat: etatLocal(),
          equipements: [
            'tableau',
            idx % 2 === 0 ? 'ventilateur' : 'éclairage',
            'tables-bancs',
          ],
          actif: true,
        })),
        {
          ecoleId,
          nom: 'Bureau direction',
          type: 'bureau',
          superficie: range(16, 28),
          capacite: 4,
          etat: etatLocal(),
          equipements: ['ordinateur', 'armoire'],
          actif: true,
        },
        {
          ecoleId,
          nom: 'Cour principale',
          type: 'cour',
          superficie: range(250, 900),
          capacite: null,
          etat: etatLocal(),
          equipements: ["point d'eau"],
          actif: true,
        },
        {
          ecoleId,
          nom: 'Bloc sanitaire élèves',
          type: 'bloc_sanitaire',
          superficie: range(20, 55),
          capacite: null,
          etat: etatLocal(),
          equipements: ['lavabos'],
          actif: true,
        },
        {
          ecoleId,
          nom: 'Cantine',
          type: 'cantine',
          superficie: range(35, 120),
          capacite: range(40, 180),
          etat: etatLocal(),
          equipements: ['tables', 'réserve'],
          actif: true,
        },
      ];
      if (Math.random() < 0.55) {
        facilityBatch.push({
          ecoleId,
          nom: 'Bibliothèque',
          type: 'bibliotheque',
          superficie: range(25, 75),
          capacite: range(15, 45),
          etat: etatLocal(),
          equipements: ['rayonnages', 'coin lecture'],
          actif: true,
        });
      }
      await Facility.insertMany(facilityBatch);
      progress.facilities += facilityBatch.length;

      // Enseignants — 1 par section + 1-2 polyvalents
      const enseignantIds: Types.ObjectId[] = [];
      const nbEns =
        anomalie === 0
          ? 0
          : anomalie === 2
            ? 1
            : sectionDocs.length + range(1, 3);
      const ensDocs: Array<Record<string, unknown>> = [];
      for (let i = 0; i < nbEns; i++) {
        const ensId = new Types.ObjectId();
        enseignantIds.push(ensId);
        ensDocs.push({
          _id: ensId,
          email: `ens${i}.${ecoleGlobalIdx}@${nom
            .toLowerCase()
            .replace(/[^a-z]/g, '')
            .slice(0, 8)}.ci`,
          passwordHash: pwd,
          roles: ['ENSEIGNANT'],
          ecoleId: ecoleId.toString(),
          prenom: pick([...PRENOMS_F, ...PRENOMS_M]),
          nom: pick(NOMS),
          mfaSecret: null,
          smsOptIn: true,
        });
        progress.users++;
        progress.enseignants++;
      }
      await User.insertMany(ensDocs);

      const profileBatch = enseignantIds
        .filter(() => Math.random() < 0.9)
        .map((enseignantId) => {
          const diplomePrincipal = pick([
            'BAC',
            'BTS',
            'licence',
            'master',
            'CAFPE',
            'CEAP',
          ]);
          return {
            ecoleId,
            enseignantId,
            statutEmploi: pick(['CDI', 'CDD', 'contractuel', 'vacataire']),
            diplomes: [
              {
                niveau: diplomePrincipal,
                institution: pick([
                  'ENS Abidjan',
                  'CAFOP',
                  'Université Félix Houphouët-Boigny',
                  'Université Alassane Ouattara',
                ]),
                anneeObtention: range(2008, 2024),
                intitule:
                  diplomePrincipal === 'CAFPE' || diplomePrincipal === 'CEAP'
                    ? 'Pédagogie préscolaire et primaire'
                    : "Sciences de l'éducation",
              },
            ],
            specialisation: pick([
              'Préscolaire',
              'Primaire',
              'Mathématiques',
              'Français',
              'Sciences',
              'Vie scolaire',
            ]),
            anneeExperience: range(1, 22),
            dateEmbauche: new Date(
              range(2008, 2025),
              range(0, 8),
              range(1, 28),
            ),
            diplomePrincipal,
          };
        });
      if (profileBatch.length > 0)
        await TeacherProfile.insertMany(profileBatch);
      progress.teacherProfiles += profileBatch.length;

      // Affecte un enseignant à chaque section (sauf école sans enseignant — anomalie 0)
      if (enseignantIds.length > 0) {
        for (let i = 0; i < sectionDocs.length; i++) {
          await Section.updateOne(
            { _id: sectionDocs[i]._id },
            { $set: { enseignantId: enseignantIds[i % enseignantIds.length] } },
          );
        }
      }

      // Élèves — répartition par section + parité ~50/50 (aucun élève si anomalie 3)
      const eleveDocs: Array<{
        _id: Types.ObjectId;
        sectionId: Types.ObjectId;
        niveau: string;
      }> = [];
      for (const section of anomalie === 3 ? [] : sectionDocs) {
        const effectif = range(20, 38);
        const batch: Array<Record<string, unknown>> = [];
        for (let s = 0; s < effectif; s++) {
          const isFille = Math.random() < 0.49; // léger biais — réaliste sur certains cycles
          const eleveId = new Types.ObjectId();
          batch.push({
            _id: eleveId,
            ecoleId,
            sectionId: section._id,
            parentIds: [],
            nom: pick(NOMS),
            prenom: isFille ? pick(PRENOMS_F) : pick(PRENOMS_M),
            dateNaissance: dateNaissancePourNiveau(section.niveau),
            genre: isFille ? 'Fille' : 'Garçon',
            actif: true,
            responsablesLegaux: [],
            consentementImage: { accord: false },
            vulnerabilite: genererVulnerabilite(drena.region),
          });
          eleveDocs.push({
            _id: eleveId,
            sectionId: section._id,
            niveau: section.niveau,
          });
        }
        await Eleve.insertMany(batch);
        progress.eleves += batch.length;
      }

      // Présences récentes — alimente dashboards, STATMEN et indicateurs d'assiduité.
      const presenceDates = recentSchoolDates(7);
      const saisiParId = enseignantIds[0]?.toString() ?? ecoleId.toString();
      const presenceBatch: Array<Record<string, unknown>> = [];
      for (const eleve of eleveDocs) {
        for (const date of presenceDates) {
          const statutMatin = statutPresence();
          presenceBatch.push({
            ecoleId,
            eleveId: eleve._id,
            sectionId: eleve.sectionId,
            date,
            session: 'matin',
            statut: statutMatin,
            note:
              statutMatin === 'absent'
                ? 'Absence à vérifier par la direction'
                : null,
            saisiPar: saisiParId,
          });
          if (Math.random() < 0.55) {
            const statutApresMidi = statutPresence();
            presenceBatch.push({
              ecoleId,
              eleveId: eleve._id,
              sectionId: eleve.sectionId,
              date,
              session: 'apres_midi',
              statut: statutApresMidi,
              note: statutApresMidi === 'justifie' ? 'Justificatif reçu' : null,
              saisiPar: saisiParId,
            });
          }
        }
      }
      for (let i = 0; i < presenceBatch.length; i += 1000) {
        await Presence.insertMany(presenceBatch.slice(i, i + 1000));
      }
      progress.presences += presenceBatch.length;

      // Acquis maternelle — donne de la matière au suivi préscolaire et au STATMEN.
      const competencesMaternelle = [
        {
          domaine: 'Langage',
          competence: 'Reconnaît les lettres de son prénom',
        },
        {
          domaine: 'Mathématiques',
          competence: "Compte jusqu'à 10 avec support visuel",
        },
        {
          domaine: 'Motricité',
          competence: 'Coordonne ses gestes dans un parcours simple',
        },
        {
          domaine: 'Vivre ensemble',
          competence: 'Respecte les règles de vie de classe',
        },
      ];
      const acquisBatch: Array<Record<string, unknown>> = [];
      for (const eleve of eleveDocs.filter((e) =>
        NIVEAUX_MATERNELLE.includes(e.niveau),
      )) {
        for (const c of competencesMaternelle) {
          acquisBatch.push({
            ecoleId,
            eleveId: eleve._id,
            competence: c.competence,
            domaine: c.domaine,
            niveau: niveauAcquis(),
            commentaire: null,
            saisiPar: saisiParId,
            periode: '2025-S1',
          });
        }
      }
      for (let i = 0; i < acquisBatch.length; i += 1000) {
        await Acquis.insertMany(acquisBatch.slice(i, i + 1000));
      }
      progress.acquis += acquisBatch.length;

      // Évaluations — uniquement pour primaire/collège/lycée
      const eleveEvaluables = eleveDocs.filter(
        (e) => !NIVEAUX_MATERNELLE.includes(e.niveau),
      );
      const evalBatch: Array<Record<string, unknown>> = [];
      for (const eleve of eleveEvaluables) {
        const matieres = matieresPourNiveau(eleve.niveau);
        // 2 trimestres T1 + T2 (laisse T3 vide pour l'effet "année en cours")
        for (const trimestre of ['T1', 'T2']) {
          for (const m of matieres) {
            // Note centrée sur la performance de l'école, écart-type 2
            const note = clamp(gaussian(performance, 2.3), 0, 20);
            evalBatch.push({
              ecoleId,
              eleveId: eleve._id,
              sectionId: eleve.sectionId,
              matiere: m.libelle,
              type: 'devoir',
              note: Math.round(note * 100) / 100,
              bareme: 20,
              coefficient: m.coef,
              trimestre,
              anneeScol,
              dateEval: new Date(
                2025,
                trimestre === 'T1' ? 10 : 1,
                range(1, 28),
              ),
              saisiPar: enseignantIds[0] ?? ecoleId,
              commentaire: null,
            });
          }
        }
      }
      // Bulk insert pour la perf
      if (evalBatch.length > 0) {
        for (let i = 0; i < evalBatch.length; i += 500) {
          await Evaluation.insertMany(evalBatch.slice(i, i + 500));
        }
        progress.evaluations += evalBatch.length;
      }

      // Frais : 1-3 par élève, 60-90% au moins partiellement payés
      const fraisBatch: Array<Record<string, unknown>> = [];
      const paiementBatch: Array<Record<string, unknown>> = [];
      const tauxRecouvrementEcole = 0.55 + Math.random() * 0.35; // école entre 55 et 90%

      for (const eleve of eleveDocs) {
        const nbFrais = range(1, 3);
        const montantUnit = pick([20_000, 25_000, 30_000, 50_000, 75_000]);
        for (let f = 0; f < nbFrais; f++) {
          const fraisId = new Types.ObjectId();
          const montantDu = montantUnit;
          const paye = Math.random() < tauxRecouvrementEcole;
          const paiementPartiel = paye && Math.random() < 0.2;
          const montantPaye = paye
            ? paiementPartiel
              ? Math.floor(montantDu * 0.5)
              : montantDu
            : 0;
          const statut =
            montantPaye === 0
              ? 'IMPAYE'
              : montantPaye < montantDu
                ? 'PARTIEL'
                : 'SOLDE';

          fraisBatch.push({
            _id: fraisId,
            ecoleId,
            eleveId: eleve._id,
            libelle: pick([
              'Inscription',
              'Mensualité Octobre',
              'Mensualité Novembre',
              'Mensualité Décembre',
              'Cantine',
              'Sortie scolaire',
            ]),
            type: pick(['INSCRIPTION', 'MENSUALITE', 'CANTINE', 'SORTIE']),
            montantDu,
            montantPaye,
            statut,
            anneeScol,
            dateEcheance: new Date(2025, range(8, 11), range(1, 28)),
          });
          progress.frais++;

          if (paye) {
            recuCounter++;
            const isMobileMoney = Math.random() < 0.45;
            paiementBatch.push({
              ecoleId,
              fraisId,
              eleveId: eleve._id,
              montant: montantPaye,
              modePaiement: isMobileMoney
                ? 'MOBILE_MONEY'
                : pick(['ESPECES', 'ESPECES', 'CHEQUE']),
              reference: isMobileMoney
                ? `DON-${Date.now()}-${recuCounter}`
                : null,
              saisiPar: saisiParId,
              numeroRecu: `REC-2025-${String(recuCounter).padStart(6, '0')}`,
              date: new Date(2025, range(8, 11), range(1, 28)),
            });
            progress.paiements++;
          }
        }
      }
      for (let i = 0; i < fraisBatch.length; i += 500)
        await Frais.insertMany(fraisBatch.slice(i, i + 500));
      for (let i = 0; i < paiementBatch.length; i += 500)
        await Paiement.insertMany(paiementBatch.slice(i, i + 500));

      console.log(
        `  ✓ [${ecoleGlobalIdx}/30] ${nom} — ${eleveDocs.length} élèves, ${enseignantIds.length} ens., perf ≈ ${performance.toFixed(1)}/20`,
      );
    }
  }

  // ── Compte démo ministre ────────────────────────────────────────────────
  const pwdAdmin = await hash(ADMIN_PASSWORD, 10);
  await User.deleteMany({
    email: {
      $in: ['ministre@mena.ci', 'dren-bouake@drena.ci', 'iepp-abidjan@iepp.ci'],
    },
  });
  await User.insertMany([
    {
      email: 'ministre@mena.ci',
      passwordHash: pwdAdmin,
      roles: ['SUPERVISEUR_MENA'],
      ecoleId: 'mena-national',
      prenom: 'Cabinet',
      nom: 'Ministériel',
      telephone: '+225 27 20 21 00 00',
      smsOptIn: false,
      mfaSecret: null,
      scopeIepp: null,
      scopeRegion: null,
    },
    {
      email: 'dren-bouake@drena.ci',
      passwordHash: pwdAdmin,
      roles: ['SUPERVISEUR_DRENA'],
      ecoleId: 'drena-bouake-1',
      prenom: 'Direction',
      nom: 'Régionale',
      smsOptIn: false,
      mfaSecret: null,
      scopeRegion: 'Bouaké 1',
    },
    {
      email: 'iepp-abidjan@iepp.ci',
      passwordHash: pwdAdmin,
      roles: ['SUPERVISEUR_IEPP'],
      ecoleId: ieppAbidjanPilotage.toLowerCase(),
      prenom: 'Inspection',
      nom: 'Préscolaire-Primaire',
      smsOptIn: false,
      mfaSecret: null,
      scopeIepp: ieppAbidjanPilotage,
    },
  ]);
  progress.users += 3;

  console.log(
    '\n════════════════════════════════════════════════════════════════',
  );
  console.log('✅  Seed démo MENA-CI terminé');
  console.log(
    '════════════════════════════════════════════════════════════════',
  );
  console.log(`   DRENA        : ${progress.drenas}`);
  console.log(`   IEPP         : ${progress.iepps}`);
  console.log(
    `   Source IEPP  : ${IEPP_DELC_SOURCE.organisme} (${IEPP_DELC_SOURCE.lignesPublieesExtraites} lignes extraites)`,
  );
  console.log(`   Écoles       : ${progress.schools}`);
  console.log(`   Sections     : ${progress.sections}`);
  console.log(
    `   Locaux       : ${progress.facilities.toLocaleString('fr-FR')}`,
  );
  console.log(`   Élèves       : ${progress.eleves.toLocaleString('fr-FR')}`);
  console.log(`   Directeurs   : ${progress.directeurs}`);
  console.log(`   Enseignants  : ${progress.enseignants}`);
  console.log(`   Profils ens. : ${progress.teacherProfiles}`);
  console.log(
    `   Présences    : ${progress.presences.toLocaleString('fr-FR')}`,
  );
  console.log(`   Acquis       : ${progress.acquis.toLocaleString('fr-FR')}`);
  console.log(
    `   Évaluations  : ${progress.evaluations.toLocaleString('fr-FR')}`,
  );
  console.log(`   Frais        : ${progress.frais.toLocaleString('fr-FR')}`);
  console.log(
    `   Paiements    : ${progress.paiements.toLocaleString('fr-FR')}`,
  );
  console.log(
    '\n🔐  Comptes institutionnels (mot de passe : défini via ADMIN_SEED_PASSWORD) :',
  );
  console.log('   ▸ ministre@mena.ci         — vue Pilotage National');
  console.log('   ▸ dren-bouake@drena.ci     — vue Pilotage DRENA Bouaké 1');
  console.log(
    `   ▸ iepp-abidjan@iepp.ci     — vue Pilotage ${ieppAbidjanPilotage}`,
  );
  console.log(
    '\n🔐  Comptes direction école (mot de passe : défini via DEMO_SEED_PASSWORD) :',
  );
  for (const email of comptesDirection) console.log(`   ▸ ${email}`);

  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error('❌  Seed échoué :', err);
  void mongoose.disconnect();
  process.exit(1);
});
