/**
 * Seed HILLS VIEW INTERNATIONAL SCHOOL (HVIS) — école + démo complète.
 *
 * Sources publiques vérifiées le 2026-07-09 :
 * - https://www.hills-view.com/
 * - https://www.hills-view.com/index.php/about-us/our-mission-vision
 *
 * Données officielles reprises : nom, adresse 19 BP 241 Palmeraie Abidjan,
 * contacts, site, école internationale anglophone, curriculum England/Cambridge,
 * Early Years / Primary / Secondary / ESL, mission et vision.
 *
 * Aucun nom de directeur/directrice n'est publié de manière fiable sur le site :
 * le compte direction ci-dessous est volontairement non nominatif.
 *
 * Usage :
 *   npm run seed:hills-view-demo -- [--dry-run] [--par-classe=10] [--semaines=8]
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose, { Types } from 'mongoose';
import { hash } from 'bcryptjs';
import * as crypto from 'crypto';
import { requireSeedPassword } from './lib/seed-credentials';

if (process.env.NODE_ENV === 'production') {
  console.error('Refus d execution: NODE_ENV=production.');
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const ECOLE_ID = '686f0000000000000000a115';
const ANNEE_SCOL = '2026-2027';
const MARKER = 'hills-view-demo';
// SEC-FIX : mot de passe lu depuis l'environnement (jamais versionné).
const DEMO_PASSWORD = requireSeedPassword('DEMO_SEED_PASSWORD');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const parClasse = Number(
  args.find((a) => a.startsWith('--par-classe='))?.split('=')[1] ?? 10,
);
const nbSemaines = Number(
  args.find((a) => a.startsWith('--semaines='))?.split('=')[1] ?? 8,
);

const loose = (name: string, collection: string) =>
  mongoose.model(name, new mongoose.Schema({}, { collection, strict: false }));
type LeanDoc = Record<string, any> & { _id: Types.ObjectId };

let seed = 20260709;
const rand = () =>
  (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const pick = <T>(arr: T[]): T => arr[Math.floor(rand() * arr.length)];
const round1 = (n: number) => Math.round(n * 10) / 10;

const PRENOMS_G = [
  'Ethan',
  'Noah',
  'Liam',
  'Joshua',
  'David',
  'Samuel',
  'Yanis',
  'Adam',
  'Ibrahim',
  'Nathan',
  'Ryan',
  'Elijah',
];
const PRENOMS_F = [
  'Emma',
  'Olivia',
  'Ava',
  'Sarah',
  'Maya',
  'Aisha',
  'Naomi',
  'Leah',
  'Grace',
  'Zoe',
  'Chloe',
  'Ines',
];
const NOMS = [
  'Kone',
  'Kouame',
  'Traore',
  'Mensah',
  'Johnson',
  'Barry',
  'Diop',
  'Coulibaly',
  'Nguessan',
  'Brown',
  'Toure',
  'Smith',
];
const TEACHERS = [
  ['Direction', 'HVIS', 'direction', ['Leadership', 'Admissions']],
  ['Sarah', 'Mensah', 'early.years', ['Early Years', 'Phonics']],
  ['Michael', 'Johnson', 'primary', ['English', 'Mathematics']],
  ['Awa', 'Kone', 'esl', ['ESL', 'French']],
  ['Daniel', 'Brown', 'science', ['Science', 'ICT']],
  ['Grace', 'Amani', 'secondary', ['History', 'Global Perspectives']],
];

const SECTIONS = [
  {
    nom: 'Early Years - Nursery',
    niveau: 'PS',
    cycle: 'early_years',
    capacite: 18,
  },
  { nom: 'Reception', niveau: 'GS', cycle: 'early_years', capacite: 20 },
  { nom: 'Year 1', niveau: 'CP1', cycle: 'primary', capacite: 24 },
  { nom: 'Year 3', niveau: 'CE2', cycle: 'primary', capacite: 24 },
  { nom: 'Year 5', niveau: 'CM2', cycle: 'primary', capacite: 24 },
  { nom: 'Year 7', niveau: '6e', cycle: 'secondary', capacite: 26 },
  { nom: 'Year 9', niveau: '4e', cycle: 'secondary', capacite: 26 },
  { nom: 'Year 11', niveau: '2nde', cycle: 'secondary', capacite: 24 },
];

const AGE_PAR_NIVEAU: Record<string, number> = {
  PS: 4,
  GS: 6,
  CP1: 7,
  CE2: 10,
  CM2: 12,
  '6e': 13,
  '4e': 15,
  '2nde': 17,
};
const MATIERES: Record<string, string[]> = {
  early_years: [
    'Phonics',
    'Numeracy',
    'Creative Arts',
    'Personal Social Development',
  ],
  primary: ['English', 'Mathematics', 'Science', 'French', 'ICT'],
  secondary: [
    'English',
    'Mathematics',
    'Science',
    'Global Perspectives',
    'ICT',
    'French',
  ],
};
const COMPETENCES = [
  {
    domaine: 'Communication',
    c: 'Understands classroom instructions in English',
  },
  { domaine: 'Literacy', c: 'Reads and discusses an age-appropriate text' },
  {
    domaine: 'Numeracy',
    c: 'Solves problems using manipulatives or written methods',
  },
  { domaine: 'Community', c: 'Collaborates respectfully with peers' },
  { domaine: 'Confidence', c: 'Presents work clearly to the class' },
];
const MENUS = [
  {
    plat: 'Jollof rice',
    acc: 'Grilled chicken',
    dessert: 'Pineapple',
    score: 84,
    allergenes: [],
  },
  {
    plat: 'Attieke',
    acc: 'Tuna and vegetables',
    dessert: 'Orange',
    score: 80,
    allergenes: ['fish'],
  },
  {
    plat: 'Vegetable pasta',
    acc: 'Fruit yogurt',
    dessert: 'Banana',
    score: 78,
    allergenes: ['gluten', 'milk'],
  },
  {
    plat: 'Rice and peanut sauce',
    acc: 'Boiled egg',
    dessert: 'Papaya',
    score: 82,
    allergenes: ['peanut', 'egg'],
  },
  {
    plat: 'Chicken sandwich',
    acc: 'Carrot salad',
    dessert: 'Apple',
    score: 76,
    allergenes: ['gluten'],
  },
];
const HEALTH_CASES = [
  {
    allergies: 'Peanut allergy - avoid peanut sauce and nut snacks',
    pathologies: 'Asthma, intermittent symptoms during sport',
    traitements:
      'Inhaler available at school office; call parents if symptoms persist',
    medecinContact: 'Dr Mensah, Cocody Clinic, +225 07 22 33 44 55',
  },
  {
    allergies: 'Milk intolerance - avoid dairy dessert',
    pathologies: 'Lactose intolerance',
    traitements: 'Dairy-free meal option and hydration monitoring',
    medecinContact: 'Dr Kone, Palmeraie Medical Center, +225 05 44 55 66 77',
  },
  {
    allergies: 'Dust and pollen sensitivity',
    pathologies: 'Allergic rhinitis',
    traitements: 'Notify family if repeated sneezing or breathing discomfort',
    medecinContact:
      'Dr Brown, International Medical Office, +225 07 66 77 88 99',
  },
  {
    allergies: 'Egg allergy - avoid egg-based snacks',
    pathologies: 'Food allergy with PAI protocol',
    traitements:
      'No medication without family validation; emergency contact in file',
    medecinContact: 'Dr Traore, Riviera Clinic, +225 01 23 45 67 89',
  },
];
const FEE_PLAN = [
  {
    libelle: 'Annual registration',
    type: 'INSCRIPTION',
    montantDu: 180000,
    dateEcheance: '2026-09-15',
  },
  {
    libelle: 'Tuition - Term 1',
    type: 'MENSUALITE',
    montantDu: 420000,
    dateEcheance: '2026-10-05',
  },
  {
    libelle: 'Tuition - Term 2',
    type: 'MENSUALITE',
    montantDu: 420000,
    dateEcheance: '2027-01-05',
  },
  {
    libelle: 'Tuition - Term 3',
    type: 'MENSUALITE',
    montantDu: 420000,
    dateEcheance: '2027-04-05',
  },
  {
    libelle: 'Books and Cambridge resources',
    type: 'MATERIEL',
    montantDu: 95000,
    dateEcheance: '2026-09-30',
  },
  {
    libelle: 'School trip and activities',
    type: 'SORTIE',
    montantDu: 45000,
    dateEcheance: '2027-02-15',
  },
];
const CANTINE_FEE_PLAN = [
  {
    libelle: 'Lunch programme - Term 1',
    type: 'CANTINE',
    montantDu: 95000,
    dateEcheance: '2026-10-10',
  },
  {
    libelle: 'Lunch programme - Term 2',
    type: 'CANTINE',
    montantDu: 95000,
    dateEcheance: '2027-01-10',
  },
  {
    libelle: 'Lunch programme - Term 3',
    type: 'CANTINE',
    montantDu: 95000,
    dateEcheance: '2027-04-10',
  },
];
const AUTHORIZED_RELATIONS = [
  'aunt',
  'uncle',
  'grandmother',
  'grandfather',
  'driver',
  'nanny',
];
const AUTHORIZED_FIRSTNAMES = [
  'Mariam',
  'Rebecca',
  'Nadia',
  'Akissi',
  'Joseph',
  'Patrick',
  'Emmanuel',
  'Serge',
];

function slugify(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/gi, '.')
    .toLowerCase()
    .replace(/^\.|\.$/g, '');
}

function birthDate(niveau: string): Date {
  const year = 2026 - (AGE_PAR_NIVEAU[niveau] ?? 8);
  return new Date(
    Date.UTC(year, Math.floor(rand() * 12), 1 + Math.floor(rand() * 27)),
  );
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const atMidnight = (day: string) => new Date(`${day}T00:00:00.000Z`);
const atHour = (day: string, h: number) =>
  new Date(`${day}T${String(h).padStart(2, '0')}:00:00.000Z`);
const isWeekend = (day: string) =>
  [0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay());

function schoolDays(): string[] {
  const days: string[] = [];
  const end = new Date();
  const cur = new Date(end);
  cur.setUTCDate(cur.getUTCDate() - nbSemaines * 7);
  while (cur <= end) {
    const d = iso(cur);
    if (!isWeekend(d)) days.push(d);
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return days;
}

function encrypt(value: string): string | null {
  const raw = process.env.ENCRYPTION_KEY;
  if (!raw || !/^[0-9a-fA-F]{64}$/.test(raw)) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(
    'aes-256-gcm',
    Buffer.from(raw, 'hex'),
    iv,
    { authTagLength: 16 },
  );
  const enc = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [
    iv.toString('hex'),
    cipher.getAuthTag().toString('hex'),
    enc.toString('hex'),
  ].join(':');
}

function encryptedHealth(caseIndex: number): Record<string, unknown> | null {
  const health = HEALTH_CASES[caseIndex % HEALTH_CASES.length];
  const encrypted = {
    allergies: encrypt(health.allergies),
    pathologies: encrypt(health.pathologies),
    traitements: encrypt(health.traitements),
    medecinContact: encrypt(health.medecinContact),
    updatedAt: new Date(),
  };
  return Object.values(encrypted).some((value) => value === null)
    ? null
    : encrypted;
}

function paymentRate(eleveIndex: number, feeIndex: number): number {
  const pattern = (eleveIndex + feeIndex) % 10;
  if (pattern <= 5) return 1;
  if (pattern <= 7) return 0.5;
  if (pattern === 8) return 0.25;
  return 0;
}

function phone(): string {
  return `+225 07 ${10 + Math.floor(rand() * 89)} ${10 + Math.floor(rand() * 89)} ${1000 + Math.floor(rand() * 8999)}`;
}

async function insertChunks(
  model: mongoose.Model<any>,
  docs: any[],
): Promise<void> {
  for (let i = 0; i < docs.length; i += 500) {
    await model.insertMany(docs.slice(i, i + 500), { ordered: false });
  }
}

async function bulkChunks(
  model: mongoose.Model<any>,
  ops: any[],
): Promise<void> {
  for (let i = 0; i < ops.length; i += 1000) {
    await model.bulkWrite(ops.slice(i, i + 1000), { ordered: false });
  }
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  const ecoleObjId = new Types.ObjectId(ECOLE_ID);
  const School = loose('HillsSchool', 'schools');
  const Section = loose('HillsSection', 'sections');
  const Eleve = loose('HillsEleve', 'eleves');
  const User = loose('HillsUser', 'users');
  const Presence = loose('HillsPresence', 'presences');
  const Vq = loose('HillsVq', 'vie_quotidienne');
  const CantineMenu = loose('HillsMenu', 'cantine_menus');
  const Evaluation = loose('HillsEval', 'evaluations');
  const Acquis = loose('HillsAcquis', 'acquis');
  const Message = loose('HillsMessage', 'messages');
  const Facility = loose('HillsFacility', 'facilities');
  const Event = loose('HillsEvent', 'evenements');
  const Frais = loose('HillsFrais', 'frais');
  const Paiement = loose('HillsPaiement', 'paiements');

  const passwordHash = await hash(DEMO_PASSWORD, 10);
  const teacherIds = TEACHERS.map(() => new Types.ObjectId());
  let healthWarned = false;
  let healthCount = 0;

  const schoolDoc = {
    _id: ecoleObjId,
    nom: 'Hills View International School',
    slug: 'hills-view-international-school',
    ville: 'Abidjan',
    pays: 'CI',
    typeEtablissement: 'mixte',
    adminEmail: 'direction@hills-view.demo',
    statut: 'active',
    trialEndsAt: new Date('2027-12-31T23:59:59.000Z'),
    devise: 'XOF',
    telephone: '+225 07 57 83 93 74 / +225 07 79 14 19 46',
    adresse: '19 BP 241, Palmeraie, Abidjan, Cote d Ivoire',
    emailEtablissement: 'info@hills-view.com',
    siteWeb: 'https://www.hills-view.com',
    typeGestion: 'prive_laic',
    regime: 'demi_pension',
    regionDrena: 'Abidjan',
    departement: 'Abidjan',
    commune: 'Cocody',
    quartier: 'Palmeraie',
    zoneImplantation: 'urbaine',
    directeurNom: 'Direction HVIS',
    directeurTelephone: '+225 07 57 83 93 74',
    directeurEmail: 'direction@hills-view.demo',
    adminCompteActif: true,
    logoMinioPath: null,
    loginMarketingMinioPath: null,
    sourceDemo: MARKER,
    metadataDemo: {
      curriculum: 'National Curriculum of England, Cambridge pathway target',
      programmes: ['Early Years', 'Primary', 'Secondary', 'ESL'],
      mission:
        'Quality international English education with care, discipline, respect, tolerance and trust.',
    },
  };

  const sectionDocs = SECTIONS.map((section, i) => ({
    _id: new Types.ObjectId(),
    ecoleId: ecoleObjId,
    nom: section.nom,
    niveau: section.niveau,
    capacite: section.capacite,
    anneeScol: ANNEE_SCOL,
    enseignantId: teacherIds[(i % (teacherIds.length - 1)) + 1],
    active: true,
    cycleInternational: section.cycle,
    sourceDemo: MARKER,
  }));

  const userDocs: LeanDoc[] = TEACHERS.map(
    ([prenom, nom, key, matieres], i) => ({
      _id: teacherIds[i],
      email: i === 0 ? 'direction@hills-view.demo' : `${key}@hills-view.demo`,
      passwordHash,
      roles: i === 0 ? ['ADMIN', 'DIRECTEUR'] : ['ENSEIGNANT'],
      ecoleId: ECOLE_ID,
      nom,
      prenom,
      matieres,
      isDemo: true,
      sourceDemo: MARKER,
    }),
  );

  const eleveDocs: LeanDoc[] = [];
  const parentDocs: LeanDoc[] = [];
  for (const section of sectionDocs) {
    for (let i = 0; i < parClasse; i++) {
      const genreF = rand() > 0.5;
      const prenom = pick(genreF ? PRENOMS_F : PRENOMS_G);
      const nom = pick(NOMS);
      const eleveId = new Types.ObjectId();
      const parentId = new Types.ObjectId();
      const parentPrenom = pick(rand() > 0.5 ? PRENOMS_F : PRENOMS_G);
      const authorizedCount = 2 + (rand() > 0.65 ? 1 : 0);
      const personnesAutorisees = Array.from(
        { length: authorizedCount },
        () => ({
          _id: new Types.ObjectId(),
          prenom: pick(AUTHORIZED_FIRSTNAMES),
          nom: rand() > 0.35 ? nom : pick(NOMS),
          telephone: phone(),
          lienAvecEnfant: pick(AUTHORIZED_RELATIONS),
          photoMinioPath: null,
        }),
      );
      parentDocs.push({
        _id: parentId,
        email: `parent.${slugify(prenom)}.${slugify(nom)}.${String(eleveId).slice(-5)}@hills-view.demo`,
        passwordHash,
        roles: ['PARENT'],
        ecoleId: ECOLE_ID,
        nom,
        prenom: parentPrenom,
        isDemo: true,
        sourceDemo: MARKER,
      });
      eleveDocs.push({
        _id: eleveId,
        ecoleId: ecoleObjId,
        prenom,
        nom,
        dateNaissance: birthDate(String(section.niveau)),
        genre: genreF ? 'Fille' : 'Garcon',
        sectionId: section._id,
        actif: true,
        inscritCantine: rand() > 0.2,
        nationalite: pick(['CI', 'GH', 'NG', 'LB', 'FR', 'US']),
        langues: ['English', rand() > 0.45 ? 'French' : 'ESL support'],
        parentIds: [parentId],
        responsablesLegaux: [
          {
            lien: rand() > 0.5 ? 'mere' : 'pere',
            nom,
            prenom: parentPrenom,
            telephone: phone(),
            estContactPrincipal: true,
          },
        ],
        personnesAutorisees,
        sante: (() => {
          const index = eleveDocs.length;
          if (index % 7 !== 0) return null;
          const sante = encryptedHealth(index);
          if (!sante) {
            healthWarned = true;
            return null;
          }
          healthCount += 1;
          return sante;
        })(),
        vulnerabilite: {
          situationHandicap: false,
          typeHandicap: null,
          amenagementRequis: eleveDocs.length % 7 === 0,
          orphelin: 'non',
          deplaceInterne: false,
          enfantRefugie: false,
          risqueDecrochage: eleveDocs.length % 11 === 0 ? 'surveille' : 'aucun',
          priseEnChargeSociale: eleveDocs.length % 13 === 0,
          observations:
            eleveDocs.length % 7 === 0
              ? 'PAI monitored by school nurse and class teacher.'
              : null,
          miseAJour: new Date(),
        },
        sourceDemo: MARKER,
      });
    }
  }
  if (healthWarned)
    console.warn(
      'ENCRYPTION_KEY absente/invalide : fiches Santé/PAI ignorees.',
    );

  const days = schoolDays();
  const sectionById = new Map(sectionDocs.map((s) => [String(s._id), s]));
  const teacherId = (i: number) =>
    teacherIds[(i % (teacherIds.length - 1)) + 1];

  const menuDocs = days.map((day, i) => {
    const m = MENUS[i % MENUS.length];
    return {
      ecoleId: ecoleObjId,
      date: day,
      titre: `HVIS lunch - ${day}`,
      statut: 'publie',
      menuCantine: [m.plat, m.acc, m.dessert],
      platPrincipal: m.plat,
      accompagnement: m.acc,
      dessert: m.dessert,
      boisson: 'Water',
      allergenes: m.allergenes,
      nutritionScore: m.score,
      portions: eleveDocs.filter((el) => el.inscritCantine).length,
      notes: m.allergenes.length
        ? `Allergen watch: ${m.allergenes.join(', ')}`
        : 'Balanced HVIS lunch menu',
      actif: true,
      sourceDemo: MARKER,
    };
  });

  const presenceOps: any[] = [];
  const vqOps: any[] = [];
  eleveDocs.forEach((el, ei) => {
    days.forEach((day, di) => {
      const r = rand();
      const statut =
        r < 0.9
          ? el.inscritCantine
            ? 'cantine'
            : 'present'
          : r < 0.97
            ? 'justifie'
            : 'absent';
      presenceOps.push({
        updateOne: {
          filter: { eleveId: el._id, date: atMidnight(day), session: 'matin' },
          update: {
            $set: {
              ecoleId: ecoleObjId,
              eleveId: el._id,
              date: atMidnight(day),
              session: 'matin',
              statut,
              note: null,
              saisiPar: String(teacherId(ei)),
              sourceDemo: MARKER,
            },
          },
          upsert: true,
        },
      });
      if (el.inscritCantine && statut !== 'absent') {
        const m = MENUS[di % MENUS.length];
        vqOps.push({
          updateOne: {
            filter: { eleveId: el._id, date: day },
            update: {
              $set: {
                ecoleId: ecoleObjId,
                eleveId: el._id,
                date: day,
                repas: pick(['bien', 'tout', 'peu']),
                humeur: pick(['heureux', 'heureux', 'concentre', 'fatigue']),
                menuCantine: [m.plat, m.acc, m.dessert],
                platPrincipal: m.plat,
                accompagnement: m.acc,
                dessert: m.dessert,
                boisson: 'Water',
                commentaire: m.allergenes.length
                  ? `Menu checked for allergens: ${m.allergenes.join(', ')}`
                  : 'Lunch completed normally.',
                medicamentAdministre: false,
                noteMedicament: null,
                auteurId: String(teacherId(ei)),
                sourceDemo: MARKER,
                updatedAt: atHour(day, 13),
              },
              $setOnInsert: { createdAt: atHour(day, 13) },
            },
            upsert: true,
          },
        });
      }
    });
  });

  const evalDocs: LeanDoc[] = [];
  const acquisDocs: LeanDoc[] = [];
  eleveDocs.forEach((el, ei) => {
    const sec = sectionById.get(String(el.sectionId));
    const mats = MATIERES[String(sec?.cycleInternational)] ?? MATIERES.primary;
    for (let k = 0; k < Math.min(days.length, 6); k++) {
      const day = days[Math.floor((k / 6) * (days.length - 1))];
      evalDocs.push({
        _id: new Types.ObjectId(),
        ecoleId: ecoleObjId,
        eleveId: el._id,
        sectionId: el.sectionId,
        matiere: mats[k % mats.length],
        type: pick(['quiz', 'assignment', 'checkpoint']),
        note: round1(10 + rand() * 8.5),
        bareme: 20,
        coefficient: 1,
        trimestre: 'T3',
        anneeScol: ANNEE_SCOL,
        dateEval: atHour(day, 10),
        commentaire: 'HVIS demo assessment',
        saisiPar: teacherId(ei),
        sourceDemo: MARKER,
      });
    }
    for (const comp of COMPETENCES) {
      acquisDocs.push({
        _id: new Types.ObjectId(),
        ecoleId: ecoleObjId,
        eleveId: el._id,
        competence: comp.c,
        domaine: comp.domaine,
        niveau: pick(['acquis', 'acquis', 'en_cours']),
        commentaire: null,
        saisiPar: String(teacherId(ei)),
        periode: '2026-S2',
        sourceDemo: MARKER,
      });
    }
  });

  const msgDocs: LeanDoc[] = [];
  const expireAt = new Date(Date.now() + 365 * 24 * 3600 * 1000);
  const adminId = teacherIds[0];
  let cryptoWarned = false;
  const pushMessage = (
    expediteurId: Types.ObjectId,
    destinataireId: Types.ObjectId,
    sujet: string,
    corpsClair: string,
    createdAt: Date,
  ) => {
    const corps = encrypt(corpsClair);
    if (!corps) {
      cryptoWarned = true;
      return;
    }
    msgDocs.push({
      _id: new Types.ObjectId(),
      ecoleId: ecoleObjId,
      expediteurId,
      destinataireId,
      sujet,
      corps,
      type: 'texte',
      audioMinioPath: null,
      audioMimeType: null,
      audioDurationSeconds: null,
      audioSizeBytes: null,
      lu: true,
      expireAt,
      createdAt,
      sourceDemo: MARKER,
    });
  };

  for (const [index, el] of eleveDocs.slice(0, 36).entries()) {
    const parentId = el.parentIds[0];
    const section = sectionById.get(String(el.sectionId));
    const teacher = section?.enseignantId ?? teacherId(index);
    const day =
      days[Math.floor((index / 36) * Math.max(0, days.length - 1))] ??
      iso(new Date());
    pushMessage(
      teacher,
      parentId,
      pick(['Weekly progress', 'Reading follow-up', 'Class participation']),
      `Dear family, ${el.prenom} is progressing well in ${section?.nom ?? 'class'} and participated actively this week.`,
      atHour(day, 9),
    );
    pushMessage(
      parentId,
      teacher,
      pick(['Re: Weekly progress', 'Home follow-up', 'Thank you']),
      `Thank you for the update. We will continue supporting ${el.prenom} with the reading routine at home.`,
      atHour(day, 17),
    );
    if (index % 3 === 0) {
      pushMessage(
        adminId,
        parentId,
        'School activity confirmation',
        `Please confirm whether ${el.prenom} will attend the next HVIS school activity. Authorized pickup contacts are recorded in Doniso.`,
        atHour(day, 11),
      );
    }
    if (index % 5 === 0) {
      pushMessage(
        parentId,
        adminId,
        'Authorized pickup update',
        `Hello, the authorized pickup list for ${el.prenom} is correct. Please keep the driver contact active for Fridays.`,
        atHour(day, 18),
      );
    }
  }

  TEACHERS.slice(1).forEach((_, index) => {
    pushMessage(
      adminId,
      teacherIds[index + 1],
      'Weekly leadership note',
      `Please review attendance, PAI watch points and canteen observations for your HVIS class before Friday.`,
      atHour(days[Math.max(0, days.length - 2)] ?? iso(new Date()), 8 + index),
    );
  });
  if (cryptoWarned)
    console.warn('ENCRYPTION_KEY absente/invalide : messages ignores.');

  const facilityDocs = [
    [
      'Secure main gate',
      'securite',
      'Main access control and visitor check-in',
    ],
    [
      'Spacious classrooms',
      'salle_classe',
      'Airy classrooms aligned with HVIS public presentation',
    ],
    ['ESL support room', 'pedagogique', 'Dedicated language support space'],
    [
      'Multipurpose activity area',
      'sport_culture',
      'School activities and assemblies',
    ],
  ].map(([nom, type, description]) => ({
    _id: new Types.ObjectId(),
    ecoleId: ecoleObjId,
    nom,
    type,
    description,
    etat: 'bon',
    capacite: 30,
    actif: true,
    sourceDemo: MARKER,
  }));

  const eventDocs = [
    [
      'Cambridge pathway information session',
      7,
      'Academic roadmap for families',
    ],
    [
      'International reading week',
      14,
      'English literacy and storytelling activities',
    ],
    [
      'Parent Teacher Organisation meeting',
      21,
      'Community meeting for HVIS families',
    ],
  ].map(([titre, offset, description]) => ({
    _id: new Types.ObjectId(),
    ecoleId: ecoleObjId,
    titre,
    description,
    dateDebut: atHour(
      iso(new Date(Date.now() + Number(offset) * 24 * 3600 * 1000)),
      9,
    ),
    dateFin: atHour(
      iso(new Date(Date.now() + Number(offset) * 24 * 3600 * 1000)),
      11,
    ),
    type: 'ecole',
    publicCible: ['parents', 'enseignants'],
    sourceDemo: MARKER,
  }));

  const fraisDocs: LeanDoc[] = [];
  const paiementDocs: LeanDoc[] = [];
  let receipt = 1;
  eleveDocs.forEach((el, eleveIndex) => {
    const plan = [...FEE_PLAN, ...(el.inscritCantine ? CANTINE_FEE_PLAN : [])];
    plan.forEach((fee, feeIndex) => {
      const fraisId = new Types.ObjectId();
      const rate = paymentRate(eleveIndex, feeIndex);
      const montantPaye = Math.round(fee.montantDu * rate);
      const statut =
        montantPaye === 0
          ? 'IMPAYE'
          : montantPaye < fee.montantDu
            ? 'PARTIEL'
            : 'SOLDE';
      fraisDocs.push({
        _id: fraisId,
        ecoleId: ecoleObjId,
        eleveId: el._id,
        libelle: fee.libelle,
        type: fee.type,
        montantDu: fee.montantDu,
        montantPaye,
        statut,
        anneeScol: ANNEE_SCOL,
        dateEcheance: atMidnight(fee.dateEcheance),
        sourceDemo: MARKER,
        createdAt: atHour(fee.dateEcheance, 8),
        updatedAt: atHour(fee.dateEcheance, 8),
      });
      if (montantPaye > 0) {
        const modePaiement =
          feeIndex % 3 === 0
            ? 'MOBILE_MONEY'
            : feeIndex % 3 === 1
              ? 'VIREMENT'
              : 'ESPECES';
        paiementDocs.push({
          _id: new Types.ObjectId(),
          ecoleId: ecoleObjId,
          fraisId,
          eleveId: el._id,
          montant: montantPaye,
          modePaiement,
          reference: `${modePaiement === 'MOBILE_MONEY' ? 'MM' : modePaiement === 'VIREMENT' ? 'BANK' : 'CASH'}-HVIS-${String(receipt).padStart(5, '0')}`,
          saisiPar: String(adminId),
          numeroRecu: `REC-HVIS-${String(receipt).padStart(6, '0')}`,
          date: atHour(fee.dateEcheance, 10),
          sourceDemo: MARKER,
        });
        receipt += 1;
      }
    });
  });

  if (!dryRun) {
    await Promise.all([
      School.deleteOne({ _id: ecoleObjId }),
      Section.deleteMany({ ecoleId: ecoleObjId }),
      Eleve.deleteMany({ ecoleId: ecoleObjId }),
      User.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: MARKER }),
      Presence.deleteMany({ ecoleId: ecoleObjId, sourceDemo: MARKER }),
      Vq.deleteMany({ ecoleId: ecoleObjId, sourceDemo: MARKER }),
      CantineMenu.deleteMany({ ecoleId: ecoleObjId, sourceDemo: MARKER }),
      Evaluation.deleteMany({ ecoleId: ecoleObjId, sourceDemo: MARKER }),
      Acquis.deleteMany({ ecoleId: ecoleObjId, sourceDemo: MARKER }),
      Message.deleteMany({ ecoleId: ecoleObjId, sourceDemo: MARKER }),
      Facility.deleteMany({ ecoleId: ecoleObjId, sourceDemo: MARKER }),
      Event.deleteMany({ ecoleId: ecoleObjId, sourceDemo: MARKER }),
      Frais.deleteMany({ ecoleId: ecoleObjId, sourceDemo: MARKER }),
      Paiement.deleteMany({ ecoleId: ecoleObjId, sourceDemo: MARKER }),
    ]);
    await School.create(schoolDoc);
    await insertChunks(Section, sectionDocs);
    await insertChunks(User, [...userDocs, ...parentDocs]);
    await insertChunks(Eleve, eleveDocs);
    await insertChunks(CantineMenu, menuDocs);
    await bulkChunks(Presence, presenceOps);
    await bulkChunks(Vq, vqOps);
    await insertChunks(Evaluation, evalDocs);
    await insertChunks(Acquis, acquisDocs);
    await insertChunks(Message, msgDocs);
    await insertChunks(Facility, facilityDocs);
    await insertChunks(Event, eventDocs);
    await insertChunks(Frais, fraisDocs);
    await insertChunks(Paiement, paiementDocs);
  }

  console.log(
    `Seed HVIS ${dryRun ? '(dry-run) ' : ''}pret pour: ${schoolDoc.nom}`,
  );
  console.log(`  EcoleId       : ${ECOLE_ID}`);
  console.log(`  Sections      : ${sectionDocs.length}`);
  console.log(
    '  Direction     : direction@hills-view.demo / défini via DEMO_SEED_PASSWORD',
  );
  console.log(
    '  Enseignant    : primary@hills-view.demo / défini via DEMO_SEED_PASSWORD',
  );
  console.log(
    `  Parent exemple: ${parentDocs[0]?.email} / défini via DEMO_SEED_PASSWORD`,
  );
  console.log(`  Eleves        : ${eleveDocs.length}`);
  console.log(
    `  Autorises     : ${eleveDocs.reduce((sum, el) => sum + (el.personnesAutorisees?.length ?? 0), 0)}`,
  );
  console.log(`  Sante/PAI     : ${healthCount}`);
  console.log(`  Presences     : ${presenceOps.length}`);
  console.log(`  Menus cantine : ${menuDocs.length}`);
  console.log(`  Repas cantine : ${vqOps.length}`);
  console.log(`  Frais         : ${fraisDocs.length}`);
  console.log(`  Paiements     : ${paiementDocs.length}`);
  console.log(`  Evaluations   : ${evalDocs.length}`);
  console.log(`  Acquis        : ${acquisDocs.length}`);
  console.log(`  Messages      : ${msgDocs.length}`);
  await mongoose.disconnect();
}

main().catch(async (e) => {
  console.error('Seed HVIS — echec :', e);
  try {
    await mongoose.disconnect();
  } catch {}
  process.exit(1);
});
