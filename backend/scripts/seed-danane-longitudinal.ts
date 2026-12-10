/**
 * Seed longitudinal pour le lycee Danane.
 *
 * Usage:
 *   npm run seed:danane-longitudinal -- <ecoleId>
 *   npm run seed:danane-longitudinal -- <ecoleId> --to=2026-05-23 --dry-run
 *
 * Objectif: alimenter une ecole deja seedee avec un historique complet de
 * septembre 2025 a la date cible: cours, presences, absences, evaluations,
 * agenda, cantine, frais, paiements, messages et statistiques de pilotage.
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
const ANNEE_SCOL = '2025-2026';
const MARKER = 'danane-longitudinal-2025-2026';
// SEC-FIX : mot de passe lu depuis l'environnement (jamais versionné).
const DEMO_PASSWORD = requireSeedPassword('DEMO_SEED_PASSWORD');
const START_ISO = '2025-09-08';
const DEFAULT_TO_ISO = '2026-05-23';

const args = process.argv.slice(2);
const ecoleIdArg = args.find((arg) => !arg.startsWith('--'));
const dryRun = args.includes('--dry-run');
const toArg =
  args.find((arg) => arg.startsWith('--to='))?.split('=')[1] ?? DEFAULT_TO_ISO;

if (!ecoleIdArg || !Types.ObjectId.isValid(ecoleIdArg)) {
  console.error(
    'Usage: npm run seed:danane-longitudinal -- <ecoleId> [--to=YYYY-MM-DD] [--dry-run]',
  );
  process.exit(1);
}

if (!/^\d{4}-\d{2}-\d{2}$/.test(toArg)) {
  console.error('--to doit etre au format YYYY-MM-DD');
  process.exit(1);
}

const ECOLE_ID = new Types.ObjectId(ecoleIdArg);
const START_DATE = atIso(START_ISO);
const END_DATE = atIso(toArg);

if (END_DATE < START_DATE) {
  console.error(`La date cible ${toArg} est anterieure a ${START_ISO}.`);
  process.exit(1);
}

const loose = (name: string, collection: string) =>
  mongoose.model(name, new mongoose.Schema({}, { collection, strict: false }));

const School = loose('LongSchool', 'schools');
const User = loose('LongUser', 'users');
const Section = loose('LongSection', 'sections');
const Eleve = loose('LongEleve', 'eleves');
const Presence = loose('LongPresence', 'presences');
const VieQuotidienne = loose('LongVieQuotidienne', 'vie_quotidienne');
const Evaluation = loose('LongEvaluation', 'evaluations');
const EmploiDuTemps = loose('LongEmploiDuTemps', 'emploi_du_temps');
const Evenement = loose('LongEvenement', 'evenements');
const Message = loose('LongMessage', 'messages');
const Notification = loose('LongNotification', 'notifications');
const Frais = loose('LongFrais', 'frais');
const Paiement = loose('LongPaiement', 'paiements');
const CantineMenu = loose('LongCantineMenu', 'cantine_menus');
const JustificatifAbsence = loose(
  'LongJustificatifAbsence',
  'justificatifs_absence',
);
const PilotageSnapshot = loose('LongPilotageSnapshot', 'pilotage_snapshots');
const TeacherProfile = loose('LongTeacherProfile', 'teacher_profiles');

type LeanDoc = Record<string, any>;

type SectionDoc = {
  _id: Types.ObjectId;
  nom: string;
  niveau: string;
  serie?: string | null;
  enseignantId?: Types.ObjectId | string | null;
};

type EleveDoc = {
  _id: Types.ObjectId;
  ecoleId: Types.ObjectId | string;
  sectionId: Types.ObjectId;
  parentIds?: Types.ObjectId[];
  parentId?: Types.ObjectId;
  prenom: string;
  nom: string;
  genre?: string | null;
  niveau?: string | null;
  inscritCantine?: boolean;
  actif?: boolean;
};

type SubjectDef = {
  code: string;
  libelle: string;
  coefficient: number;
  hours: number;
  color: string;
  teacherEmail: string;
};

type TeacherDoc = {
  _id: Types.ObjectId;
  email: string;
  prenom: string;
  nom: string;
  matieres: string[];
};

type MenuDoc = {
  date: string;
  semaine: string;
  platPrincipal: string;
  accompagnement: string;
  dessert: string;
  boisson: string;
  menuCantine: string[];
  nutritionScore: number;
};

type PresenceDoc = {
  ecoleId: Types.ObjectId;
  eleveId: Types.ObjectId;
  sectionId: Types.ObjectId;
  date: Date;
  session: 'matin' | 'apres_midi';
  statut: 'present' | 'absent' | 'justifie' | 'cantine';
  note: string | null;
  saisiPar: string;
  sourceDemo: string;
  createdAt: Date;
  updatedAt: Date;
};

type EvaluationInput = {
  ecoleId: Types.ObjectId;
  eleveId: Types.ObjectId;
  sectionId: Types.ObjectId;
  matiere: string;
  type: 'interrogation' | 'devoir' | 'composition' | 'examen_blanc';
  note: number;
  bareme: number;
  coefficient: number;
  trimestre: 'T1' | 'T2' | 'T3';
  anneeScol: string;
  dateEval: Date;
  commentaire: string | null;
  saisiPar: Types.ObjectId;
  sourceDemo: string;
};

type SummaryCounters = {
  teachers: number;
  schoolDays: number;
  holidayDays: number;
  timetable: number;
  presences: number;
  absences: number;
  justified: number;
  cantineMeals: number;
  cantineMenus: number;
  evaluations: number;
  events: number;
  messages: number;
  notifications: number;
  frais: number;
  paiements: number;
  snapshots: number;
  justificatifs: number;
};

const SUBJECTS: Record<string, SubjectDef[]> = {
  DEFAULT: [
    {
      code: 'FR',
      libelle: 'Francais',
      coefficient: 3,
      hours: 5,
      color: '#2563eb',
      teacherEmail: 'prof.francais@demo-doniso.ci',
    },
    {
      code: 'MATH',
      libelle: 'Mathematiques',
      coefficient: 5,
      hours: 6,
      color: '#7c3aed',
      teacherEmail: 'prof.maths@demo-doniso.ci',
    },
    {
      code: 'PC',
      libelle: 'Physique-Chimie',
      coefficient: 4,
      hours: 4,
      color: '#ea580c',
      teacherEmail: 'prof.pc@demo-doniso.ci',
    },
    {
      code: 'SVT',
      libelle: 'SVT',
      coefficient: 3,
      hours: 3,
      color: '#16a34a',
      teacherEmail: 'prof.svt@demo-doniso.ci',
    },
    {
      code: 'ANG',
      libelle: 'Anglais',
      coefficient: 2,
      hours: 3,
      color: '#0891b2',
      teacherEmail: 'prof.anglais@demo-doniso.ci',
    },
    {
      code: 'HG',
      libelle: 'Histoire-Geographie',
      coefficient: 2,
      hours: 3,
      color: '#ca8a04',
      teacherEmail: 'prof.hg@demo-doniso.ci',
    },
    {
      code: 'EPS',
      libelle: 'Education physique et sportive',
      coefficient: 1,
      hours: 2,
      color: '#dc2626',
      teacherEmail: 'prof.eps@demo-doniso.ci',
    },
  ],
  A2: [
    {
      code: 'FR',
      libelle: 'Francais',
      coefficient: 4,
      hours: 6,
      color: '#2563eb',
      teacherEmail: 'prof.francais@demo-doniso.ci',
    },
    {
      code: 'PHILO',
      libelle: 'Philosophie',
      coefficient: 4,
      hours: 5,
      color: '#9333ea',
      teacherEmail: 'prof.philo@demo-doniso.ci',
    },
    {
      code: 'ANG',
      libelle: 'Anglais',
      coefficient: 4,
      hours: 4,
      color: '#0891b2',
      teacherEmail: 'prof.anglais@demo-doniso.ci',
    },
    {
      code: 'HG',
      libelle: 'Histoire-Geographie',
      coefficient: 3,
      hours: 4,
      color: '#ca8a04',
      teacherEmail: 'prof.hg@demo-doniso.ci',
    },
    {
      code: 'MATH',
      libelle: 'Mathematiques',
      coefficient: 2,
      hours: 3,
      color: '#7c3aed',
      teacherEmail: 'prof.maths@demo-doniso.ci',
    },
    {
      code: 'EPS',
      libelle: 'Education physique et sportive',
      coefficient: 1,
      hours: 2,
      color: '#dc2626',
      teacherEmail: 'prof.eps@demo-doniso.ci',
    },
  ],
  D: [
    {
      code: 'MATH',
      libelle: 'Mathematiques',
      coefficient: 5,
      hours: 6,
      color: '#7c3aed',
      teacherEmail: 'prof.maths@demo-doniso.ci',
    },
    {
      code: 'PC',
      libelle: 'Physique-Chimie',
      coefficient: 5,
      hours: 5,
      color: '#ea580c',
      teacherEmail: 'prof.pc@demo-doniso.ci',
    },
    {
      code: 'SVT',
      libelle: 'SVT',
      coefficient: 5,
      hours: 5,
      color: '#16a34a',
      teacherEmail: 'prof.svt@demo-doniso.ci',
    },
    {
      code: 'FR',
      libelle: 'Francais',
      coefficient: 3,
      hours: 4,
      color: '#2563eb',
      teacherEmail: 'prof.francais@demo-doniso.ci',
    },
    {
      code: 'ANG',
      libelle: 'Anglais',
      coefficient: 2,
      hours: 3,
      color: '#0891b2',
      teacherEmail: 'prof.anglais@demo-doniso.ci',
    },
    {
      code: 'PHILO',
      libelle: 'Philosophie',
      coefficient: 2,
      hours: 3,
      color: '#9333ea',
      teacherEmail: 'prof.philo@demo-doniso.ci',
    },
    {
      code: 'EPS',
      libelle: 'Education physique et sportive',
      coefficient: 1,
      hours: 2,
      color: '#dc2626',
      teacherEmail: 'prof.eps@demo-doniso.ci',
    },
  ],
};

const TEACHER_SEED = [
  {
    email: 'prof.francais@demo-doniso.ci',
    prenom: 'Aminata',
    nom: 'Kone',
    matieres: ['Francais'],
  },
  {
    email: 'prof.maths@demo-doniso.ci',
    prenom: 'Ibrahim',
    nom: 'Toure',
    matieres: ['Mathematiques'],
  },
  {
    email: 'prof.pc@demo-doniso.ci',
    prenom: 'Nathalie',
    nom: 'Kouadio',
    matieres: ['Physique-Chimie'],
  },
  {
    email: 'prof.svt@demo-doniso.ci',
    prenom: 'Brahima',
    nom: 'Camara',
    matieres: ['SVT'],
  },
  {
    email: 'prof.anglais@demo-doniso.ci',
    prenom: 'Fatou',
    nom: 'Traore',
    matieres: ['Anglais'],
  },
  {
    email: 'prof.hg@demo-doniso.ci',
    prenom: 'Souleymane',
    nom: 'Bamba',
    matieres: ['Histoire-Geographie'],
  },
  {
    email: 'prof.philo@demo-doniso.ci',
    prenom: 'Mariam',
    nom: 'Fofana',
    matieres: ['Philosophie'],
  },
  {
    email: 'prof.eps@demo-doniso.ci',
    prenom: 'Konan',
    nom: 'Kouassi',
    matieres: ['Education physique et sportive'],
  },
  {
    email: 'vie-scolaire@demo-doniso.ci',
    prenom: 'Abou',
    nom: 'Michel',
    matieres: ['Vie scolaire'],
  },
  {
    email: 'cantine@demo-doniso.ci',
    prenom: 'Rose',
    nom: 'Ouattara',
    matieres: ['Cantine'],
  },
];

const HOLIDAYS = [
  { label: 'Conge de Toussaint', start: '2025-10-29', end: '2025-11-02' },
  {
    label: 'Conges de Noel et du Nouvel An',
    start: '2025-12-20',
    end: '2026-01-04',
  },
  { label: 'Conges de fevrier', start: '2026-02-18', end: '2026-02-22' },
  { label: 'Conges de Paques', start: '2026-04-01', end: '2026-04-12' },
];

const TRIMESTERS = [
  {
    key: 'T1' as const,
    start: '2025-09-08',
    end: '2025-11-28',
    composition: '2025-11-24',
    bulletin: '2025-12-05',
  },
  {
    key: 'T2' as const,
    start: '2025-12-01',
    end: '2026-02-27',
    composition: '2026-02-23',
    bulletin: '2026-03-06',
  },
  {
    key: 'T3' as const,
    start: '2026-03-02',
    end: '2026-05-08',
    composition: '2026-05-04',
    bulletin: '2026-05-15',
  },
];

const MENUS = [
  ['Riz sauce graine', 'Poisson braise', 'Banane douce', 'Eau filtree'],
  ['Attieke', 'Poulet grille', 'Orange', 'Bissap leger'],
  ['Riz gras aux legumes', 'Oeuf dur', 'Papaye', 'Eau filtree'],
  ['Placali sauce gombo', 'Poisson fumee', 'Ananas', 'Eau filtree'],
  ['Igname bouillie', 'Sauce arachide', 'Mangue', 'Jus de gingembre leger'],
  ['Riz sauce tomate', 'Boulettes de poisson', 'Pasteque', 'Eau filtree'],
  ['Foutou banane', 'Sauce claire', 'Banane douce', 'Eau filtree'],
  ['Haricots au riz', 'Omelette', 'Orange', 'Eau filtree'],
  ['Spaghetti aux legumes', 'Poulet', 'Papaye', 'Bissap leger'],
  ['Tchep local', 'Poisson', 'Ananas', 'Eau filtree'],
];

const CLASSROOMS = [
  'Salle 01',
  'Salle 02',
  'Salle 03',
  'Salle 04',
  'Labo sciences',
  'Salle multimedia',
  'Terrain EPS',
];
const SLOTS = [
  ['07:30', '08:25'],
  ['08:30', '09:25'],
  ['09:40', '10:35'],
  ['10:40', '11:35'],
  ['14:30', '15:25'],
  ['15:30', '16:25'],
];

const MONTH_RATES: Record<
  string,
  {
    absence: number;
    justified: number;
    meal: number;
    recovery: number;
    scoreBoost: number;
  }
> = {
  '2025-09': {
    absence: 0.042,
    justified: 0.52,
    meal: 0.64,
    recovery: 0.56,
    scoreBoost: 0,
  },
  '2025-10': {
    absence: 0.055,
    justified: 0.57,
    meal: 0.66,
    recovery: 0.59,
    scoreBoost: 0.1,
  },
  '2025-11': {
    absence: 0.082,
    justified: 0.62,
    meal: 0.67,
    recovery: 0.64,
    scoreBoost: 0.2,
  },
  '2025-12': {
    absence: 0.063,
    justified: 0.66,
    meal: 0.68,
    recovery: 0.68,
    scoreBoost: 0.35,
  },
  '2026-01': {
    absence: 0.073,
    justified: 0.69,
    meal: 0.7,
    recovery: 0.72,
    scoreBoost: 0.55,
  },
  '2026-02': {
    absence: 0.105,
    justified: 0.72,
    meal: 0.7,
    recovery: 0.76,
    scoreBoost: 0.65,
  },
  '2026-03': {
    absence: 0.064,
    justified: 0.77,
    meal: 0.72,
    recovery: 0.81,
    scoreBoost: 0.95,
  },
  '2026-04': {
    absence: 0.048,
    justified: 0.81,
    meal: 0.73,
    recovery: 0.86,
    scoreBoost: 1.15,
  },
  '2026-05': {
    absence: 0.037,
    justified: 0.84,
    meal: 0.74,
    recovery: 0.9,
    scoreBoost: 1.35,
  },
};

function atIso(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function atHour(value: string, hour: number, minute = 0): Date {
  const date = atIso(value);
  date.setUTCHours(hour, minute, 0, 0);
  return date;
}

function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

function monthKey(date: Date): string {
  return iso(date).slice(0, 7);
}

function weekMondayIso(date: Date): string {
  const copy = new Date(date);
  const day = copy.getUTCDay();
  const delta = day === 0 ? -6 : 1 - day;
  copy.setUTCDate(copy.getUTCDate() + delta);
  return iso(copy);
}

function daysBetween(startIso: string, endIso: string): string[] {
  const output: string[] = [];
  for (
    let cursor = atIso(startIso);
    cursor <= atIso(endIso);
    cursor = addDays(cursor, 1)
  ) {
    output.push(iso(cursor));
  }
  return output;
}

function isWeekend(date: Date): boolean {
  return [0, 6].includes(date.getUTCDay());
}

function isHoliday(date: Date): boolean {
  const value = iso(date);
  return HOLIDAYS.some(
    (holiday) => value >= holiday.start && value <= holiday.end,
  );
}

function getSchoolDays(): Date[] {
  const days: Date[] = [];
  for (
    let cursor = new Date(START_DATE);
    cursor <= END_DATE;
    cursor = addDays(cursor, 1)
  ) {
    if (!isWeekend(cursor) && !isHoliday(cursor)) {
      days.push(new Date(cursor));
    }
  }
  return days;
}

function mulberry32(seed: number): () => number {
  let t = seed;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const random = mulberry32(
  Number.parseInt(ecoleIdArg.slice(-8), 16) || 20260523,
);

function pick<T>(items: T[]): T {
  return items[Math.floor(random() * items.length)];
}

function chance(rate: number): boolean {
  return random() < rate;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function id(value: unknown): Types.ObjectId {
  if (value instanceof Types.ObjectId) return value;
  return new Types.ObjectId(String(value));
}

function serieKey(section: SectionDoc): 'A2' | 'D' | 'DEFAULT' {
  if (section.serie === 'A2') return 'A2';
  if (section.serie === 'D') return 'D';
  return 'DEFAULT';
}

function subjectsFor(section: SectionDoc): SubjectDef[] {
  return SUBJECTS[serieKey(section)];
}

function teacherForSubject(
  subject: SubjectDef,
  teachersByEmail: Map<string, TeacherDoc>,
): TeacherDoc {
  return (
    teachersByEmail.get(subject.teacherEmail) ??
    teachersByEmail.values().next().value
  );
}

function monthRate(date: Date) {
  return MONTH_RATES[monthKey(date)] ?? MONTH_RATES['2026-05'];
}

function trimesterFor(dateIso: string): 'T1' | 'T2' | 'T3' {
  const trimester = TRIMESTERS.find(
    (item) => dateIso >= item.start && dateIso <= item.end,
  );
  return trimester?.key ?? 'T3';
}

function studentBaseScore(eleve: EleveDoc, section: SectionDoc): number {
  const raw = Number.parseInt(eleve._id.toString().slice(-4), 16);
  const genderBoost = String(eleve.genre ?? '')
    .toLowerCase()
    .startsWith('f')
    ? 0.25
    : 0;
  const levelPenalty =
    section.niveau === 'Tle' ? -0.15 : section.niveau === '1ere' ? 0 : 0.1;
  return 9.4 + (raw % 45) / 10 + genderBoost + levelPenalty;
}

function encrypt(value: string): string {
  const raw = process.env.ENCRYPTION_KEY;
  if (!raw || !/^[0-9a-fA-F]{64}$/.test(raw)) {
    throw new Error(
      'ENCRYPTION_KEY invalide ou absente: chiffrement seed impossible.',
    );
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(
    'aes-256-gcm',
    Buffer.from(raw, 'hex'),
    iv,
    { authTagLength: 16 },
  );
  const encrypted = Buffer.concat([
    cipher.update(value, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    iv.toString('hex'),
    tag.toString('hex'),
    encrypted.toString('hex'),
  ].join(':');
}

async function insertChunks(
  model: mongoose.Model<any>,
  docs: LeanDoc[],
  chunkSize = 1000,
): Promise<void> {
  for (let index = 0; index < docs.length; index += chunkSize) {
    await model.insertMany(docs.slice(index, index + chunkSize), {
      ordered: false,
    });
  }
}

async function bulkUpsert(
  model: mongoose.Model<any>,
  operations: LeanDoc[],
  chunkSize = 1000,
): Promise<void> {
  for (let index = 0; index < operations.length; index += chunkSize) {
    await model.bulkWrite(operations.slice(index, index + chunkSize) as any[], {
      ordered: false,
    });
  }
}

async function ensureTeachers(
  write: boolean,
): Promise<Map<string, TeacherDoc>> {
  const passwordHash = await hash(DEMO_PASSWORD, 10);
  const teachers = new Map<string, TeacherDoc>();

  for (const teacher of TEACHER_SEED) {
    let existing = await User.findOne({
      email: teacher.email,
    }).lean<LeanDoc | null>();

    if (write && existing) {
      await User.updateOne(
        { _id: existing._id },
        {
          $set: {
            ecoleId: ecoleIdArg,
            matieres: teacher.matieres,
            sourceDemo: MARKER,
          },
        },
      );
    }

    if (write && !existing) {
      existing = (
        await User.create({
          email: teacher.email,
          passwordHash,
          roles: ['ENSEIGNANT'],
          ecoleId: ecoleIdArg,
          prenom: teacher.prenom,
          nom: teacher.nom,
          mfaSecret: null,
          pendingMfaSecret: null,
          telephone: `+225 07 ${10 + Math.floor(random() * 80)} ${10 + Math.floor(random() * 80)} ${10 + Math.floor(random() * 80)} ${10 + Math.floor(random() * 80)}`,
          smsOptIn: true,
          matieres: teacher.matieres,
          sourceDemo: MARKER,
        })
      ).toObject();
    }

    const teacherId = existing?._id ? id(existing._id) : new Types.ObjectId();

    teachers.set(teacher.email, {
      _id: teacherId,
      email: teacher.email,
      prenom: teacher.prenom,
      nom: teacher.nom,
      matieres: teacher.matieres,
    });
  }

  return teachers;
}

function buildTimetableDocs(
  sections: SectionDoc[],
  teachersByEmail: Map<string, TeacherDoc>,
): LeanDoc[] {
  const cancelledWeeks = Array.from(
    new Set(
      HOLIDAYS.flatMap((holiday) =>
        daysBetween(holiday.start, holiday.end).map((day) =>
          weekMondayIso(atIso(day)),
        ),
      ),
    ),
  );
  const compositionWeeks = TRIMESTERS.map((trimester) =>
    weekMondayIso(atIso(trimester.composition)),
  );
  const exceptionalWeeks = Array.from(
    new Set([...compositionWeeks, weekMondayIso(atIso('2026-05-18'))]),
  );

  const docs: LeanDoc[] = [];
  for (const section of sections) {
    const subjects = subjectsFor(section);
    for (let jour = 0; jour < 5; jour += 1) {
      for (let slotIndex = 0; slotIndex < SLOTS.length; slotIndex += 1) {
        const isVieClasse = jour === 4 && slotIndex === 5;
        const subject = isVieClasse
          ? {
              code: 'VIE',
              libelle: 'Vie de classe',
              coefficient: 1,
              hours: 1,
              color: '#475569',
              teacherEmail: 'vie-scolaire@demo-doniso.ci',
            }
          : subjects[(jour * 2 + slotIndex) % subjects.length];
        const teacher = teacherForSubject(subject, teachersByEmail);
        docs.push({
          ecoleId: ECOLE_ID,
          sectionId: section._id,
          jour,
          heureDebut: SLOTS[slotIndex][0],
          heureFin: SLOTS[slotIndex][1],
          matiere: subject.libelle,
          enseignantId: teacher._id,
          salle:
            subject.code === 'EPS'
              ? 'Terrain EPS'
              : pick(CLASSROOMS.filter((room) => room !== 'Terrain EPS')),
          semaine: null,
          semainesAnnulees: Array.from(
            new Set([...cancelledWeeks, ...compositionWeeks]),
          ),
          description: `${subject.libelle} - ${section.nom} (${teacher.prenom} ${teacher.nom})`,
          couleur: subject.color,
          sourceDemo: MARKER,
        });
      }
    }

    for (const week of exceptionalWeeks) {
      const label =
        week === weekMondayIso(atIso('2026-05-18'))
          ? 'Revisions intensives / simulation oral'
          : 'Semaine de composition';
      docs.push({
        ecoleId: ECOLE_ID,
        sectionId: section._id,
        jour: 0,
        heureDebut: '07:30',
        heureFin: '11:35',
        matiere: label,
        enseignantId: id(
          section.enseignantId ?? teachersByEmail.values().next().value._id,
        ),
        salle: 'Salle multimedia',
        semaine: week,
        semainesAnnulees: [],
        description: `${label} - ${section.nom}`,
        couleur: '#0f766e',
        sourceDemo: MARKER,
      });
    }
  }
  return docs;
}

function buildMenus(schoolDays: Date[]): MenuDoc[] {
  return schoolDays.map((date, index) => {
    const [platPrincipal, accompagnement, dessert, boisson] =
      MENUS[index % MENUS.length];
    return {
      date: iso(date),
      semaine: weekMondayIso(date),
      platPrincipal,
      accompagnement,
      dessert,
      boisson,
      menuCantine: [platPrincipal, accompagnement, dessert, boisson],
      nutritionScore: 72 + (index % 18),
    };
  });
}

function buildEventDocs(
  sections: SectionDoc[],
  actorId: Types.ObjectId,
): LeanDoc[] {
  const docs: LeanDoc[] = [];
  for (const holiday of HOLIDAYS) {
    docs.push({
      ecoleId: ECOLE_ID,
      titre: holiday.label,
      description: `Fermeture officielle du ${holiday.start} au ${holiday.end}. Doniso neutralise ces jours dans les statistiques de presence.`,
      dateDebut: atHour(holiday.start, 17),
      dateFin: atHour(holiday.end, 23, 59),
      type: 'CONGE',
      destinataires: 'ecole',
      sectionId: null,
      coverMinioPath: null,
      creePar: actorId,
      visibleParents: true,
      sourceDemo: MARKER,
    });
  }

  const globalEvents = [
    [
      '2025-09-08',
      'Rentree des eleves',
      'Accueil, installation et verification des listes de classe.',
      'REUNION',
    ],
    [
      '2025-09-15',
      'Tests diagnostiques de rentree',
      'Evaluation des acquis de depart pour piloter les groupes de besoin.',
      'ACTIVITE',
    ],
    [
      '2025-10-03',
      'Reunion parents - organisation Doniso',
      'Presentation des suivis presence, messages, notes et cantine.',
      'REUNION',
    ],
    [
      '2025-11-17',
      'Semaine devoirs surveilles T1',
      'Organisation progressive des devoirs de fin de trimestre.',
      'RAPPEL',
    ],
    [
      '2025-12-05',
      'Conseil de classe T1',
      'Analyse des resultats, assiduite et points de vigilance.',
      'REUNION',
    ],
    [
      '2026-01-12',
      'Plan de remobilisation T2',
      'Relance des eleves a risque et suivi des absences repetitives.',
      'ACTIVITE',
    ],
    [
      '2026-02-02',
      'Forum orientation seconde / premiere',
      'Ateliers series A2 et D avec anciens eleves.',
      'INTERVENANT',
    ],
    [
      '2026-02-23',
      'Compositions du deuxieme trimestre',
      'Semaine d evaluations communes.',
      'RAPPEL',
    ],
    [
      '2026-03-06',
      'Conseil de classe T2',
      'Bilan du trimestre et plan de progression avant Paques.',
      'REUNION',
    ],
    [
      '2026-03-20',
      'Journee culturelle du lycee',
      'Expositions, clubs et prestations des classes.',
      'ACTIVITE',
    ],
    [
      '2026-04-20',
      'BAC blanc et simulations',
      'Mise en condition des terminales.',
      'RAPPEL',
    ],
    [
      '2026-05-04',
      'Compositions du troisieme trimestre',
      'Derniere sequence d evaluations avant synthese annuelle.',
      'RAPPEL',
    ],
    [
      '2026-05-15',
      'Remise des bulletins T3',
      'Restitution des moyennes et recommandations aux familles.',
      'REUNION',
    ],
    [
      '2026-05-22',
      'Revisions encadrees',
      'Planning de revisions et suivi des presences jusqu aux examens.',
      'ACTIVITE',
    ],
  ] as const;

  for (const [date, titre, description, type] of globalEvents) {
    if (atIso(date) <= END_DATE) {
      docs.push({
        ecoleId: ECOLE_ID,
        titre,
        description,
        dateDebut: atHour(date, 8),
        dateFin: atHour(date, 12),
        type,
        destinataires: 'ecole',
        sectionId: null,
        coverMinioPath: null,
        creePar: actorId,
        visibleParents: true,
        sourceDemo: MARKER,
      });
    }
  }

  for (const section of sections) {
    const sectionEvents = [
      [
        '2025-09-19',
        `Vie de classe ${section.nom}`,
        'Regles de classe, objectifs et tutorat entre pairs.',
        'RYTHME',
      ],
      [
        '2026-01-23',
        `Point assiduite ${section.nom}`,
        'Retour cible aux familles sur retards et absences.',
        'REUNION',
      ],
      [
        '2026-03-27',
        `Projet pedagogique ${section.nom}`,
        'Restitution intermediaire des travaux de groupe.',
        'ACTIVITE',
      ],
    ] as const;
    for (const [date, titre, description, type] of sectionEvents) {
      if (atIso(date) <= END_DATE) {
        docs.push({
          ecoleId: ECOLE_ID,
          titre,
          description,
          dateDebut: atHour(date, 14),
          dateFin: atHour(date, 16),
          type,
          destinataires: 'section',
          sectionId: section._id,
          coverMinioPath: null,
          creePar: actorId,
          visibleParents: true,
          sourceDemo: MARKER,
        });
      }
    }
  }

  return docs;
}

function buildPresenceAndVqOps(
  eleves: EleveDoc[],
  sectionsById: Map<string, SectionDoc>,
  schoolDays: Date[],
  menusByDate: Map<string, MenuDoc>,
  teachersByEmail: Map<string, TeacherDoc>,
): {
  presenceOps: LeanDoc[];
  vqOps: LeanDoc[];
  justificatifs: LeanDoc[];
  counters: Pick<
    SummaryCounters,
    'presences' | 'absences' | 'justified' | 'cantineMeals' | 'justificatifs'
  >;
  statsByMonth: Map<
    string,
    {
      sessions: number;
      present: number;
      absent: number;
      justified: number;
      meals: number;
    }
  >;
  absenceByStudent: Map<string, number>;
} {
  const presenceOps: LeanDoc[] = [];
  const vqOps: LeanDoc[] = [];
  const justificatifs: LeanDoc[] = [];
  const statsByMonth = new Map<
    string,
    {
      sessions: number;
      present: number;
      absent: number;
      justified: number;
      meals: number;
    }
  >();
  const absenceByStudent = new Map<string, number>();
  const vieScolaire =
    teachersByEmail.get('vie-scolaire@demo-doniso.ci') ??
    teachersByEmail.values().next().value;
  const cantine = teachersByEmail.get('cantine@demo-doniso.ci') ?? vieScolaire;

  let presences = 0;
  let absences = 0;
  let justified = 0;
  let cantineMeals = 0;

  for (const eleve of eleves) {
    const section = sectionsById.get(eleve.sectionId.toString());
    const canteenSeed =
      Number.parseInt(eleve._id.toString().slice(-2), 16) % 100 < 68;
    const isCantine = Boolean(eleve.inscritCantine) || canteenSeed;

    for (const day of schoolDays) {
      const dayIso = iso(day);
      const rate = monthRate(day);
      const studentAbsenceFactor =
        (Number.parseInt(eleve._id.toString().slice(-3), 16) % 9) / 1000;
      const isAbsent = chance(rate.absence + studentAbsenceFactor);
      const isJustified = isAbsent && chance(rate.justified);
      const sessionStatuses: Array<
        'present' | 'absent' | 'justifie' | 'cantine'
      > = [];

      if (isAbsent) {
        sessionStatuses.push(
          isJustified ? 'justifie' : 'absent',
          isJustified ? 'justifie' : 'absent',
        );
        absenceByStudent.set(
          eleve._id.toString(),
          (absenceByStudent.get(eleve._id.toString()) ?? 0) + 1,
        );
      } else {
        sessionStatuses.push('present');
        sessionStatuses.push(
          isCantine && chance(rate.meal) ? 'cantine' : 'present',
        );
      }

      for (const [index, session] of (
        ['matin', 'apres_midi'] as const
      ).entries()) {
        const statut = sessionStatuses[index];
        const doc: PresenceDoc = {
          ecoleId: ECOLE_ID,
          eleveId: eleve._id,
          sectionId: eleve.sectionId,
          date: atIso(dayIso),
          session,
          statut,
          note: buildPresenceNote(statut, dayIso),
          saisiPar: String(section?.enseignantId ?? vieScolaire._id),
          sourceDemo: MARKER,
          createdAt: atHour(dayIso, session === 'matin' ? 8 : 15),
          updatedAt: atHour(dayIso, session === 'matin' ? 8 : 15),
        };
        presenceOps.push({
          updateOne: {
            filter: { eleveId: eleve._id, date: doc.date, session },
            update: { $set: doc },
            upsert: true,
          },
        });

        const monthly = statsByMonth.get(monthKey(day)) ?? {
          sessions: 0,
          present: 0,
          absent: 0,
          justified: 0,
          meals: 0,
        };
        monthly.sessions += 1;
        if (statut === 'absent') {
          monthly.absent += 1;
          absences += 1;
        } else if (statut === 'justifie') {
          monthly.justified += 1;
          justified += 1;
        } else {
          monthly.present += 1;
        }
        if (statut === 'cantine') monthly.meals += 1;
        statsByMonth.set(monthKey(day), monthly);
        presences += 1;
      }

      if (isAbsent && isJustified && chance(0.44)) {
        justificatifs.push({
          ecoleId: ECOLE_ID,
          eleveId: eleve._id,
          sectionId: eleve.sectionId,
          titre: `Justificatif absence ${dayIso}`,
          statut: chance(0.88) ? 'valide' : 'en_attente',
          documentMinioPath: `demo/${ecoleIdArg}/justificatifs/${eleve._id}-${dayIso}.pdf`,
          ajoutePar: eleve.parentIds?.[0] ?? eleve.parentId ?? null,
          validePar: vieScolaire._id,
          commentaireEnseignant:
            'Document pris en compte dans le suivi Doniso.',
          dateAbsence: atIso(dayIso),
          sourceDemo: MARKER,
          createdAt: atHour(dayIso, 18),
        });
      }

      if (!isAbsent && isCantine) {
        const menu = menusByDate.get(dayIso);
        if (menu && chance(rate.meal)) {
          const ateWell = random() > 0.12;
          vqOps.push({
            updateOne: {
              filter: { eleveId: eleve._id, date: dayIso },
              update: {
                $set: {
                  ecoleId: ECOLE_ID,
                  eleveId: eleve._id,
                  date: dayIso,
                  repas: ateWell
                    ? pick(['bien', 'tout'])
                    : pick(['peu', 'bien']),
                  menuCantine: menu.menuCantine,
                  platPrincipal: menu.platPrincipal,
                  accompagnement: menu.accompagnement,
                  dessert: menu.dessert,
                  boisson: menu.boisson,
                  sieste: null,
                  humeur: pick(['heureux', 'neutre', 'fatigue']),
                  activites: ['Cantine', 'Pause dejeuner', 'Suivi nutrition'],
                  commentaire: ateWell
                    ? `Repas bien pris: ${menu.platPrincipal} avec ${menu.accompagnement}.`
                    : `Repas partiel: ${eleve.prenom} a surtout pris ${menu.accompagnement}.`,
                  medicamentAdministre: false,
                  noteMedicament: null,
                  auteurId: String(cantine._id),
                  sourceDemo: MARKER,
                  updatedAt: atHour(dayIso, 13),
                },
                $setOnInsert: { createdAt: atHour(dayIso, 13) },
              },
              upsert: true,
            },
          });
          cantineMeals += 1;
        }
      }
    }
  }

  return {
    presenceOps,
    vqOps,
    justificatifs,
    counters: {
      presences,
      absences,
      justified,
      cantineMeals,
      justificatifs: justificatifs.length,
    },
    statsByMonth,
    absenceByStudent,
  };
}

function buildPresenceNote(
  statut: PresenceDoc['statut'],
  dayIso: string,
): string | null {
  if (statut === 'absent')
    return pick([
      'Absence non justifiee',
      'Parent a contacter',
      `Absence a regulariser (${dayIso})`,
    ]);
  if (statut === 'justifie')
    return pick([
      'Justificatif parent recu',
      'Certificat medical recu',
      'Motif familial signale',
    ]);
  if (statut === 'cantine') return 'Present et repas cantine enregistre';
  return null;
}

function buildEvaluationDocs(
  eleves: EleveDoc[],
  sectionsById: Map<string, SectionDoc>,
  teachersByEmail: Map<string, TeacherDoc>,
  absenceByStudent: Map<string, number>,
): { docs: EvaluationInput[]; averageByMonth: Map<string, number> } {
  const docs: EvaluationInput[] = [];
  const byMonth = new Map<string, number[]>();

  for (const eleve of eleves) {
    const section = sectionsById.get(eleve.sectionId.toString());
    if (!section) continue;
    const base = studentBaseScore(eleve, section);
    const absencePenalty = Math.min(
      1.4,
      (absenceByStudent.get(eleve._id.toString()) ?? 0) * 0.06,
    );

    for (const trimester of TRIMESTERS) {
      if (atIso(trimester.start) > END_DATE) continue;
      const monthBoost = monthRate(atIso(trimester.end)).scoreBoost;
      const trimesterBoost =
        trimester.key === 'T1' ? 0 : trimester.key === 'T2' ? 0.65 : 1.15;
      for (const subject of subjectsFor(section)) {
        const teacher = teacherForSubject(subject, teachersByEmail);
        const subjectDifficulty =
          subject.code === 'MATH' || subject.code === 'PC'
            ? -0.4
            : subject.code === 'EPS'
              ? 1.1
              : 0;
        const sequence = [
          {
            type: 'interrogation' as const,
            date: addDays(
              atIso(trimester.start),
              17 + Math.floor(random() * 12),
            ),
            weight: 0.86,
          },
          {
            type: 'devoir' as const,
            date: addDays(
              atIso(trimester.start),
              42 + Math.floor(random() * 10),
            ),
            weight: 1,
          },
          {
            type: 'composition' as const,
            date: atIso(trimester.composition),
            weight: 1.12,
          },
        ];
        for (const evalItem of sequence) {
          if (evalItem.date > END_DATE) continue;
          const variance = (random() - 0.5) * 3.2;
          const note = round2(
            clamp(
              (base +
                trimesterBoost +
                monthBoost +
                subjectDifficulty -
                absencePenalty +
                variance) *
                evalItem.weight,
              3,
              19.25,
            ),
          );
          docs.push({
            ecoleId: ECOLE_ID,
            eleveId: eleve._id,
            sectionId: eleve.sectionId,
            matiere: subject.libelle,
            type: evalItem.type,
            note,
            bareme: 20,
            coefficient: subject.coefficient,
            trimestre: trimester.key,
            anneeScol: ANNEE_SCOL,
            dateEval: evalItem.date,
            commentaire: buildEvaluationComment(note, trimester.key),
            saisiPar: teacher._id,
            sourceDemo: MARKER,
          });
          const key = monthKey(evalItem.date);
          byMonth.set(key, [...(byMonth.get(key) ?? []), note]);
        }
      }
      if (section.niveau === 'Tle' && atIso('2026-04-20') <= END_DATE) {
        const dominant = subjectsFor(section)[0];
        const teacher = teacherForSubject(dominant, teachersByEmail);
        const note = round2(
          clamp(base + 1.4 - absencePenalty + (random() - 0.5) * 2.2, 4, 19),
        );
        docs.push({
          ecoleId: ECOLE_ID,
          eleveId: eleve._id,
          sectionId: eleve.sectionId,
          matiere: dominant.libelle,
          type: 'examen_blanc',
          note,
          bareme: 20,
          coefficient: dominant.coefficient,
          trimestre: 'T3',
          anneeScol: ANNEE_SCOL,
          dateEval: atIso('2026-04-20'),
          commentaire: 'Simulation examen blanc integree au pilotage annuel.',
          saisiPar: teacher._id,
          sourceDemo: MARKER,
        });
        byMonth.set('2026-04', [...(byMonth.get('2026-04') ?? []), note]);
      }
    }
  }

  const averageByMonth = new Map<string, number>();
  for (const [key, notes] of byMonth.entries()) {
    averageByMonth.set(
      key,
      round2(
        notes.reduce((sum, value) => sum + value, 0) /
          Math.max(1, notes.length),
      ),
    );
  }

  return { docs, averageByMonth };
}

function buildEvaluationComment(
  note: number,
  trimester: 'T1' | 'T2' | 'T3',
): string {
  if (note >= 15) return `Tres bon niveau au ${trimester}, a maintenir.`;
  if (note >= 12)
    return `Resultat solide au ${trimester}, progression reguliere.`;
  if (note >= 10) return `Acquis fragiles au ${trimester}, suivi conseille.`;
  return `Difficulte reperee au ${trimester}, remediation necessaire.`;
}

function buildFeesAndPayments(
  eleves: EleveDoc[],
  teachersByEmail: Map<string, TeacherDoc>,
): {
  frais: LeanDoc[];
  paiements: LeanDoc[];
  recoveryByMonth: Map<string, number>;
} {
  const frais: LeanDoc[] = [];
  const paiements: LeanDoc[] = [];
  const recoveryByMonth = new Map<string, number>();
  const cantine =
    teachersByEmail.get('cantine@demo-doniso.ci') ??
    teachersByEmail.values().next().value;
  const months = [
    '2025-09',
    '2025-10',
    '2025-11',
    '2025-12',
    '2026-01',
    '2026-02',
    '2026-03',
    '2026-04',
    '2026-05',
  ];
  let receiptIndex = 1;

  for (const month of months) {
    if (atIso(`${month}-01`) > END_DATE) continue;
    let dueMonth = 0;
    let paidMonth = 0;
    const rate = MONTH_RATES[month]?.recovery ?? 0.8;
    for (const eleve of eleves) {
      const isCantine =
        Boolean(eleve.inscritCantine) ||
        Number.parseInt(eleve._id.toString().slice(-2), 16) % 100 < 68;
      if (!isCantine) continue;
      const amount = 8500;
      const paid = chance(rate) ? amount : chance(0.55) ? 5000 : 0;
      const fraisId = new Types.ObjectId();
      dueMonth += amount;
      paidMonth += paid;
      frais.push({
        _id: fraisId,
        ecoleId: ECOLE_ID,
        eleveId: eleve._id,
        libelle: `Cantine ${month}`,
        type: 'CANTINE',
        montantDu: amount,
        montantPaye: paid,
        statut: paid >= amount ? 'SOLDE' : paid > 0 ? 'PARTIEL' : 'IMPAYE',
        anneeScol: ANNEE_SCOL,
        dateEcheance: atIso(`${month}-10`),
        sourceDemo: MARKER,
      });
      if (paid > 0) {
        paiements.push({
          ecoleId: ECOLE_ID,
          fraisId,
          eleveId: eleve._id,
          montant: paid,
          modePaiement: chance(0.66) ? 'MOBILE_MONEY' : 'ESPECES',
          reference: `MM-${month.replace('-', '')}-${receiptIndex.toString().padStart(5, '0')}`,
          saisiPar: String(cantine._id),
          numeroRecu: `DAN-${month.replace('-', '')}-${receiptIndex.toString().padStart(5, '0')}`,
          sourceDemo: MARKER,
          date: atIso(
            `${month}-${String(5 + (receiptIndex % 18)).padStart(2, '0')}`,
          ),
        });
        receiptIndex += 1;
      }
    }
    recoveryByMonth.set(
      month,
      dueMonth > 0 ? round2((paidMonth / dueMonth) * 100) : 0,
    );
  }
  return { frais, paiements, recoveryByMonth };
}

function buildMessageDocs(
  eleves: EleveDoc[],
  sectionsById: Map<string, SectionDoc>,
  teachersByEmail: Map<string, TeacherDoc>,
): { messages: LeanDoc[]; notifications: LeanDoc[] } {
  const messages: LeanDoc[] = [];
  const notifications: LeanDoc[] = [];
  const expireAt = addDays(END_DATE, 365);
  const notifExpireAt = addDays(END_DATE, 90);
  const vieScolaire =
    teachersByEmail.get('vie-scolaire@demo-doniso.ci') ??
    teachersByEmail.values().next().value;

  const sampled = eleves.filter((_, index) => index % 3 === 0).slice(0, 80);
  for (const eleve of sampled) {
    const parentId = eleve.parentIds?.[0] ?? eleve.parentId;
    if (!parentId) continue;
    const section = sectionsById.get(eleve.sectionId.toString());
    const teacherId = id(section?.enseignantId ?? vieScolaire._id);
    const date = pick([
      '2025-10-06',
      '2025-11-14',
      '2026-01-19',
      '2026-03-10',
      '2026-05-06',
    ]);
    const teacherMessage = pick([
      `Bonjour, le suivi Doniso montre une progression reguliere de ${eleve.prenom}. Merci de maintenir le rythme a la maison.`,
      `Bonjour, une absence de ${eleve.prenom} est a regulariser dans Doniso.`,
      `Bonjour, le menu cantine et le repas de ${eleve.prenom} sont consultables dans votre espace parent.`,
      `Bonjour, les notes recentes de ${eleve.prenom} sont disponibles avec les commentaires de l enseignant.`,
    ]);
    const messageId = new Types.ObjectId();
    messages.push({
      _id: messageId,
      ecoleId: ECOLE_ID,
      expediteurId: teacherId,
      destinataireId: id(parentId),
      sujet: pick([
        'Suivi scolaire',
        'Absence / justificatif',
        'Cantine',
        'Evaluation',
      ]),
      corps: encrypt(teacherMessage),
      lu: chance(0.62),
      expireAt,
      sourceDemo: MARKER,
      createdAt: atHour(date, 17),
    });
    notifications.push({
      ecoleId: ECOLE_ID,
      destinataireId: id(parentId),
      type: 'NOUVEAU_MESSAGE',
      priorite: teacherMessage.includes('absence') ? 'IMPORTANTE' : 'NORMALE',
      titre: `Message - ${eleve.prenom} ${eleve.nom}`,
      corps: 'Un nouveau message ecole-famille est disponible.',
      ressourceId: messageId,
      dedupeKey: `${MARKER}:message:${messageId}`,
      lue: chance(0.48),
      expireAt: notifExpireAt,
      sourceDemo: MARKER,
      createdAt: atHour(date, 17, 5),
    });
  }

  return { messages, notifications };
}

function buildSnapshots(
  statsByMonth: Map<
    string,
    {
      sessions: number;
      present: number;
      absent: number;
      justified: number;
      meals: number;
    }
  >,
  averageByMonth: Map<string, number>,
  recoveryByMonth: Map<string, number>,
): LeanDoc[] {
  const snapshots: LeanDoc[] = [];
  const months = Array.from(
    new Set([
      ...statsByMonth.keys(),
      ...averageByMonth.keys(),
      ...recoveryByMonth.keys(),
    ]),
  ).sort();
  for (const month of months) {
    const stats = statsByMonth.get(month) ?? {
      sessions: 0,
      present: 0,
      absent: 0,
      justified: 0,
      meals: 0,
    };
    const activeSessions = stats.sessions || 1;
    const tauxPresence = round2(
      ((stats.present + stats.justified) / activeSessions) * 100,
    );
    snapshots.push({
      ecoleId: ECOLE_ID,
      mois: month,
      anneeScol: ANNEE_SCOL,
      sourceDemo: MARKER,
      generatedAt: atIso(`${month}-28`),
      kpis: {
        tauxPresence,
        absencesNonJustifiees: stats.absent,
        absencesJustifiees: stats.justified,
        repasCantine: stats.meals,
        moyenneGenerale: averageByMonth.get(month) ?? null,
        recouvrementFrais: recoveryByMonth.get(month) ?? null,
      },
      series: [
        { label: 'Presence', value: tauxPresence },
        { label: 'Absences non justifiees', value: stats.absent },
        { label: 'Repas cantine', value: stats.meals },
        { label: 'Moyenne generale', value: averageByMonth.get(month) ?? 0 },
        { label: 'Recouvrement frais', value: recoveryByMonth.get(month) ?? 0 },
      ],
    });
  }
  return snapshots;
}

async function cleanMarkerData(): Promise<void> {
  await Promise.all([
    Evaluation.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: MARKER }),
    EmploiDuTemps.deleteMany({ ecoleId: ECOLE_ID }),
    Evenement.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: MARKER }),
    Message.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: MARKER }),
    Notification.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: MARKER }),
    Frais.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: MARKER }),
    Paiement.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: MARKER }),
    CantineMenu.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: MARKER }),
    JustificatifAbsence.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: MARKER }),
    PilotageSnapshot.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: MARKER }),
    TeacherProfile.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: MARKER }),
  ]);
}

function printSummary(schoolName: string, counters: SummaryCounters): void {
  console.log(`Seed longitudinal Danane pret pour: ${schoolName}`);
  console.log(`Periode: ${START_ISO} -> ${toArg}${dryRun ? ' (dry-run)' : ''}`);
  console.table({
    enseignants: counters.teachers,
    jours_ecole: counters.schoolDays,
    jours_conges: counters.holidayDays,
    creneaux_edt: counters.timetable,
    presences_sessions: counters.presences,
    absences: counters.absences,
    justifiees: counters.justified,
    justificatifs: counters.justificatifs,
    repas_cantine_enfants: counters.cantineMeals,
    menus_cantine: counters.cantineMenus,
    evaluations: counters.evaluations,
    evenements: counters.events,
    messages: counters.messages,
    notifications: counters.notifications,
    frais: counters.frais,
    paiements: counters.paiements,
    snapshots_pilotage: counters.snapshots,
  });
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);

  const school = await School.findById(ECOLE_ID).lean<LeanDoc | null>();
  if (!school) throw new Error(`Ecole introuvable: ${ecoleIdArg}`);

  const sections = await Section.find({
    ecoleId: ECOLE_ID,
    anneeScol: ANNEE_SCOL,
    active: { $ne: false },
  })
    .sort({ niveau: 1, serie: 1, nom: 1 })
    .lean<SectionDoc[]>();
  const eleves = await Eleve.find({ ecoleId: ECOLE_ID, actif: { $ne: false } })
    .sort({ nom: 1, prenom: 1 })
    .lean<EleveDoc[]>();

  if (sections.length === 0 || eleves.length === 0) {
    throw new Error(
      `Aucune classe/eleve actif pour ${ecoleIdArg}. Lance d abord seed:danane-presentation.`,
    );
  }

  const teachersByEmail = await ensureTeachers(!dryRun);
  const actorId =
    teachersByEmail.get('vie-scolaire@demo-doniso.ci')?._id ??
    teachersByEmail.values().next().value._id;
  const sectionsById = new Map(
    sections.map((section) => [section._id.toString(), section]),
  );
  const elevesRattaches = eleves.filter(
    (eleve) => eleve.sectionId && sectionsById.has(eleve.sectionId.toString()),
  );
  if (elevesRattaches.length === 0) {
    throw new Error(
      `Aucun eleve actif rattache aux classes ${ANNEE_SCOL} pour ${ecoleIdArg}.`,
    );
  }
  const schoolDays = getSchoolDays();
  const holidayDays = HOLIDAYS.reduce(
    (sum, holiday) =>
      sum +
      daysBetween(holiday.start, holiday.end).filter(
        (day) => !isWeekend(atIso(day)),
      ).length,
    0,
  );
  const timetableDocs = buildTimetableDocs(sections, teachersByEmail);
  const menuDocs = buildMenus(schoolDays);
  const menuDbDocs = menuDocs.map((menu) => ({
    ecoleId: ECOLE_ID,
    date: menu.date,
    semaine: menu.semaine,
    platPrincipal: menu.platPrincipal,
    accompagnement: menu.accompagnement,
    dessert: menu.dessert,
    boisson: menu.boisson,
    menuCantine: menu.menuCantine,
    nutritionScore: menu.nutritionScore,
    sourceDemo: MARKER,
  }));
  const menusByDate = new Map(menuDocs.map((menu) => [menu.date, menu]));
  const eventDocs = buildEventDocs(sections, actorId);
  const presenceBuild = buildPresenceAndVqOps(
    elevesRattaches,
    sectionsById,
    schoolDays,
    menusByDate,
    teachersByEmail,
  );
  const evaluationBuild = buildEvaluationDocs(
    elevesRattaches,
    sectionsById,
    teachersByEmail,
    presenceBuild.absenceByStudent,
  );
  const feesBuild = buildFeesAndPayments(elevesRattaches, teachersByEmail);
  const messagesBuild = buildMessageDocs(
    elevesRattaches,
    sectionsById,
    teachersByEmail,
  );
  const snapshots = buildSnapshots(
    presenceBuild.statsByMonth,
    evaluationBuild.averageByMonth,
    feesBuild.recoveryByMonth,
  );

  const counters: SummaryCounters = {
    teachers: teachersByEmail.size,
    schoolDays: schoolDays.length,
    holidayDays,
    timetable: timetableDocs.length,
    presences: presenceBuild.counters.presences,
    absences: presenceBuild.counters.absences,
    justified: presenceBuild.counters.justified,
    cantineMeals: presenceBuild.counters.cantineMeals,
    cantineMenus: menuDbDocs.length,
    evaluations: evaluationBuild.docs.length,
    events: eventDocs.length,
    messages: messagesBuild.messages.length,
    notifications: messagesBuild.notifications.length,
    frais: feesBuild.frais.length,
    paiements: feesBuild.paiements.length,
    snapshots: snapshots.length,
    justificatifs: presenceBuild.counters.justificatifs,
  };

  if (!dryRun) {
    await cleanMarkerData();

    await insertChunks(EmploiDuTemps, timetableDocs);
    await insertChunks(CantineMenu, menuDbDocs);
    await insertChunks(Evenement, eventDocs);
    await insertChunks(Evaluation, evaluationBuild.docs);
    await insertChunks(Frais, feesBuild.frais);
    await insertChunks(Paiement, feesBuild.paiements);
    await insertChunks(Message, messagesBuild.messages);
    await insertChunks(Notification, messagesBuild.notifications);
    await insertChunks(JustificatifAbsence, presenceBuild.justificatifs);
    await insertChunks(PilotageSnapshot, snapshots);
    await bulkUpsert(Presence, presenceBuild.presenceOps);
    await bulkUpsert(VieQuotidienne, presenceBuild.vqOps);

    await TeacherProfile.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: MARKER });
    await insertChunks(
      TeacherProfile,
      Array.from(teachersByEmail.values()).map((teacher) => ({
        ecoleId: ECOLE_ID,
        enseignantId: teacher._id,
        statutEmploi: 'CDI',
        diplomes: [
          {
            niveau: 'master',
            institution: 'ENS Abidjan',
            anneeObtention: 2019,
            intitule: teacher.matieres.join(', '),
          },
        ],
        specialisation: teacher.matieres.join(', '),
        anneeExperience: 6 + Math.floor(random() * 12),
        dateEmbauche: atIso('2020-09-01'),
        diplomePrincipal: 'master',
        sourceDemo: MARKER,
      })),
    );
  }

  printSummary(String(school.nom ?? 'Lycee Danane'), counters);
}

main()
  .catch((error: Error) => {
    console.error(error.stack ?? error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
