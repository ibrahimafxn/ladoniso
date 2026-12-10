/**
 * Seed de presentation pour une ecole maternelle/primaire.
 *
 * Usage:
 *   npm run seed:coccinelle-presentation -- <ecoleId|nom_ou_partie_du_nom> [--to=YYYY-MM-DD] [--compact] [--dry-run]
 *
 * Objectif:
 * - prendre une ecole existante (ex: La Coccinelle Montessori)
 * - la replacer en type maternelle_primaire
 * - alimenter une annee scolaire complete depuis la rentree de septembre
 * - couvrir agenda, communications parents-ecole, acquis, evaluations,
 *   presence, cantine, frais, paiements, appreciations et pilotage.
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose, { Types } from 'mongoose';
import { hash } from 'bcryptjs';
import * as crypto from 'crypto';
import { spawnSync } from 'child_process';
import path from 'path';
import { PRENOMS_F, PRENOMS_M, NOMS } from './lib/noms-ivoiriens';
import { requireSeedPassword } from './lib/seed-credentials';

if (process.env.NODE_ENV === 'production') {
  console.error('Refus d execution: NODE_ENV=production.');
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const ANNEE_SCOL = '2025-2026';
const MARKER = 'coccinelle-presentation-2025-2026';
const START_ISO = '2025-09-08';
const DEFAULT_TO_ISO = new Date().toISOString().slice(0, 10);
// SEC-FIX : mot de passe lu depuis l'environnement (jamais versionné).
const DEMO_PASSWORD = requireSeedPassword('DEMO_SEED_PASSWORD');

const args = process.argv.slice(2);
const selectorArg = args.find((arg) => !arg.startsWith('--'));
const dryRun = args.includes('--dry-run');
const compactMode = args.includes('--compact');
const toArg =
  args.find((arg) => arg.startsWith('--to='))?.split('=')[1] ?? DEFAULT_TO_ISO;

if (!/^\d{4}-\d{2}-\d{2}$/.test(toArg)) {
  console.error('--to doit etre au format YYYY-MM-DD');
  process.exit(1);
}

const School = mongoose.model(
  'CoccinelleSchool',
  new mongoose.Schema({}, { collection: 'schools', strict: false }),
);
const User = mongoose.model(
  'CoccinelleUser',
  new mongoose.Schema({}, { collection: 'users', strict: false }),
);
const Section = mongoose.model(
  'CoccinelleSection',
  new mongoose.Schema({}, { collection: 'sections', strict: false }),
);
const Eleve = mongoose.model(
  'CoccinelleEleve',
  new mongoose.Schema({}, { collection: 'eleves', strict: false }),
);
const Presence = mongoose.model(
  'CoccinellePresence',
  new mongoose.Schema({}, { collection: 'presences', strict: false }),
);
const VieQuotidienne = mongoose.model(
  'CoccinelleVieQuotidienne',
  new mongoose.Schema({}, { collection: 'vie_quotidienne', strict: false }),
);
const Evaluation = mongoose.model(
  'CoccinelleEvaluation',
  new mongoose.Schema({}, { collection: 'evaluations', strict: false }),
);
const Acquis = mongoose.model(
  'CoccinelleAcquis',
  new mongoose.Schema({}, { collection: 'acquis', strict: false }),
);
const Evenement = mongoose.model(
  'CoccinelleEvenement',
  new mongoose.Schema({}, { collection: 'evenements', strict: false }),
);
const Message = mongoose.model(
  'CoccinelleMessage',
  new mongoose.Schema({}, { collection: 'messages', strict: false }),
);
const Appreciation = mongoose.model(
  'CoccinelleAppreciation',
  new mongoose.Schema({}, { collection: 'appreciations', strict: false }),
);
const Notification = mongoose.model(
  'CoccinelleNotification',
  new mongoose.Schema({}, { collection: 'notifications', strict: false }),
);
const Frais = mongoose.model(
  'CoccinelleFrais',
  new mongoose.Schema({}, { collection: 'frais', strict: false }),
);
const Paiement = mongoose.model(
  'CoccinellePaiement',
  new mongoose.Schema({}, { collection: 'paiements', strict: false }),
);
const JustificatifAbsence = mongoose.model(
  'CoccinelleJustificatifAbsence',
  new mongoose.Schema(
    {},
    { collection: 'justificatifs_absence', strict: false },
  ),
);
const PilotageSnapshot = mongoose.model(
  'CoccinellePilotageSnapshot',
  new mongoose.Schema({}, { collection: 'pilotage_snapshots', strict: false }),
);
const TeacherProfile = mongoose.model(
  'CoccinelleTeacherProfile',
  new mongoose.Schema({}, { collection: 'teacher_profiles', strict: false }),
);
const PortfolioItem = mongoose.model(
  'CoccinellePortfolioItem',
  new mongoose.Schema({}, { collection: 'portfolio_items', strict: false }),
);
const CantineMenu = mongoose.model(
  'CoccinelleCantineMenu',
  new mongoose.Schema({}, { collection: 'cantine_menus', strict: false }),
);
const EcoleProgramme = mongoose.model(
  'CoccinelleEcoleProgramme',
  new mongoose.Schema({}, { collection: 'ecole_programmes', strict: false }),
);

type LeanDoc = Record<string, unknown>;

type SectionDoc = {
  _id: Types.ObjectId;
  nom: string;
  niveau: string;
  serie: string | null;
  enseignantId: Types.ObjectId;
};

type EleveDoc = {
  _id: Types.ObjectId;
  sectionId: Types.ObjectId;
  niveau: string;
  parentId: Types.ObjectId;
  enseignantId: Types.ObjectId;
  prenom: string;
  nom: string;
  inscritCantine: boolean;
};

type SubjectDef = {
  code: string;
  libelle: string;
  coefficient: number;
  horaireHebdo: number;
  couleur: string;
};

type ReferentielCompetenceDoc = {
  niveau: string;
  domaine: string;
  libelle: string;
  ordre: number;
};

type AcquisLevelProfile = {
  total: number;
  quotas: Record<string, number>;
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
  evaluations: number;
  acquis: number;
  events: number;
  messages: number;
  notifications: number;
  frais: number;
  paiements: number;
  snapshots: number;
  appreciations: number;
  justificatifs: number;
  portfolio: number;
  programmes: number;
  menus: number;
};

const MATERNELLE_LEVELS = ['TPS', 'PS', 'MS', 'GS'] as const;
const PRIMAIRE_LEVELS = ['CP1', 'CP2', 'CE1', 'CE2', 'CM1', 'CM2'] as const;

const SECTION_PLAN: Array<{
  niveau: string;
  effectifMin: number;
  effectifMax: number;
}> = [
  { niveau: 'TPS', effectifMin: 12, effectifMax: 14 },
  { niveau: 'PS', effectifMin: 14, effectifMax: 16 },
  { niveau: 'MS', effectifMin: 16, effectifMax: 18 },
  { niveau: 'GS', effectifMin: 16, effectifMax: 20 },
  { niveau: 'CP1', effectifMin: 18, effectifMax: 22 },
  { niveau: 'CP2', effectifMin: 18, effectifMax: 22 },
  { niveau: 'CE1', effectifMin: 18, effectifMax: 22 },
  { niveau: 'CE2', effectifMin: 18, effectifMax: 24 },
  { niveau: 'CM1', effectifMin: 18, effectifMax: 24 },
  { niveau: 'CM2', effectifMin: 18, effectifMax: 24 },
];

const SUBJECTS_MATERNELLE: SubjectDef[] = [
  {
    code: 'LANG',
    libelle: 'Langage',
    coefficient: 1,
    horaireHebdo: 5,
    couleur: '#2563eb',
  },
  {
    code: 'MATH',
    libelle: 'Maths Montessori',
    coefficient: 1,
    horaireHebdo: 4,
    couleur: '#7c3aed',
  },
  {
    code: 'EVEIL',
    libelle: 'Eveil du monde',
    coefficient: 1,
    horaireHebdo: 3,
    couleur: '#16a34a',
  },
  {
    code: 'MOT',
    libelle: 'Motricite',
    coefficient: 1,
    horaireHebdo: 3,
    couleur: '#dc2626',
  },
  {
    code: 'ART',
    libelle: 'Arts plastiques',
    coefficient: 1,
    horaireHebdo: 2,
    couleur: '#db2777',
  },
  {
    code: 'VIE',
    libelle: 'Vie pratique',
    coefficient: 1,
    horaireHebdo: 2,
    couleur: '#ca8a04',
  },
  {
    code: 'CNT',
    libelle: 'Conte et bibliotheque',
    coefficient: 1,
    horaireHebdo: 2,
    couleur: '#0f766e',
  },
  {
    code: 'ANG',
    libelle: 'Anglais ludique',
    coefficient: 1,
    horaireHebdo: 2,
    couleur: '#0891b2',
  },
];

const SUBJECTS_PRIMAIRE: SubjectDef[] = [
  {
    code: 'FR',
    libelle: 'Francais',
    coefficient: 4,
    horaireHebdo: 5,
    couleur: '#2563eb',
  },
  {
    code: 'MATH',
    libelle: 'Mathematiques',
    coefficient: 4,
    horaireHebdo: 6,
    couleur: '#7c3aed',
  },
  {
    code: 'SCI',
    libelle: 'Sciences',
    coefficient: 2,
    horaireHebdo: 3,
    couleur: '#16a34a',
  },
  {
    code: 'HG',
    libelle: 'Histoire-Geographie',
    coefficient: 2,
    horaireHebdo: 3,
    couleur: '#ca8a04',
  },
  {
    code: 'ANG',
    libelle: 'Anglais',
    coefficient: 2,
    horaireHebdo: 3,
    couleur: '#0891b2',
  },
  {
    code: 'EDHC',
    libelle: 'EDHC',
    coefficient: 1,
    horaireHebdo: 2,
    couleur: '#475569',
  },
  {
    code: 'ART',
    libelle: 'Arts plastiques',
    coefficient: 1,
    horaireHebdo: 2,
    couleur: '#db2777',
  },
  {
    code: 'EPS',
    libelle: 'EPS',
    coefficient: 1,
    horaireHebdo: 2,
    couleur: '#dc2626',
  },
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
    justified: 0.5,
    meal: 0.58,
    recovery: 0.56,
    scoreBoost: 0,
  },
  '2025-10': {
    absence: 0.052,
    justified: 0.58,
    meal: 0.6,
    recovery: 0.61,
    scoreBoost: 0.12,
  },
  '2025-11': {
    absence: 0.078,
    justified: 0.62,
    meal: 0.63,
    recovery: 0.64,
    scoreBoost: 0.22,
  },
  '2025-12': {
    absence: 0.065,
    justified: 0.67,
    meal: 0.66,
    recovery: 0.69,
    scoreBoost: 0.35,
  },
  '2026-01': {
    absence: 0.07,
    justified: 0.7,
    meal: 0.67,
    recovery: 0.72,
    scoreBoost: 0.5,
  },
  '2026-02': {
    absence: 0.096,
    justified: 0.74,
    meal: 0.68,
    recovery: 0.75,
    scoreBoost: 0.62,
  },
  '2026-03': {
    absence: 0.06,
    justified: 0.78,
    meal: 0.7,
    recovery: 0.8,
    scoreBoost: 0.84,
  },
  '2026-04': {
    absence: 0.046,
    justified: 0.81,
    meal: 0.71,
    recovery: 0.84,
    scoreBoost: 1.0,
  },
  '2026-05': {
    absence: 0.036,
    justified: 0.84,
    meal: 0.72,
    recovery: 0.88,
    scoreBoost: 1.1,
  },
};

const TRIMESTERS = [
  {
    key: 'T1' as const,
    start: '2025-09-08',
    end: '2025-11-28',
    composition: '2025-11-24',
  },
  {
    key: 'T2' as const,
    start: '2025-12-01',
    end: '2026-02-27',
    composition: '2026-02-23',
  },
  {
    key: 'T3' as const,
    start: '2026-03-02',
    end: '2026-05-23',
    composition: '2026-05-18',
  },
];

const GLOBAL_EVENTS = [
  [
    '2025-09-08',
    'Rentree des classes',
    'Accueil des familles, installation des enfants et reprise progressive des routines.',
    'REUNION',
  ],
  [
    '2025-09-19',
    'Atelier d integration TPS / PS',
    'Temps d accompagnement des plus petits et des nouveaux inscrits.',
    'ACTIVITE',
  ],
  [
    '2025-10-04',
    'Reunion de rentree parents',
    'Presentation du calendrier, des regles de vie et du suivi scolaire.',
    'REUNION',
  ],
  [
    '2025-11-15',
    'Semaine des apprentissages Montessori',
    'Ouverture des ateliers de langage, motricite et vie pratique.',
    'ACTIVITE',
  ],
  [
    '2025-12-13',
    'Spectacle de Noel et exposition',
    'Restitution des productions des enfants et partage avec les familles.',
    'ACTIVITE',
  ],
  [
    '2026-01-17',
    'Bilan pedagogique du premier semestre',
    'Point sur l assiduite, les acquis et les besoins de remobilisation.',
    'REUNION',
  ],
  [
    '2026-02-07',
    'Sortie pedagogique',
    'Visite culturelle et decouverte du monde pour les classes concernes.',
    'SORTIE',
  ],
  [
    '2026-03-21',
    'Journee portes ouvertes',
    'Accueil des familles et demonstration des ateliers de classe.',
    'ACTIVITE',
  ],
  [
    '2026-04-11',
    'Atelier sante et hygiene',
    'Education a la sante, au lavage des mains et au vivre ensemble.',
    'INTERVENANT',
  ],
  [
    '2026-05-09',
    'Remise des livrets et exposition des acquis',
    'Restitution de fin d annee et valorisation des progres des enfants.',
    'REUNION',
  ],
] as const;

const MATERNELLE_COMPETENCES: Record<
  string,
  Array<{ domaine: string; competence: string }>
> = {
  TPS: [
    { domaine: 'Langage', competence: 'Ecouter une consigne simple' },
    { domaine: 'Maths', competence: 'Distinguer un objet et plusieurs objets' },
    { domaine: 'Motricite', competence: 'Courir sans tomber' },
    { domaine: 'Vie de classe', competence: 'Dire bonjour et au revoir' },
  ],
  PS: [
    {
      domaine: 'Langage',
      competence: 'Comprendre une consigne simple en contexte',
    },
    { domaine: 'Maths', competence: 'Compter jusqu a 5' },
    { domaine: 'Motricite', competence: 'Se deplacer en equilibre' },
    { domaine: 'Vie de classe', competence: 'Respecter son tour' },
  ],
  MS: [
    { domaine: 'Langage', competence: 'Raconter un evenement vecu' },
    { domaine: 'Maths', competence: 'Compter jusqu a 10' },
    { domaine: 'Motricite', competence: 'Coordonner courir et attraper' },
    { domaine: 'Vie de classe', competence: 'Respecter les regles du groupe' },
  ],
  GS: [
    { domaine: 'Langage', competence: 'Reconnaître les lettres de son prenom' },
    { domaine: 'Maths', competence: 'Compter jusqu a 30' },
    { domaine: 'Motricite', competence: 'Enchainer courir et sauter' },
    {
      domaine: 'Vie de classe',
      competence: 'Etre autonome dans les taches quotidiennes',
    },
  ],
};

const APPRECIATIONS = [
  'Tres bon trimestre. L enfant participe avec plaisir et gagne en autonomie.',
  'Progression encourageante. Le travail a la maison reste a consolider.',
  'Comportement exemplaire et participation reguliere aux activites.',
  'Trimestre serieux. Les acquis sont solides et la progression est visible.',
  'Quelques absences ont freine la progression; le suivi familial est important.',
  'Bon travail d ensemble. Il faut maintenir la concentration en classe.',
];

let ECOLE_ID: Types.ObjectId;
let ECOLE_ID_STR = '';
let SCHOOL_NAME = '';
let random = Math.random;

function seedRandomFromText(value: string): void {
  let seed = 0;
  for (let i = 0; i < value.length; i++)
    seed = (seed * 31 + value.charCodeAt(i)) >>> 0;
  random = mulberry32(seed || 20260908);
}

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(items: T[]): T {
  return items[Math.floor(random() * items.length)];
}

function range(min: number, max: number): number {
  return Math.floor(random() * (max - min + 1)) + min;
}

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

function daysBetween(startIso: string, endIso: string): string[] {
  const out: string[] = [];
  for (
    let cursor = atIso(startIso);
    cursor <= atIso(endIso);
    cursor = addDays(cursor, 1)
  ) {
    out.push(iso(cursor));
  }
  return out;
}

function isWeekend(date: Date): boolean {
  return [0, 6].includes(date.getUTCDay());
}

function isHoliday(date: Date): boolean {
  const value = iso(date);
  return [
    // Calendrier officiel MENA Côte d'Ivoire 2025-2026 (arrêté).
    { start: '2025-10-28', end: '2025-11-02' }, // Congés de Toussaint
    { start: '2025-12-19', end: '2026-01-04' }, // Congés de Noël / nouvel an
    { start: '2026-02-17', end: '2026-02-22' }, // Congés de février
    { start: '2026-03-31', end: '2026-04-12' }, // Congés de Pâques
    { start: '2026-05-09', end: '2026-09-06' }, // Après fin des cours (8 mai) → grandes vacances
  ].some((holiday) => value >= holiday.start && value <= holiday.end);
}

function getSchoolDays(toIso: string): Date[] {
  const end = atIso(toIso);
  const out: Date[] = [];
  for (
    let cursor = atIso(START_ISO);
    cursor <= end;
    cursor = addDays(cursor, 1)
  ) {
    if (!isWeekend(cursor) && !isHoliday(cursor)) out.push(new Date(cursor));
  }
  return out;
}

function encrypt(value: string | null): string | null {
  if (!value) return null;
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

function cycleForNiveau(niveau: string): 'maternelle' | 'primaire' {
  return MATERNELLE_LEVELS.includes(
    niveau as (typeof MATERNELLE_LEVELS)[number],
  )
    ? 'maternelle'
    : 'primaire';
}

function subjectsFor(section: SectionDoc): SubjectDef[] {
  return cycleForNiveau(section.niveau) === 'maternelle'
    ? SUBJECTS_MATERNELLE
    : SUBJECTS_PRIMAIRE;
}

function evaluationSubjects(section: SectionDoc): SubjectDef[] {
  return cycleForNiveau(section.niveau) === 'primaire'
    ? SUBJECTS_PRIMAIRE.slice(0, 6)
    : [];
}

function note(base: number): number {
  const value = base + (random() - 0.5) * 5.8;
  return Math.round(Math.max(3, Math.min(19.5, value)) * 100) / 100;
}

function baseScore(eleve: EleveDoc, section: SectionDoc): number {
  const levelBoost = cycleForNiveau(section.niveau) === 'maternelle' ? 0 : 1.2;
  const raw = Number.parseInt(eleve._id.toString().slice(-4), 16);
  return 10.2 + (raw % 28) / 10 + levelBoost;
}

function buildPresenceNote(statut: string, dayIso: string): string | null {
  if (statut === 'absent')
    return pick([
      'Absence a verifier',
      'Parent a contacter',
      `Absence a regulariser (${dayIso})`,
    ]);
  if (statut === 'justifie')
    return pick([
      'Justificatif parent recu',
      'Motif familial signale',
      'Certificat medical recu',
    ]);
  if (statut === 'cantine') return 'Repas cantine enregistre';
  return null;
}

function buildCompetenceNote(niveau: string): string {
  if (niveau === 'acquis') return 'Competence maitrisee et consolidee.';
  if (niveau === 'en_cours') return 'Competence en cours d acquisition.';
  return 'Competence non evaluee a ce stade.';
}

function hashSeed(value: string): number {
  let seed = 2166136261;
  for (let i = 0; i < value.length; i++) {
    seed ^= value.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  return seed >>> 0;
}

function shuffleWithSeed<T>(items: T[], seedValue: string): T[] {
  const rng = mulberry32(hashSeed(seedValue));
  const output = [...items];
  for (let i = output.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [output[i], output[j]] = [output[j], output[i]];
  }
  return output;
}

function targetAcquisCount(niveau: string): number {
  if (niveau === 'TPS') return 8;
  if (niveau === 'PS') return 10;
  if (niveau === 'MS') return 12;
  return 14;
}

function targetPrimaryAcquisCount(niveau: string): number {
  if (niveau === 'CP1') return 8;
  if (niveau === 'CP2') return 9;
  if (niveau === 'CE1') return 10;
  if (niveau === 'CE2') return 11;
  if (niveau === 'CM1') return 12;
  return 13;
}

const ACQUIS_DOMAIN_ORDER = [
  'Langage',
  'Mathématiques',
  'Activités artistiques',
  'Éducation physique',
  'Découverte du monde',
  'Comportement / Vie de classe',
];

const ACQUIS_LEVEL_PROFILES: Record<string, AcquisLevelProfile> = {
  TPS: {
    total: 8,
    quotas: {
      Langage: 2,
      Mathématiques: 1,
      'Activités artistiques': 1,
      'Éducation physique': 1,
      'Découverte du monde': 1,
      'Comportement / Vie de classe': 2,
    },
  },
  PS: {
    total: 10,
    quotas: {
      Langage: 2,
      Mathématiques: 2,
      'Activités artistiques': 1,
      'Éducation physique': 1,
      'Découverte du monde': 2,
      'Comportement / Vie de classe': 2,
    },
  },
  MS: {
    total: 12,
    quotas: {
      Langage: 3,
      Mathématiques: 3,
      'Activités artistiques': 1,
      'Éducation physique': 1,
      'Découverte du monde': 2,
      'Comportement / Vie de classe': 2,
    },
  },
  GS: {
    total: 14,
    quotas: {
      Langage: 3,
      Mathématiques: 4,
      'Activités artistiques': 1,
      'Éducation physique': 2,
      'Découverte du monde': 2,
      'Comportement / Vie de classe': 2,
    },
  },
};

const PRIMARY_ACQUIS_LEVEL_PROFILES: Record<string, AcquisLevelProfile> = {
  CP1: {
    total: 8,
    quotas: {},
  },
  CP2: {
    total: 9,
    quotas: {},
  },
  CE1: {
    total: 10,
    quotas: {},
  },
  CE2: {
    total: 11,
    quotas: {},
  },
  CM1: {
    total: 12,
    quotas: {},
  },
  CM2: {
    total: 13,
    quotas: {},
  },
};

const PRIMARY_ACQUIS_LIBRARY: Record<string, ReferentielCompetenceDoc[]> = {
  CP1: [
    {
      niveau: 'CP1',
      domaine: 'Français',
      ordre: 1,
      libelle: 'Lit des syllabes et des mots fréquents',
    },
    {
      niveau: 'CP1',
      domaine: 'Français',
      ordre: 2,
      libelle: 'Comprend une consigne écrite très simple',
    },
    {
      niveau: 'CP1',
      domaine: 'Mathématiques',
      ordre: 1,
      libelle: "Compte, compare et écrit les nombres jusqu'à 20",
    },
    {
      niveau: 'CP1',
      domaine: 'Mathématiques',
      ordre: 2,
      libelle: 'Résout des additions simples avec support',
    },
    {
      niveau: 'CP1',
      domaine: 'Sciences',
      ordre: 1,
      libelle: 'Observe et décrit son environnement proche',
    },
    {
      niveau: 'CP1',
      domaine: 'Histoire-Géographie',
      ordre: 1,
      libelle: "Se repère dans la journée, la semaine et l'école",
    },
    {
      niveau: 'CP1',
      domaine: 'Anglais',
      ordre: 1,
      libelle: 'Salue et se présente avec des formules simples',
    },
    {
      niveau: 'CP1',
      domaine: 'EDHC',
      ordre: 1,
      libelle: 'Respecte les règles de classe et travaille en groupe',
    },
    {
      niveau: 'CP1',
      domaine: 'Arts plastiques',
      ordre: 1,
      libelle: "Réalise une production à partir d'une consigne",
    },
    {
      niveau: 'CP1',
      domaine: 'EPS',
      ordre: 1,
      libelle: 'Coordonne course, saut et lancer dans un parcours',
    },
  ],
  CP2: [
    {
      niveau: 'CP2',
      domaine: 'Français',
      ordre: 1,
      libelle: 'Lit un court texte avec fluidité',
    },
    {
      niveau: 'CP2',
      domaine: 'Français',
      ordre: 2,
      libelle: 'Répond à des questions sur un texte court',
    },
    {
      niveau: 'CP2',
      domaine: 'Mathématiques',
      ordre: 1,
      libelle: "Maîtrise les nombres jusqu'à 50",
    },
    {
      niveau: 'CP2',
      domaine: 'Mathématiques',
      ordre: 2,
      libelle: 'Pose et résout des additions avec retenue simple',
    },
    {
      niveau: 'CP2',
      domaine: 'Sciences',
      ordre: 1,
      libelle: 'Trie des objets selon un critère observable',
    },
    {
      niveau: 'CP2',
      domaine: 'Histoire-Géographie',
      ordre: 1,
      libelle: 'Utilise un calendrier pour situer les événements',
    },
    {
      niveau: 'CP2',
      domaine: 'Anglais',
      ordre: 1,
      libelle: 'Comprend et exécute des consignes de classe en anglais',
    },
    {
      niveau: 'CP2',
      domaine: 'EDHC',
      ordre: 1,
      libelle: 'Participe à un échange sans couper la parole',
    },
    {
      niveau: 'CP2',
      domaine: 'Arts plastiques',
      ordre: 1,
      libelle: 'Compose une image simple avec plusieurs éléments',
    },
    {
      niveau: 'CP2',
      domaine: 'EPS',
      ordre: 1,
      libelle: 'Maintient son effort et respecte les règles du jeu',
    },
  ],
  CE1: [
    {
      niveau: 'CE1',
      domaine: 'Français',
      ordre: 1,
      libelle: "Lit un paragraphe et en dégage l'idée principale",
    },
    {
      niveau: 'CE1',
      domaine: 'Français',
      ordre: 2,
      libelle: 'Rédige quelques phrases cohérentes',
    },
    {
      niveau: 'CE1',
      domaine: 'Mathématiques',
      ordre: 1,
      libelle: 'Résout des additions et des soustractions posées',
    },
    {
      niveau: 'CE1',
      domaine: 'Mathématiques',
      ordre: 2,
      libelle: 'Utilise la multiplication comme addition répétée',
    },
    {
      niveau: 'CE1',
      domaine: 'Sciences',
      ordre: 1,
      libelle: 'Explique un phénomène simple observé en classe',
    },
    {
      niveau: 'CE1',
      domaine: 'Histoire-Géographie',
      ordre: 1,
      libelle: 'Situe sa commune et son pays sur une carte simple',
    },
    {
      niveau: 'CE1',
      domaine: 'Anglais',
      ordre: 1,
      libelle: 'Comprend et répond à des phrases simples en anglais',
    },
    {
      niveau: 'CE1',
      domaine: 'EDHC',
      ordre: 1,
      libelle: 'Respecte les règles communes et aide ses camarades',
    },
    {
      niveau: 'CE1',
      domaine: 'Arts plastiques',
      ordre: 1,
      libelle: 'Produit un travail soigné et expliqué',
    },
    {
      niveau: 'CE1',
      domaine: 'EPS',
      ordre: 1,
      libelle: 'Enchaîne des actions motrices dans un relais',
    },
    {
      niveau: 'CE1',
      domaine: 'Mathématiques',
      ordre: 3,
      libelle: 'Résout un problème simple en plusieurs étapes',
    },
    {
      niveau: 'CE1',
      domaine: 'Français',
      ordre: 3,
      libelle: 'Orthographie correctement les mots fréquents',
    },
  ],
  CE2: [
    {
      niveau: 'CE2',
      domaine: 'Français',
      ordre: 1,
      libelle: 'Lit avec aisance un texte narratif',
    },
    {
      niveau: 'CE2',
      domaine: 'Français',
      ordre: 2,
      libelle: 'Produits un texte court avec ponctuation',
    },
    {
      niveau: 'CE2',
      domaine: 'Mathématiques',
      ordre: 1,
      libelle: 'Pose et résout des opérations avec retenue',
    },
    {
      niveau: 'CE2',
      domaine: 'Mathématiques',
      ordre: 2,
      libelle: 'Résout des problèmes à données utiles et inutiles',
    },
    {
      niveau: 'CE2',
      domaine: 'Sciences',
      ordre: 1,
      libelle: 'Compare et classe selon des critères scientifiques',
    },
    {
      niveau: 'CE2',
      domaine: 'Histoire-Géographie',
      ordre: 1,
      libelle: "Lit un plan simple et se repère dans l'espace",
    },
    {
      niveau: 'CE2',
      domaine: 'Anglais',
      ordre: 1,
      libelle: 'Utilise des phrases courtes pour parler de lui',
    },
    {
      niveau: 'CE2',
      domaine: 'EDHC',
      ordre: 1,
      libelle: 'Participe à la vie du groupe avec autonomie',
    },
    {
      niveau: 'CE2',
      domaine: 'Arts plastiques',
      ordre: 1,
      libelle: 'Explique ses choix graphiques et colorés',
    },
    {
      niveau: 'CE2',
      domaine: 'EPS',
      ordre: 1,
      libelle: 'Contrôle ses gestes dans des situations variées',
    },
    {
      niveau: 'CE2',
      domaine: 'Sciences',
      ordre: 2,
      libelle: "Présente un petit compte rendu d'observation",
    },
  ],
  CM1: [
    {
      niveau: 'CM1',
      domaine: 'Français',
      ordre: 1,
      libelle: 'Comprend un texte plus long et en fait un résumé',
    },
    {
      niveau: 'CM1',
      domaine: 'Français',
      ordre: 2,
      libelle: 'Rédige un paragraphe structuré',
    },
    {
      niveau: 'CM1',
      domaine: 'Mathématiques',
      ordre: 1,
      libelle: 'Résout des problèmes multi-étapes',
    },
    {
      niveau: 'CM1',
      domaine: 'Mathématiques',
      ordre: 2,
      libelle: 'Maîtrise les opérations avec nombres entiers',
    },
    {
      niveau: 'CM1',
      domaine: 'Sciences',
      ordre: 1,
      libelle: "Formule une hypothèse et l'argumente",
    },
    {
      niveau: 'CM1',
      domaine: 'Histoire-Géographie',
      ordre: 1,
      libelle: 'Situe des repères chronologiques importants',
    },
    {
      niveau: 'CM1',
      domaine: 'Anglais',
      ordre: 1,
      libelle: "Comprend des échanges simples à l'oral",
    },
    {
      niveau: 'CM1',
      domaine: 'EDHC',
      ordre: 1,
      libelle: 'Prend des responsabilités dans le groupe classe',
    },
    {
      niveau: 'CM1',
      domaine: 'Arts plastiques',
      ordre: 1,
      libelle: 'Présente une réalisation personnelle aboutie',
    },
    {
      niveau: 'CM1',
      domaine: 'EPS',
      ordre: 1,
      libelle: 'Tient un effort sur la durée et coopère en équipe',
    },
    {
      niveau: 'CM1',
      domaine: 'Français',
      ordre: 3,
      libelle: 'Orthographie correctement les mots fréquents',
    },
    {
      niveau: 'CM1',
      domaine: 'Mathématiques',
      ordre: 3,
      libelle: 'Utilise les fractions simples dans des situations concrètes',
    },
  ],
  CM2: [
    {
      niveau: 'CM2',
      domaine: 'Français',
      ordre: 1,
      libelle: 'Lit et comprend un texte documentaire',
    },
    {
      niveau: 'CM2',
      domaine: 'Français',
      ordre: 2,
      libelle: 'Rédige un texte clair et organisé',
    },
    {
      niveau: 'CM2',
      domaine: 'Mathématiques',
      ordre: 1,
      libelle: 'Résout des problèmes complexes et justifie sa démarche',
    },
    {
      niveau: 'CM2',
      domaine: 'Mathématiques',
      ordre: 2,
      libelle: 'Maîtrise les opérations et les fractions usuelles',
    },
    {
      niveau: 'CM2',
      domaine: 'Sciences',
      ordre: 1,
      libelle: 'Explique une expérience et interprète les résultats',
    },
    {
      niveau: 'CM2',
      domaine: 'Histoire-Géographie',
      ordre: 1,
      libelle: "Situe des événements dans le temps et l'espace",
    },
    {
      niveau: 'CM2',
      domaine: 'Anglais',
      ordre: 1,
      libelle: 'Communique sur des situations de la vie quotidienne',
    },
    {
      niveau: 'CM2',
      domaine: 'EDHC',
      ordre: 1,
      libelle: 'Participe avec autonomie et sens des responsabilités',
    },
    {
      niveau: 'CM2',
      domaine: 'Arts plastiques',
      ordre: 1,
      libelle: 'Présente une production avec commentaire personnel',
    },
    {
      niveau: 'CM2',
      domaine: 'EPS',
      ordre: 1,
      libelle: 'Coordonne ses efforts dans une activité collective',
    },
    {
      niveau: 'CM2',
      domaine: 'Français',
      ordre: 3,
      libelle: "Produit une réponse argumentée à partir d'un texte",
    },
    {
      niveau: 'CM2',
      domaine: 'Mathématiques',
      ordre: 3,
      libelle: 'Utilise les mesures et les conversions simples',
    },
    {
      niveau: 'CM2',
      domaine: 'EDHC',
      ordre: 2,
      libelle: 'Respecte et explique les règles du vivre-ensemble',
    },
  ],
};

function selectAcquisCompetences(
  templates: ReferentielCompetenceDoc[],
  niveau: string,
  seedValue: string,
): ReferentielCompetenceDoc[] {
  const profile = ACQUIS_LEVEL_PROFILES[niveau] ?? ACQUIS_LEVEL_PROFILES.GS;
  const total = targetAcquisCount(niveau);
  const grouped = new Map<string, ReferentielCompetenceDoc[]>();
  for (const competence of templates) {
    const list = grouped.get(competence.domaine) ?? [];
    list.push(competence);
    grouped.set(competence.domaine, list);
  }

  const selected: ReferentielCompetenceDoc[] = [];
  const seen = new Set<string>();
  const take = (competence: ReferentielCompetenceDoc) => {
    const key = `${competence.domaine}::${competence.libelle}`;
    if (seen.has(key)) return;
    seen.add(key);
    selected.push(competence);
  };

  for (const domain of ACQUIS_DOMAIN_ORDER) {
    const quota = profile.quotas[domain] ?? 0;
    if (!quota) continue;
    const choices = grouped.get(domain) ?? [];
    const ordered = shuffleWithSeed(
      [...choices].sort((a, b) => a.ordre - b.ordre),
      `${seedValue}:${domain}:quota`,
    );
    for (const competence of ordered.slice(0, quota)) {
      take(competence);
    }
  }

  if (selected.length < profile.total) {
    const remaining = shuffleWithSeed(
      templates.slice().sort((a, b) => {
        const domainDiff =
          ACQUIS_DOMAIN_ORDER.indexOf(a.domaine) -
          ACQUIS_DOMAIN_ORDER.indexOf(b.domaine);
        return domainDiff !== 0 ? domainDiff : a.ordre - b.ordre;
      }),
      `${seedValue}:topup`,
    );
    for (const competence of remaining) {
      take(competence);
      if (selected.length >= profile.total) break;
    }
  }

  return selected
    .slice(0, Math.min(total, profile.total, templates.length))
    .sort((a, b) => {
      const domainDiff =
        ACQUIS_DOMAIN_ORDER.indexOf(a.domaine) -
        ACQUIS_DOMAIN_ORDER.indexOf(b.domaine);
      return domainDiff !== 0 ? domainDiff : a.ordre - b.ordre;
    });
}

function selectPrimaryAcquisCompetences(
  templates: ReferentielCompetenceDoc[],
  niveau: string,
  seedValue: string,
): ReferentielCompetenceDoc[] {
  const total =
    PRIMARY_ACQUIS_LEVEL_PROFILES[niveau]?.total ??
    targetPrimaryAcquisCount(niveau);
  const selected = shuffleWithSeed(templates, `${seedValue}:primary`).slice(
    0,
    Math.min(total, templates.length),
  );
  return selected.sort(
    (a, b) => a.ordre - b.ordre || a.domaine.localeCompare(b.domaine),
  );
}

function progressLevelForPeriod(
  period: '2025-S1' | '2025-S2' | '2026-S1',
  competence: ReferentielCompetenceDoc,
  eleve: EleveDoc,
  index: number,
): 'non_evalue' | 'en_cours' | 'acquis' {
  const baseSeed = hashSeed(
    `${eleve._id.toString()}:${competence.libelle}:${competence.domaine}:${competence.ordre}`,
  );
  const base = (baseSeed % 1000) / 1000 + (index % 5) * 0.015;
  const periodBoost =
    period === '2025-S1' ? 0 : period === '2025-S2' ? 0.18 : 0.36;
  const levelBoost =
    competence.niveau === 'GS'
      ? -0.02
      : competence.niveau === 'MS'
        ? 0.01
        : competence.niveau === 'PS'
          ? 0.04
          : 0.08;
  const orderBias = Math.max(0, 0.12 - (competence.ordre - 1) * 0.012);
  const total = base + periodBoost + levelBoost;
  const adjusted = total + orderBias;
  if (period === '2025-S1') {
    if (adjusted >= 0.7) return 'acquis';
    if (adjusted >= 0.32) return 'en_cours';
    return 'non_evalue';
  }
  if (period === '2025-S2') {
    if (adjusted >= 0.6) return 'acquis';
    if (adjusted >= 0.24) return 'en_cours';
    return 'non_evalue';
  }
  if (adjusted >= 0.52) return 'acquis';
  if (adjusted >= 0.18) return 'en_cours';
  return 'non_evalue';
}

function dateForPeriod(periode: '2025-S1' | '2025-S2' | '2026-S1'): string {
  if (periode === '2025-S1') return '2025-11-15';
  if (periode === '2025-S2') return '2026-02-15';
  return '2026-05-10';
}

async function resolveSchool(selector?: string) {
  let school: LeanDoc | null = null;
  if (selector && Types.ObjectId.isValid(selector)) {
    school = await School.findById(selector).lean<LeanDoc | null>();
  } else if (selector) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    school = await School.findOne({
      nom: new RegExp(escaped, 'i'),
    }).lean<LeanDoc | null>();
  } else {
    school = await School.findOne({
      nom: /coccinelle montessori/i,
    }).lean<LeanDoc | null>();
  }

  if (!school) {
    throw new Error(
      `Ecole introuvable: ${selector ?? 'La Coccinelle Montessori'}`,
    );
  }

  ECOLE_ID = new Types.ObjectId(String(school._id));
  ECOLE_ID_STR = ECOLE_ID.toString();
  SCHOOL_NAME = String(school.nom ?? 'Ecole cible');
  seedRandomFromText(ECOLE_ID_STR);
  return school;
}

async function loadReferentielCompetences(): Promise<
  Map<string, ReferentielCompetenceDoc[]>
> {
  const rows = (await mongoose.connection.db
    ?.collection('referentiel_competences')
    .find({ ecoleId: ECOLE_ID })
    .sort({ niveau: 1, domaine: 1, ordre: 1 })
    .toArray()) as ReferentielCompetenceDoc[] | undefined;

  const byNiveau = new Map<string, ReferentielCompetenceDoc[]>();
  for (const row of rows ?? []) {
    const list = byNiveau.get(row.niveau) ?? [];
    list.push({
      niveau: row.niveau,
      domaine: row.domaine,
      libelle: row.libelle,
      ordre: row.ordre ?? 0,
    });
    byNiveau.set(row.niveau, list);
  }
  return byNiveau;
}

async function runReferentielSeed(): Promise<void> {
  const script = path.resolve(__dirname, 'seed-referentiel.ts');
  const result = spawnSync(
    process.execPath,
    [
      '-r',
      'ts-node/register',
      '-r',
      'tsconfig-paths/register',
      script,
      ECOLE_ID_STR,
      '--force',
    ],
    {
      stdio: 'inherit',
      env: process.env,
    },
  );

  if (result.status !== 0) {
    throw new Error(`Seed du referentiel echoue (code ${result.status ?? 1}).`);
  }
}

async function cleanTargetSchool(): Promise<void> {
  await Promise.all([
    Section.deleteMany({ ecoleId: ECOLE_ID }),
    Eleve.deleteMany({ ecoleId: ECOLE_ID }),
    Presence.deleteMany({ ecoleId: ECOLE_ID }),
    VieQuotidienne.deleteMany({ ecoleId: ECOLE_ID }),
    Evaluation.deleteMany({ ecoleId: ECOLE_ID }),
    Acquis.deleteMany({ ecoleId: ECOLE_ID }),
    Evenement.deleteMany({ ecoleId: ECOLE_ID }),
    Message.deleteMany({ ecoleId: ECOLE_ID }),
    Appreciation.deleteMany({ ecoleId: ECOLE_ID }),
    Notification.deleteMany({ ecoleId: ECOLE_ID }),
    Frais.deleteMany({ ecoleId: ECOLE_ID }),
    Paiement.deleteMany({ ecoleId: ECOLE_ID }),
    JustificatifAbsence.deleteMany({ ecoleId: ECOLE_ID }),
    PilotageSnapshot.deleteMany({ ecoleId: ECOLE_ID }),
    TeacherProfile.deleteMany({ ecoleId: ECOLE_ID }),
    PortfolioItem.deleteMany({ ecoleId: ECOLE_ID }),
    CantineMenu.deleteMany({ ecoleId: ECOLE_ID }),
    EcoleProgramme.deleteMany({ ecoleId: ECOLE_ID }),
    User.deleteMany({
      ecoleId: ECOLE_ID_STR,
      roles: { $in: ['ENSEIGNANT', 'PARENT', 'ATSEM'] },
    }),
    mongoose.connection.db
      ?.collection('referentiel_competences')
      .deleteMany({ ecoleId: ECOLE_ID }),
  ]);
}

async function buildStructure(passwordHash: string, write = true) {
  const sectionDocs: SectionDoc[] = [];
  const teacherDocs: LeanDoc[] = [];
  const parentDocs: LeanDoc[] = [];
  const eleveDocs: EleveDoc[] = [];
  const teacherProfiles: LeanDoc[] = [];
  const programmesByCycle = new Map<string, LeanDoc>();

  const sectionTeacherIds = new Map<string, Types.ObjectId>();
  const emailSuffix = ECOLE_ID_STR.slice(-6);
  const teacherPool: Array<{
    id: Types.ObjectId;
    prenom: string;
    nom: string;
    email: string;
    niveau: string;
  }> = [];

  for (const plan of SECTION_PLAN) {
    const teacherId = new Types.ObjectId();
    const teacherEmail = `${plan.niveau.toLowerCase()}.prof.${emailSuffix}@demo-doniso.ci`;
    teacherPool.push({
      id: teacherId,
      prenom: pick([...PRENOMS_F, ...PRENOMS_M]),
      nom: pick(NOMS),
      email: teacherEmail,
      niveau: plan.niveau,
    });
    sectionTeacherIds.set(plan.niveau, teacherId);
  }

  const supportTeachers = [
    {
      email: `vie.scolaire.${emailSuffix}@demo-doniso.ci`,
      prenom: 'Aminata',
      nom: 'Kone',
      roles: ['ATSEM'],
    },
    {
      email: `cantine.${emailSuffix}@demo-doniso.ci`,
      prenom: 'Fatou',
      nom: 'Traore',
      roles: ['ATSEM'],
    },
  ];

  for (const t of teacherPool) {
    teacherDocs.push({
      _id: t.id,
      email: t.email,
      passwordHash,
      roles: ['ENSEIGNANT'],
      ecoleId: ECOLE_ID_STR,
      prenom: t.prenom,
      nom: t.nom,
      telephone: `+225 07 ${range(10, 99)} ${range(10, 99)} ${range(10, 99)} ${range(10, 99)}`,
      smsOptIn: true,
      mfaSecret: null,
      sourceDemo: MARKER,
    });
    teacherProfiles.push({
      ecoleId: ECOLE_ID,
      enseignantId: t.id,
      statutEmploi: pick(['CDI', 'CDD', 'contractuel']),
      diplomes: [
        {
          niveau: pick(['CAP', 'CEAP', 'licence', 'master']),
          institution: 'CAFOP / ENS Abidjan',
          anneeObtention: range(2012, 2024),
          intitule: 'Sciences de l education',
        },
      ],
      specialisation:
        cycleForNiveau(t.niveau) === 'maternelle'
          ? 'Prescolaire et Montessori'
          : 'Primaire',
      anneeExperience: range(3, 17),
      dateEmbauche: new Date(range(2012, 2024), range(0, 8), range(1, 28)),
      diplomePrincipal: pick(['CAP', 'CEAP', 'licence', 'master']),
      sourceDemo: MARKER,
    });
  }

  for (const extra of supportTeachers) {
    teacherDocs.push({
      _id: new Types.ObjectId(),
      email: extra.email,
      passwordHash,
      roles: extra.roles,
      ecoleId: ECOLE_ID_STR,
      prenom: extra.prenom,
      nom: extra.nom,
      telephone: `+225 07 ${range(10, 99)} ${range(10, 99)} ${range(10, 99)} ${range(10, 99)}`,
      smsOptIn: true,
      mfaSecret: null,
      sourceDemo: MARKER,
    });
  }

  for (let index = 0; index < SECTION_PLAN.length; index++) {
    const plan = SECTION_PLAN[index];
    const sectionId = new Types.ObjectId();
    const teacherId = sectionTeacherIds.get(plan.niveau)!;
    const sectionName = `${plan.niveau} ${String.fromCharCode(65 + (index % 1))}`;
    sectionDocs.push({
      _id: sectionId,
      nom: sectionName,
      niveau: plan.niveau,
      serie: null,
      enseignantId: teacherId,
    });

    const cycle = cycleForNiveau(plan.niveau);
    if (!programmesByCycle.has(cycle)) {
      programmesByCycle.set(cycle, {
        ecoleId: ECOLE_ID,
        niveau: cycle,
        serie: null,
        matieres: subjectsFor({
          _id: sectionId,
          nom: sectionName,
          niveau: plan.niveau,
          serie: null,
          enseignantId: teacherId,
        }).map((s) => ({
          code: s.code,
          libelle: s.libelle,
          coefficient: s.coefficient,
          horaireHebdo: s.horaireHebdo,
          obligatoire: true,
        })),
        domaines: [],
        customise: true,
      });
    }

    const effectif = range(plan.effectifMin, plan.effectifMax);
    for (let i = 0; i < effectif; i++) {
      const isGirl = random() < 0.5;
      const parentId = new Types.ObjectId();
      const eleveId = new Types.ObjectId();
      const prenomParent = pick(isGirl ? PRENOMS_F : PRENOMS_M);
      const nom = pick(NOMS);
      const prenomEleve = isGirl ? pick(PRENOMS_F) : pick(PRENOMS_M);

      const hasPai = random() < 0.18;
      const consentAccord = random() < 0.74;
      const inscritCantine = random() < 0.58;
      const nationalite = random() < 0.92 ? 'CI' : pick(['ML', 'BF', 'GN']);

      parentDocs.push({
        _id: parentId,
        email: `parent.${eleveId.toString().slice(-8)}@demo-doniso.ci`,
        passwordHash,
        roles: ['PARENT'],
        ecoleId: ECOLE_ID_STR,
        prenom: prenomParent,
        nom,
        telephone: `+225 07 ${range(10, 99)} ${range(10, 99)} ${range(10, 99)} ${range(10, 99)}`,
        mfaSecret: null,
        smsOptIn: true,
        sourceDemo: MARKER,
      });

      eleveDocs.push({
        _id: eleveId,
        sectionId,
        niveau: plan.niveau,
        parentId,
        enseignantId: teacherId,
        prenom: prenomEleve,
        nom,
        inscritCantine,
      });

      const sante = hasPai
        ? {
            allergies: encrypt(
              pick(['Arachide', 'Poussière', 'Pollen', 'Lait']),
            ),
            pathologies: encrypt(
              pick([
                'Asthme intermittent',
                'Rhinite allergique',
                'Épilepsie stabilisée',
              ]),
            ),
            traitements: encrypt(
              pick([
                'Surveillance renforcée en classe',
                'Traitement à domicile selon protocole',
                'Informer la famille en cas de symptômes',
              ]),
            ),
            medecinContact: encrypt(
              pick([
                'Dr Koffi, Centre médical Danane, +225 07 11 22 33 44',
                'Dr Traoré, Cabinet médical, +225 05 22 33 44 55',
              ]),
            ),
            updatedAt: new Date(),
          }
        : null;

      const vulnerability = {
        situationHandicap: random() < 0.03,
        typeHandicap: null,
        amenagementRequis: hasPai,
        orphelin: random() < 0.08 ? 'partiel' : 'non',
        deplaceInterne: random() < 0.02,
        enfantRefugie: random() < 0.01,
        risqueDecrochage: random() < 0.09 ? 'surveille' : 'aucun',
        priseEnChargeSociale: random() < 0.12,
        observations: null,
        miseAJour: new Date(),
      };

      const responsable = {
        type: 'pere',
        prenom: prenomParent,
        nom,
        telephone: `+225 07 ${range(10, 99)} ${range(10, 99)} ${range(10, 99)} ${range(10, 99)}`,
        email: `parent.${eleveId.toString().slice(-8)}@demo-doniso.ci`,
        adresse: 'Abidjan',
        situationFamiliale: null,
        autoriteParentale: true,
      };

      if (write) {
        await Eleve.create({
          _id: eleveId,
          ecoleId: ECOLE_ID,
          prenom: prenomEleve,
          nom,
          dateNaissance: birthDateForNiveau(plan.niveau),
          genre: isGirl ? 'Fille' : 'Garçon',
          sectionId,
          photoMinioPath: null,
          actif: true,
          inscritCantine,
          nationalite,
          parentIds: [parentId],
          responsablesLegaux: [responsable],
          personnesAutorisees: [],
          sante,
          vulnerabilite: vulnerability,
          consentementImage: {
            accord: consentAccord,
            dateSignature: new Date(),
            dateRetrait: null,
          },
        });
      }
    }
  }

  if (write) {
    await User.insertMany([...teacherDocs, ...parentDocs]);
    await Section.insertMany(
      sectionDocs.map((section) => ({
        ...section,
        ecoleId: ECOLE_ID,
        capacite: 30,
        anneeScol: ANNEE_SCOL,
        active: true,
        sourceDemo: MARKER,
      })),
    );
    await TeacherProfile.insertMany(teacherProfiles);
    await EcoleProgramme.insertMany([...programmesByCycle.values()]);
  }

  return {
    sections: sectionDocs,
    eleves: eleveDocs,
    teacherBySection: sectionTeacherIds,
  };
}

function buildTimetableDocs(sections: SectionDoc[]): LeanDoc[] {
  const slots = [
    ['07:30', '08:25'],
    ['08:30', '09:25'],
    ['09:40', '10:35'],
    ['10:40', '11:35'],
    ['14:30', '15:25'],
  ];
  const docs: LeanDoc[] = [];
  for (const section of sections) {
    const subjects = subjectsFor(section);
    for (let jour = 0; jour < 5; jour++) {
      for (let slotIndex = 0; slotIndex < slots.length; slotIndex++) {
        const subject = subjects[(jour + slotIndex) % subjects.length];
        docs.push({
          ecoleId: ECOLE_ID,
          sectionId: section._id,
          jour,
          heureDebut: slots[slotIndex][0],
          heureFin: slots[slotIndex][1],
          matiere: subject.libelle,
          enseignantId: section.enseignantId,
          salle:
            cycleForNiveau(section.niveau) === 'maternelle' && slotIndex < 2
              ? 'Atelier Montessori'
              : `Salle ${section.nom}`,
          semaine: null,
          semainesAnnulees: [],
          description: `${subject.libelle} - ${section.nom}`,
          couleur: subject.couleur,
          sourceDemo: MARKER,
        });
      }
    }
  }
  return docs;
}

function buildMenus(schoolDays: Date[]): LeanDoc[] {
  const menus = [
    ['Riz sauce legume', 'Poisson grille', 'Banane douce', 'Eau filtree'],
    ['Attieke', 'Poulet grille', 'Orange', 'Bissap leger'],
    ['Riz gras aux legumes', 'Oeuf dur', 'Papaye', 'Eau filtree'],
    ['Placali sauce gombo', 'Poisson', 'Ananas', 'Eau filtree'],
    ['Haricots au riz', 'Omelette', 'Pasteque', 'Jus de gingembre leger'],
  ];
  return schoolDays.map((date, index) => {
    const [platPrincipal, accompagnement, dessert, boisson] =
      menus[index % menus.length];
    return {
      ecoleId: ECOLE_ID,
      date: iso(date),
      semaine: iso(date).slice(0, 10),
      titre: platPrincipal,
      statut: 'publie',
      actif: true,
      platPrincipal,
      accompagnement,
      dessert,
      boisson,
      menuCantine: [platPrincipal, accompagnement, dessert, boisson],
      nutritionScore: 72 + (index % 15),
      sourceDemo: MARKER,
    };
  });
}

function buildEvents(
  sections: SectionDoc[],
  actorId: Types.ObjectId,
): LeanDoc[] {
  const docs: LeanDoc[] = [];
  for (const [date, titre, description, type] of GLOBAL_EVENTS) {
    docs.push({
      ecoleId: ECOLE_ID,
      titre,
      description,
      dateDebut: atHour(date, 8),
      dateFin: atHour(date, 11),
      type,
      destinataires: type === 'REUNION' ? 'familles' : 'ecole',
      sectionId: null,
      coverMinioPath: null,
      creePar: actorId,
      visibleParents: true,
      sourceDemo: MARKER,
    });
  }

  for (const section of sections) {
    const sectionEvents =
      cycleForNiveau(section.niveau) === 'maternelle'
        ? [
            [
              '2025-10-18',
              `Atelier parents ${section.nom}`,
              'Presentation des routines Montessori et du suivi individualise.',
              'REUNION',
            ],
            [
              '2026-01-24',
              `Vie de classe ${section.nom}`,
              'Point sur les acquis, le langage et la motricite.',
              'RYTHME',
            ],
            [
              '2026-04-18',
              `Expo des apprentissages ${section.nom}`,
              'Valorisation des activites et productions des enfants.',
              'ACTIVITE',
            ],
          ]
        : [
            [
              '2025-10-25',
              `Reunion parents ${section.nom}`,
              'Point sur les routines de travail et l assiduite.',
              'REUNION',
            ],
            [
              '2026-01-31',
              `Point pedagogique ${section.nom}`,
              'Retour sur les notes, les acquis et le comportement.',
              'REUNION',
            ],
            [
              '2026-04-25',
              `Projet de classe ${section.nom}`,
              'Presentation des travaux et ateliers interdisciplinaires.',
              'ACTIVITE',
            ],
          ];

    for (const [date, titre, description, type] of sectionEvents) {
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

  return docs;
}

function buildPresenceAndDailyLife(
  eleves: EleveDoc[],
  sectionsById: Map<string, SectionDoc>,
  schoolDays: Date[],
): {
  presenceOps: LeanDoc[];
  vqOps: LeanDoc[];
  justificatifs: LeanDoc[];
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
  counters: Pick<
    SummaryCounters,
    'presences' | 'absences' | 'justified' | 'cantineMeals' | 'justificatifs'
  >;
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
  let presences = 0;
  let absences = 0;
  let justified = 0;
  let cantineMeals = 0;

  for (const eleve of eleves) {
    const section = sectionsById.get(eleve.sectionId.toString());
    const levelBias = cycleForNiveau(eleve.niveau) === 'maternelle' ? 0.008 : 0;
    const isCantine = Boolean(eleve.inscritCantine) || random() < 0.55;

    for (const day of schoolDays) {
      const dayIso = iso(day);
      const rate = MONTH_RATES[monthKey(day)] ?? MONTH_RATES['2026-05'];
      const isAbsent = random() < rate.absence + levelBias;
      const isJustified = isAbsent && random() < rate.justified;

      const sessionStatuses = isAbsent
        ? [
            isJustified ? 'justifie' : 'absent',
            isJustified ? 'justifie' : 'absent',
          ]
        : [
            'present',
            isCantine && random() < rate.meal ? 'cantine' : 'present',
          ];

      if (isAbsent) {
        absenceByStudent.set(
          eleve._id.toString(),
          (absenceByStudent.get(eleve._id.toString()) ?? 0) + 1,
        );
      }

      for (const [index, session] of (
        ['matin', 'apres_midi'] as const
      ).entries()) {
        const statut = sessionStatuses[index];
        presenceOps.push({
          updateOne: {
            filter: {
              ecoleId: ECOLE_ID,
              eleveId: eleve._id,
              date: atIso(dayIso),
              session,
            },
            update: {
              $set: {
                ecoleId: ECOLE_ID,
                eleveId: eleve._id,
                sectionId: eleve.sectionId,
                date: atIso(dayIso),
                session,
                statut,
                note: buildPresenceNote(statut, dayIso),
                saisiPar: String(section?.enseignantId ?? eleve.enseignantId),
                sourceDemo: MARKER,
                createdAt: atHour(dayIso, session === 'matin' ? 8 : 15),
                updatedAt: atHour(dayIso, session === 'matin' ? 8 : 15),
              },
            },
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
        if (statut === 'present') monthly.present += 1;
        if (statut === 'absent') {
          monthly.absent += 1;
          absences += 1;
        }
        if (statut === 'justifie') {
          monthly.justified += 1;
          justified += 1;
        }
        if (statut === 'cantine') {
          monthly.meals += 1;
          cantineMeals += 1;
        }
        statsByMonth.set(monthKey(day), monthly);
        presences += 1;
      }

      if (isAbsent && isJustified && random() < 0.5) {
        justificatifs.push({
          ecoleId: ECOLE_ID,
          eleveId: eleve._id,
          sectionId: eleve.sectionId,
          titre: `Justificatif absence ${dayIso}`,
          statut: 'valide',
          documentMinioPath: null,
          ajoutePar: eleve.parentId,
          validePar: String(section?.enseignantId ?? eleve.enseignantId),
          commentaireEnseignant:
            'Document pris en compte dans le suivi familial.',
          dateAbsence: atIso(dayIso),
          sourceDemo: MARKER,
          createdAt: atHour(dayIso, 18),
        });
      }

      if (!isAbsent && isCantine) {
        vqOps.push({
          updateOne: {
            filter: { ecoleId: ECOLE_ID, eleveId: eleve._id, date: dayIso },
            update: {
              $set: {
                ecoleId: ECOLE_ID,
                eleveId: eleve._id,
                date: dayIso,
                repas: random() > 0.1 ? 'bien' : 'peu',
                menuCantine: [
                  pick(SUBJECTS_MATERNELLE).libelle,
                  'Repas du jour',
                ],
                platPrincipal: pick([
                  'Riz sauce legume',
                  'Attieke',
                  'Riz gras',
                  'Placali',
                ]),
                accompagnement: pick([
                  'Poisson grille',
                  'Poulet',
                  'Oeuf dur',
                  'Sauce gombo',
                ]),
                dessert: pick(['Banane', 'Orange', 'Papaye', 'Ananas']),
                boisson: pick([
                  'Eau filtree',
                  'Bissap leger',
                  'Jus leger',
                  'Eau',
                ]),
                sieste:
                  cycleForNiveau(eleve.niveau) === 'maternelle'
                    ? pick(['courte', 'normale'])
                    : null,
                humeur: pick(['heureux', 'neutre', 'fatigue']),
                activites:
                  cycleForNiveau(eleve.niveau) === 'maternelle'
                    ? ['Cantine', 'Atelier calme', 'Jeux libres']
                    : ['Cantine', 'Pause dejeuner', 'Lecture rapide'],
                commentaire:
                  cycleForNiveau(eleve.niveau) === 'maternelle'
                    ? `Repas pris correctement par ${eleve.prenom}.`
                    : `Dejeuner suivi sans incident pour ${eleve.prenom}.`,
                medicamentAdministre: false,
                noteMedicament: null,
                auteurId: String(section?.enseignantId ?? eleve.enseignantId),
                sourceDemo: MARKER,
                updatedAt: atHour(dayIso, 13),
              },
              $setOnInsert: { createdAt: atHour(dayIso, 13) },
            },
            upsert: true,
          },
        });
      }
    }
  }

  return {
    presenceOps,
    vqOps,
    justificatifs,
    statsByMonth,
    absenceByStudent,
    counters: {
      presences,
      absences,
      justified,
      cantineMeals,
      justificatifs: justificatifs.length,
    },
  };
}

function buildEvaluationDocs(
  eleves: EleveDoc[],
  sectionsById: Map<string, SectionDoc>,
  absenceByStudent: Map<string, number>,
): { docs: LeanDoc[]; averageByMonth: Map<string, number> } {
  const docs: LeanDoc[] = [];
  const byMonth = new Map<string, number[]>();

  for (const eleve of eleves) {
    const section = sectionsById.get(eleve.sectionId.toString());
    if (!section || cycleForNiveau(section.niveau) !== 'primaire') continue;
    const subjects = evaluationSubjects(section);
    const base = baseScore(eleve, section);
    const absencePenalty = Math.min(
      1.3,
      (absenceByStudent.get(eleve._id.toString()) ?? 0) * 0.04,
    );

    for (const trimester of TRIMESTERS) {
      if (atIso(trimester.start) > atIso(toArg)) continue;
      const trimesterBoost =
        trimester.key === 'T1' ? 0 : trimester.key === 'T2' ? 0.7 : 1.1;
      for (const subject of subjects) {
        const dt =
          trimester.key === 'T1'
            ? addDays(atIso(trimester.start), 18 + range(0, 8))
            : trimester.key === 'T2'
              ? addDays(atIso(trimester.start), 38 + range(0, 8))
              : atIso(trimester.composition);
        if (dt > atIso(toArg)) continue;
        const value = note(
          base +
            trimesterBoost +
            (MONTH_RATES[monthKey(dt)]?.scoreBoost ?? 0) -
            absencePenalty,
        );
        docs.push({
          ecoleId: ECOLE_ID,
          eleveId: eleve._id,
          sectionId: eleve.sectionId,
          matiere: subject.libelle,
          type: trimester.key === 'T3' ? 'composition' : 'devoir',
          note: value,
          bareme: 20,
          coefficient: subject.coefficient,
          trimestre: trimester.key,
          anneeScol: ANNEE_SCOL,
          dateEval: dt,
          commentaire: buildEvaluationComment(value, trimester.key),
          saisiPar: String(eleve.enseignantId),
          sourceDemo: MARKER,
        });
        byMonth.set(monthKey(dt), [
          ...(byMonth.get(monthKey(dt)) ?? []),
          value,
        ]);
      }
    }
  }

  const averageByMonth = new Map<string, number>();
  for (const [month, notes] of byMonth.entries()) {
    averageByMonth.set(
      month,
      Math.round(
        (notes.reduce((sum, value) => sum + value, 0) / notes.length) * 100,
      ) / 100,
    );
  }

  return { docs, averageByMonth };
}

function buildEvaluationComment(
  value: number,
  trimester: 'T1' | 'T2' | 'T3',
): string {
  if (value >= 15) return `Tres bon niveau au ${trimester}, a maintenir.`;
  if (value >= 12)
    return `Resultat solide au ${trimester}, progression reguliere.`;
  if (value >= 10) return `Acquis fragiles au ${trimester}, suivi conseille.`;
  return `Difficulte reperee au ${trimester}, remediations necessaires.`;
}

function buildAcquisDocs(
  eleves: EleveDoc[],
  sectionsById: Map<string, SectionDoc>,
  referentielByNiveau: Map<string, ReferentielCompetenceDoc[]>,
): { docs: LeanDoc[]; countByPeriod: Map<string, number> } {
  const docs: LeanDoc[] = [];
  const countByPeriod = new Map<string, number>();
  const periods: Array<'2025-S1' | '2025-S2' | '2026-S1'> = [
    '2025-S1',
    '2025-S2',
    '2026-S1',
  ];

  for (const [eleveIndex, eleve] of eleves.entries()) {
    const section = sectionsById.get(eleve.sectionId.toString());
    if (!section) continue;

    const selected =
      cycleForNiveau(section.niveau) === 'maternelle'
        ? selectAcquisCompetences(
            referentielByNiveau.get(section.niveau)?.length
              ? referentielByNiveau.get(section.niveau)!
              : (
                  MATERNELLE_COMPETENCES[
                    section.niveau as keyof typeof MATERNELLE_COMPETENCES
                  ] ?? MATERNELLE_COMPETENCES.GS
                ).map((competence, index) => ({
                  niveau: section.niveau,
                  domaine: competence.domaine,
                  libelle: competence.competence,
                  ordre: index + 1,
                })),
            section.niveau,
            `${eleve._id.toString()}:${section.niveau}:${MARKER}`,
          )
        : selectPrimaryAcquisCompetences(
            PRIMARY_ACQUIS_LIBRARY[section.niveau] ?? [],
            section.niveau,
            `${eleve._id.toString()}:${section.niveau}:${MARKER}`,
          );

    if (selected.length === 0) continue;

    for (const periode of periods) {
      for (const [index, competence] of selected.entries()) {
        const niveau = progressLevelForPeriod(
          periode,
          competence,
          eleve,
          eleveIndex + index,
        );
        docs.push({
          ecoleId: ECOLE_ID,
          eleveId: eleve._id,
          competence: competence.libelle,
          domaine: competence.domaine,
          niveau,
          commentaire: buildCompetenceNote(niveau),
          saisiPar: String(eleve.enseignantId),
          periode,
          sourceDemo: MARKER,
          createdAt: atHour(dateForPeriod(periode), 16),
          updatedAt: atHour(dateForPeriod(periode), 16),
        });
        countByPeriod.set(periode, (countByPeriod.get(periode) ?? 0) + 1);
      }
    }
  }

  return { docs, countByPeriod };
}

function buildAppreciations(eleves: EleveDoc[]): LeanDoc[] {
  const docs: LeanDoc[] = [];
  for (const eleve of eleves) {
    for (const trimester of TRIMESTERS) {
      const sectionTeacher = eleve.enseignantId;
      docs.push({
        ecoleId: ECOLE_ID,
        eleveId: eleve._id,
        periode:
          trimester.key === 'T3'
            ? '2026-S1'
            : trimester.key === 'T2'
              ? '2025-S2'
              : '2025-S1',
        auteurId: String(sectionTeacher),
        texte: pick(APPRECIATIONS),
        sourceDemo: MARKER,
      });
    }
  }
  return docs;
}

function buildMessagesAndNotifications(
  eleves: EleveDoc[],
  sectionsById: Map<string, SectionDoc>,
): { messages: LeanDoc[]; notifications: LeanDoc[] } {
  const messages: LeanDoc[] = [];
  const notifications: LeanDoc[] = [];
  const expireAt = addDays(atIso(toArg), 365);
  const notifExpireAt = addDays(atIso(toArg), 90);
  const sampled = eleves.filter((_, index) => index % 2 === 0).slice(0, 120);

  for (const eleve of sampled) {
    const parentId = eleve.parentId;
    const section = sectionsById.get(eleve.sectionId.toString());
    const teacherId = eleve.enseignantId;
    const date = pick([
      '2025-09-18',
      '2025-10-14',
      '2025-12-09',
      '2026-02-11',
      '2026-04-22',
      '2026-05-07',
    ]);
    const teacherText = pick([
      `Bonjour, ${eleve.prenom} progresse bien et reste attentif aux ateliers.`,
      `Bonjour, nous suivons l assiduite de ${eleve.prenom} et restons disponibles.`,
      `Bonjour, le travail de ${eleve.prenom} en classe est encourageant.`,
      `Bonjour, veuillez consulter le prochain point pedagogique pour ${section?.nom ?? 'la classe'}.`,
    ]);
    const replyText = pick([
      `Merci pour le retour. Nous restons disponibles pour accompagner ${eleve.prenom}.`,
      `Bien recu. Nous allons renforcer le suivi a la maison.`,
      `Merci, nous avons bien note votre message concernant ${eleve.prenom}.`,
      `Merci pour l information et pour le suivi constant.`,
    ]);

    const messageId = new Types.ObjectId();
    messages.push({
      _id: messageId,
      ecoleId: ECOLE_ID,
      expediteurId: teacherId,
      destinataireId: parentId,
      sujet: pick([
        'Suivi scolaire',
        'Absence / justificatif',
        'Cantine',
        'Evaluation',
        'Point pedagogique',
      ]),
      corps: encrypt(teacherText),
      lu: random() < 0.7,
      expireAt,
      createdAt: atHour(date, 17),
      sourceDemo: MARKER,
    });
    notifications.push({
      ecoleId: ECOLE_ID,
      destinataireId: parentId,
      type: 'NOUVEAU_MESSAGE',
      priorite: teacherText.includes('absence') ? 'IMPORTANTE' : 'NORMALE',
      titre: `Message - ${eleve.prenom} ${eleve.nom}`,
      corps: 'Un nouveau message ecole-famille est disponible.',
      ressourceId: messageId,
      dedupeKey: `${MARKER}:message:${messageId}`,
      lue: random() < 0.5,
      expireAt: notifExpireAt,
      createdAt: atHour(date, 17, 5),
      sourceDemo: MARKER,
    });

    const replyId = new Types.ObjectId();
    messages.push({
      _id: replyId,
      ecoleId: ECOLE_ID,
      expediteurId: parentId,
      destinataireId: teacherId,
      sujet: pick([
        'Reponse suivi',
        'Justificatif transmis',
        'Merci',
        'Point familial',
      ]),
      corps: encrypt(replyText),
      lu: random() < 0.5,
      expireAt,
      createdAt: atHour(date, 18),
      sourceDemo: MARKER,
    });
    notifications.push({
      ecoleId: ECOLE_ID,
      destinataireId: teacherId,
      type: 'NOUVEAU_MESSAGE',
      priorite: 'NORMALE',
      titre: `Reponse parent - ${eleve.prenom} ${eleve.nom}`,
      corps: 'Le parent a repondu au message de suivi.',
      ressourceId: replyId,
      dedupeKey: `${MARKER}:reply:${replyId}`,
      lue: random() < 0.6,
      expireAt: notifExpireAt,
      createdAt: atHour(date, 18, 5),
      sourceDemo: MARKER,
    });
  }

  return { messages, notifications };
}

function buildFeesAndPayments(eleves: EleveDoc[]): {
  frais: LeanDoc[];
  paiements: LeanDoc[];
  recoveryByMonth: Map<string, number>;
} {
  const frais: LeanDoc[] = [];
  const paiements: LeanDoc[] = [];
  const recoveryByMonth = new Map<string, { due: number; paid: number }>();
  let receipt = 1;

  for (const eleve of eleves) {
    const monthlyFees = [
      {
        libelle: 'Inscription annuelle',
        type: 'INSCRIPTION',
        montantDu: 45000,
        dateEcheance: '2025-09-18',
      },
      {
        libelle: 'Scolarite T1',
        type: 'MENSUALITE',
        montantDu: 35000,
        dateEcheance: '2025-10-10',
      },
      {
        libelle: 'Scolarite T2',
        type: 'MENSUALITE',
        montantDu: 35000,
        dateEcheance: '2026-01-10',
      },
      {
        libelle: 'Scolarite T3',
        type: 'MENSUALITE',
        montantDu: 35000,
        dateEcheance: '2026-04-10',
      },
      {
        libelle: 'Fournitures',
        type: 'MATERIEL',
        montantDu: 12000,
        dateEcheance: '2025-11-12',
      },
    ];

    if (eleve.inscritCantine) {
      monthlyFees.push(
        {
          libelle: 'Cantine T1',
          type: 'CANTINE',
          montantDu: 12000,
          dateEcheance: '2025-10-20',
        },
        {
          libelle: 'Cantine T2',
          type: 'CANTINE',
          montantDu: 12000,
          dateEcheance: '2026-01-20',
        },
        {
          libelle: 'Cantine T3',
          type: 'CANTINE',
          montantDu: 12000,
          dateEcheance: '2026-04-20',
        },
      );
    }

    for (const item of monthlyFees) {
      const fraisId = new Types.ObjectId();
      const monthRate =
        MONTH_RATES[item.dateEcheance.slice(0, 7)]?.recovery ?? 0.78;
      const paye = random() < monthRate;
      const montantPaye = paye
        ? random() < 0.18
          ? Math.floor(item.montantDu * 0.5)
          : item.montantDu
        : 0;
      const statut =
        montantPaye === 0
          ? 'IMPAYE'
          : montantPaye < item.montantDu
            ? 'PARTIEL'
            : 'SOLDE';
      frais.push({
        _id: fraisId,
        ecoleId: ECOLE_ID,
        eleveId: eleve._id,
        libelle: item.libelle,
        type: item.type,
        montantDu: item.montantDu,
        montantPaye,
        statut,
        anneeScol: ANNEE_SCOL,
        dateEcheance: atIso(item.dateEcheance),
        sourceDemo: MARKER,
      });

      const month = item.dateEcheance.slice(0, 7);
      const current = recoveryByMonth.get(month) ?? { due: 0, paid: 0 };
      current.due += item.montantDu;
      current.paid += montantPaye;
      recoveryByMonth.set(month, current);

      if (montantPaye > 0) {
        receipt += 1;
        paiements.push({
          ecoleId: ECOLE_ID,
          fraisId,
          eleveId: eleve._id,
          montant: montantPaye,
          modePaiement: random() < 0.7 ? 'MOBILE_MONEY' : 'ESPECES',
          reference: `CCH-${ECOLE_ID_STR.slice(-6)}-${receipt}`,
          saisiPar: String(eleve.enseignantId),
          numeroRecu: `REC-CCH-${String(receipt).padStart(6, '0')}`,
          date: atIso(item.dateEcheance),
          sourceDemo: MARKER,
        });
      }
    }
  }

  const ratio = new Map<string, number>();
  for (const [month, value] of recoveryByMonth.entries()) {
    ratio.set(
      month,
      value.due > 0 ? Math.round((value.paid / value.due) * 10000) / 100 : 0,
    );
  }

  return { frais, paiements, recoveryByMonth: ratio };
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
  eventsCount: number,
  messagesCount: number,
  acquisCount: number,
  appreciationsCount: number,
): LeanDoc[] {
  const months = Array.from(
    new Set([
      ...statsByMonth.keys(),
      ...averageByMonth.keys(),
      ...recoveryByMonth.keys(),
    ]),
  ).sort();
  const snapshots: LeanDoc[] = [];

  for (const month of months) {
    const stats = statsByMonth.get(month) ?? {
      sessions: 0,
      present: 0,
      absent: 0,
      justified: 0,
      meals: 0,
    };
    const activeSessions = Math.max(1, stats.sessions);
    const tauxPresence =
      Math.round(((stats.present + stats.justified) / activeSessions) * 10000) /
      100;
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
        acquisCumules: acquisCount,
        appreciations: appreciationsCount,
        evenements: eventsCount,
        messages: messagesCount,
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

async function insertManyChunked(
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

async function bulkWriteChunked(
  model: mongoose.Model<any>,
  ops: LeanDoc[],
  chunkSize = 1000,
): Promise<void> {
  for (let index = 0; index < ops.length; index += chunkSize) {
    await model.bulkWrite(ops.slice(index, index + chunkSize) as any[], {
      ordered: false,
    });
  }
}

function printSummary(counters: SummaryCounters): void {
  console.log(`Seed de presentation pret pour: ${SCHOOL_NAME}`);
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
    repas_cantine: counters.cantineMeals,
    evaluations: counters.evaluations,
    acquis: counters.acquis,
    evenements: counters.events,
    messages: counters.messages,
    notifications: counters.notifications,
    frais: counters.frais,
    paiements: counters.paiements,
    snapshots: counters.snapshots,
    appreciations: counters.appreciations,
    portfolio: counters.portfolio,
    programmes: counters.programmes,
    menus: counters.menus,
  });
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);

  const school = await resolveSchool(selectorArg);
  if (!school) throw new Error('Ecole introuvable.');

  await School.updateOne(
    { _id: ECOLE_ID },
    {
      $set: {
        typeEtablissement: 'maternelle_primaire',
        statut: 'active',
        adminCompteActif: true,
      },
    },
  );

  const passwordHash = await hash(DEMO_PASSWORD, 10);

  if (!dryRun) {
    await cleanTargetSchool();
    await runReferentielSeed();
  }
  const referentielByNiveau = await loadReferentielCompetences();

  const structure = await buildStructure(passwordHash, !dryRun);
  const sectionsById = new Map(
    structure.sections.map((section) => [section._id.toString(), section]),
  );
  const allSchoolDays = getSchoolDays(toArg);
  // Le mode compact conserve un mois et évite de saturer Atlas M0 tout en
  // gardant assez d'historique pour les graphiques et alertes de démonstration.
  const schoolDays = compactMode ? allSchoolDays.slice(-30) : allSchoolDays;
  const timetableDocs = buildTimetableDocs(structure.sections);
  const menuDocs = buildMenus(schoolDays);
  const eventDocs = buildEvents(
    structure.sections,
    structure.teacherBySection.get('TPS') ?? structure.sections[0].enseignantId,
  );
  const presenceBuild = buildPresenceAndDailyLife(
    structure.eleves,
    sectionsById,
    schoolDays,
  );
  const evaluationBuild = buildEvaluationDocs(
    structure.eleves,
    sectionsById,
    presenceBuild.absenceByStudent,
  );
  const acquisBuild = buildAcquisDocs(
    structure.eleves,
    sectionsById,
    referentielByNiveau,
  );
  const appreciationsDocs = buildAppreciations(structure.eleves);
  const messagesBuild = buildMessagesAndNotifications(
    structure.eleves,
    sectionsById,
  );
  const feesBuild = buildFeesAndPayments(structure.eleves);
  const snapshotsDocs = buildSnapshots(
    presenceBuild.statsByMonth,
    evaluationBuild.averageByMonth,
    feesBuild.recoveryByMonth,
    eventDocs.length,
    messagesBuild.messages.length,
    acquisBuild.docs.length,
    appreciationsDocs.length,
  );

  const counters: SummaryCounters = {
    teachers: structure.sections.length + 2,
    schoolDays: schoolDays.length,
    holidayDays:
      daysBetween('2025-10-28', '2025-11-02').filter(
        (day) => !isWeekend(atIso(day)),
      ).length +
      daysBetween('2025-12-19', '2026-01-04').filter(
        (day) => !isWeekend(atIso(day)),
      ).length +
      daysBetween('2026-02-17', '2026-02-22').filter(
        (day) => !isWeekend(atIso(day)),
      ).length +
      daysBetween('2026-03-31', '2026-04-12').filter(
        (day) => !isWeekend(atIso(day)),
      ).length,
    timetable: timetableDocs.length,
    presences: presenceBuild.counters.presences,
    absences: presenceBuild.counters.absences,
    justified: presenceBuild.counters.justified,
    cantineMeals: presenceBuild.counters.cantineMeals,
    evaluations: evaluationBuild.docs.length,
    acquis: acquisBuild.docs.length,
    events: eventDocs.length,
    messages: messagesBuild.messages.length,
    notifications: messagesBuild.notifications.length,
    frais: feesBuild.frais.length,
    paiements: feesBuild.paiements.length,
    snapshots: snapshotsDocs.length,
    appreciations: appreciationsDocs.length,
    justificatifs: presenceBuild.counters.justificatifs,
    portfolio: 0,
    programmes: structure.sections.length > 0 ? 2 : 0,
    menus: menuDocs.length,
  };

  if (!dryRun) {
    await insertManyChunked(CantineMenu, menuDocs);
    await insertManyChunked(Evenement, eventDocs);
    await bulkWriteChunked(Presence, presenceBuild.presenceOps);
    await bulkWriteChunked(VieQuotidienne, presenceBuild.vqOps);
    await insertManyChunked(Evaluation, evaluationBuild.docs);
    await insertManyChunked(Acquis, acquisBuild.docs);
    await insertManyChunked(Message, messagesBuild.messages);
    await insertManyChunked(Appreciation, appreciationsDocs);
    await insertManyChunked(Notification, messagesBuild.notifications);
    await insertManyChunked(Frais, feesBuild.frais);
    await insertManyChunked(Paiement, feesBuild.paiements);
    await insertManyChunked(JustificatifAbsence, presenceBuild.justificatifs);
    await insertManyChunked(PilotageSnapshot, snapshotsDocs);
  }

  printSummary(counters);
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error('Seed echoue:', error);
  await mongoose.disconnect();
  process.exit(1);
});

function birthDateForNiveau(niveau: string): Date {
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
  };
  const age = ageMap[niveau] ?? 7;
  const year = new Date().getFullYear() - age;
  return new Date(year, range(0, 11), range(1, 28));
}
