/**
 * Seed cible pour une ecole existante — GÉNÉRIQUE, adapté au
 * `typeEtablissement` réel de l'école (préscolaire, primaire, collège,
 * lycée, maternelle_primaire, mixte). Cf. `lib/niveaux-scolaires.ts`.
 *
 * Historique : ce script ne générait auparavant QUE des sections lycée
 * (2nde/1ère/Tle) quel que soit le type réel de l'école ciblée, et forçait
 * même `typeEtablissement: 'lycee'` en fin d'exécution — un bug qui aurait
 * silencieusement corrompu le type d'une école préscolaire/primaire si le
 * script avait été lancé dessus. Les deux sont corrigés ici.
 *
 * Préscolaire (TPS/PS/MS/GS) : suivi par compétences (Acquis), pas par
 * notes/20. Nécessite le référentiel de compétences de cette école —
 * lancer `seed-referentiel.ts <ecoleId>` avant si l'école a des niveaux
 * préscolaires (le script `seed-demo.ts` orchestrateur le fait pour vous).
 *
 * Usage:
 *   npx ts-node -r tsconfig-paths/register scripts/seed-school-demo.ts <ecoleId> [--par-niveau=1]
 *
 * Le script nettoie uniquement les donnees rattachees a cette ecole et
 * conserve les comptes de direction deja crees.
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose, { Types } from 'mongoose';
import { hash } from 'bcryptjs';
import * as crypto from 'crypto';
import * as Minio from 'minio';
import { PRENOMS_F, PRENOMS_M, NOMS } from './lib/noms-ivoiriens';
import {
  AGE_PAR_NIVEAU,
  CYCLE_PAR_NIVEAU,
  matieresForSection,
  sectionDefsForType,
  type Matiere,
} from './lib/niveaux-scolaires';
import { requireSeedPassword } from './lib/seed-credentials';

if (process.env.NODE_ENV === 'production') {
  console.error('Refus d execution: NODE_ENV=production.');
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const ecoleIdArg = process.argv[2];
const parNiveau = Number(
  process.argv.find((a) => a.startsWith('--par-niveau='))?.split('=')[1] ?? 1,
);

if (!ecoleIdArg || !Types.ObjectId.isValid(ecoleIdArg)) {
  console.error(
    'Usage: npx ts-node -r tsconfig-paths/register scripts/seed-school-demo.ts <ecoleId> [--par-niveau=1]',
  );
  process.exit(1);
}

const anneeScol = '2025-2026';
const periodeAcquis = '2025-S1';
const ECOLE_ID = new Types.ObjectId(ecoleIdArg);
// SEC-FIX : mot de passe lu depuis l'environnement (jamais versionné).
const DEMO_PASSWORD = requireSeedPassword('DEMO_SEED_PASSWORD');

const School = mongoose.model(
  'TargetSeedSchool',
  new mongoose.Schema({}, { collection: 'schools', strict: false }),
);
const User = mongoose.model(
  'TargetSeedUser',
  new mongoose.Schema({}, { collection: 'users', strict: false }),
);
const Section = mongoose.model(
  'TargetSeedSection',
  new mongoose.Schema({}, { collection: 'sections', strict: false }),
);
const Eleve = mongoose.model(
  'TargetSeedEleve',
  new mongoose.Schema({}, { collection: 'eleves', strict: false }),
);
const Facility = mongoose.model(
  'TargetSeedFacility',
  new mongoose.Schema({}, { collection: 'facilities', strict: false }),
);
const TeacherProfile = mongoose.model(
  'TargetSeedTeacherProfile',
  new mongoose.Schema({}, { collection: 'teacher_profiles', strict: false }),
);
const Presence = mongoose.model(
  'TargetSeedPresence',
  new mongoose.Schema({}, { collection: 'presences', strict: false }),
);
const Evaluation = mongoose.model(
  'TargetSeedEvaluation',
  new mongoose.Schema({}, { collection: 'evaluations', strict: false }),
);
const Acquis = mongoose.model(
  'TargetSeedAcquis',
  new mongoose.Schema({}, { collection: 'acquis', strict: false }),
);
const CompetenceRef = mongoose.model(
  'TargetSeedCompetenceRef',
  new mongoose.Schema(
    {},
    { collection: 'referentiel_competences', strict: false },
  ),
);
const EmploiDuTemps = mongoose.model(
  'TargetSeedEmploiDuTemps',
  new mongoose.Schema({}, { collection: 'emploi_du_temps', strict: false }),
);
const EcoleProgramme = mongoose.model(
  'TargetSeedEcoleProgramme',
  new mongoose.Schema({}, { collection: 'ecole_programmes', strict: false }),
);
const Frais = mongoose.model(
  'TargetSeedFrais',
  new mongoose.Schema({}, { collection: 'frais', strict: false }),
);
const Paiement = mongoose.model(
  'TargetSeedPaiement',
  new mongoose.Schema({}, { collection: 'paiements', strict: false }),
);
const PortfolioItem = mongoose.model(
  'TargetSeedPortfolioItem',
  new mongoose.Schema({}, { collection: 'portfolio_items', strict: false }),
);
const Message = mongoose.model(
  'TargetSeedMessage',
  new mongoose.Schema({}, { collection: 'messages', strict: false }),
);
const Evenement = mongoose.model(
  'TargetSeedEvenement',
  new mongoose.Schema({}, { collection: 'evenements', strict: false }),
);

const TIMETABLE_COLORS: Record<string, string> = {
  Français: '#1d4ed8',
  Mathématiques: '#7c3aed',
  'Physique-Chimie': '#ea580c',
  SVT: '#16a34a',
  'Sciences et technologie': '#16a34a',
  Anglais: '#0891b2',
  'Histoire-Géographie': '#ca8a04',
  Philosophie: '#9333ea',
  'Éducation physique et sportive': '#dc2626',
  'Éducation civique et morale': '#0f766e',
  'Vie de classe': '#475569',
};

const MINIO_BUCKET = process.env.MINIO_BUCKET_PHOTOS ?? '';

function createMinioClient(): Minio.Client {
  const endpoint = process.env.MINIO_ENDPOINT;
  const port = process.env.MINIO_PORT;
  const accessKey = process.env.MINIO_ACCESS_KEY;
  const secretKey = process.env.MINIO_SECRET_KEY;
  if (!endpoint || !port || !accessKey || !secretKey || !MINIO_BUCKET) {
    throw new Error(
      'Variables MinIO manquantes pour uploader les images de l agenda.',
    );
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

function buildAgendaBanner(
  title: string,
  subtitle: string,
  colors: readonly [string, string],
  accent: string,
  footerText: string,
): Buffer {
  const svg = `
  <svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${colors[0]}"/>
        <stop offset="100%" stop-color="${colors[1]}"/>
      </linearGradient>
      <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="18" stdDeviation="24" flood-color="#0f172a" flood-opacity=".2"/>
      </filter>
    </defs>
    <rect width="1200" height="630" rx="36" fill="url(#bg)"/>
    <circle cx="1000" cy="120" r="120" fill="rgba(255,255,255,.14)"/>
    <circle cx="1080" cy="510" r="160" fill="rgba(255,255,255,.10)"/>
    <path d="M-20 520C180 420 320 580 520 500s260-100 380-40 220 50 320-20v190H-20z" fill="rgba(255,255,255,.10)"/>
    <g filter="url(#shadow)">
      <rect x="70" y="78" width="1060" height="474" rx="32" fill="rgba(255,255,255,.18)" stroke="rgba(255,255,255,.26)"/>
    </g>
    <circle cx="170" cy="208" r="74" fill="${accent}" opacity=".96"/>
    <text x="170" y="226" text-anchor="middle" font-size="54" font-weight="800" fill="#fff" font-family="Arial, Helvetica, sans-serif">${escapeXml(title.slice(0, 2).toUpperCase())}</text>
    <text x="290" y="210" font-size="48" font-weight="900" fill="#fff" font-family="Arial, Helvetica, sans-serif">${escapeXml(title)}</text>
    <text x="290" y="270" font-size="26" font-weight="600" fill="rgba(255,255,255,.9)" font-family="Arial, Helvetica, sans-serif">${escapeXml(subtitle)}</text>
    <rect x="290" y="312" width="260" height="10" rx="5" fill="rgba(255,255,255,.55)"/>
    <rect x="290" y="348" width="180" height="10" rx="5" fill="rgba(255,255,255,.42)"/>
    <rect x="290" y="384" width="220" height="10" rx="5" fill="rgba(255,255,255,.42)"/>
    <text x="80" y="560" font-size="24" font-weight="700" fill="rgba(255,255,255,.8)" font-family="Arial, Helvetica, sans-serif">${escapeXml(footerText)}</text>
  </svg>`;
  return Buffer.from(svg.trim(), 'utf8');
}

async function uploadAgendaCover(
  client: Minio.Client,
  objectPath: string,
  title: string,
  subtitle: string,
  colors: readonly [string, string],
  accent: string,
  footerText: string,
): Promise<string> {
  const buffer = buildAgendaBanner(title, subtitle, colors, accent, footerText);
  await client.putObject(MINIO_BUCKET, objectPath, buffer, buffer.length, {
    'Content-Type': 'image/svg+xml',
  });
  return objectPath;
}

function futureDate(daysOffset: number, hour: number, minute = 0): Date {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + daysOffset);
  date.setHours(hour, minute, 0, 0);
  return date;
}

type SectionDoc = {
  _id: Types.ObjectId;
  nom: string;
  niveau: string;
  serie: string | null;
  cycle: string;
  enseignantId: Types.ObjectId;
};
type EleveDoc = {
  _id: Types.ObjectId;
  sectionId: Types.ObjectId;
  niveau: string;
  cycle: string;
  parentId: Types.ObjectId;
  enseignantId: Types.ObjectId;
  prenom: string;
  nom: string;
};

function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function range(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function birthDateForLevel(niveau: string): Date {
  const age = AGE_PAR_NIVEAU[niveau] ?? 10;
  const year = new Date().getFullYear() - age;
  return new Date(year, range(0, 11), range(1, 28));
}

function recentSchoolDays(count: number): Date[] {
  const days: Date[] = [];
  const cursor = new Date();
  cursor.setHours(0, 0, 0, 0);
  while (days.length < count) {
    if (![0, 6].includes(cursor.getDay())) days.push(new Date(cursor));
    cursor.setDate(cursor.getDate() - 1);
  }
  return days.reverse();
}

function presenceStatus(): string {
  const r = Math.random();
  if (r < 0.84) return 'present';
  if (r < 0.92) return 'absent';
  if (r < 0.97) return 'justifie';
  return 'cantine';
}

function note(base: number): number {
  const value = base + (Math.random() - 0.5) * 7;
  return Math.round(Math.max(3, Math.min(19, value)) * 100) / 100;
}

function niveauMaitrise(): string {
  const r = Math.random();
  if (r < 0.55) return 'acquis';
  if (r < 0.85) return 'en_cours';
  return 'non_evalue';
}

function buildTimetable(section: SectionDoc): Record<string, unknown>[] {
  const slots = [
    ['07:30', '08:25'],
    ['08:30', '09:25'],
    ['09:40', '10:35'],
    ['10:40', '11:35'],
    ['14:30', '15:25'],
    ['15:30', '16:25'],
  ];
  const matieres = matieresForSection(section.niveau, section.serie);
  if (matieres.length === 0) return []; // maternelle : pas d'emploi du temps par matière
  const docs: Record<string, unknown>[] = [];
  for (let jour = 0; jour < 5; jour++) {
    for (let slotIndex = 0; slotIndex < slots.length; slotIndex++) {
      const matiere: Matiere =
        slotIndex === 5 && jour === 4
          ? {
              libelle: 'Vie de classe',
              code: 'VIE',
              coefficient: 1,
              horaireHebdo: 1,
            }
          : matieres[(jour + slotIndex) % matieres.length];
      docs.push({
        ecoleId: ECOLE_ID,
        sectionId: section._id,
        jour,
        heureDebut: slots[slotIndex][0],
        heureFin: slots[slotIndex][1],
        matiere: matiere.libelle,
        description:
          slotIndex < 4
            ? `Cours ${matiere.libelle} - ${section.nom}`
            : `Travaux diriges / approfondissement - ${section.nom}`,
        couleur: TIMETABLE_COLORS[matiere.libelle] ?? '#1565c0',
      });
    }
  }
  return docs;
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

function santePaiForStudent(): {
  sante: Record<string, unknown> | null;
  hasPai: boolean;
} {
  const r = Math.random();
  if (r > 0.32) return { sante: null, hasPai: false };

  const scenarios = [
    {
      allergies: 'Arachide - éviter tout aliment contenant des traces.',
      pathologies: 'Allergie alimentaire avec risque de réaction rapide.',
      traitements:
        'Antihistaminique disponible au bureau de la vie scolaire. Appeler le parent si symptômes.',
      medecinContact: 'Dr Koffi, Centre médical, +225 07 11 22 33 44',
    },
    {
      allergies: null,
      pathologies: 'Asthme intermittent.',
      traitements:
        'Ventoline selon protocole PAI, éviter un effort intense en cas de crise.',
      medecinContact: 'Dr Traoré, +225 05 22 33 44 55',
    },
    {
      allergies: null,
      pathologies: 'Épilepsie stabilisée.',
      traitements:
        'Surveillance adulte en EPS, protocole d’urgence transmis à la direction.',
      medecinContact: 'Dr Bamba, +225 01 45 67 89 10',
    },
    {
      allergies: 'Poussière et pollen.',
      pathologies: 'Rhinite allergique saisonnière.',
      traitements:
        'Traitement oral le matin à domicile. Informer le parent si la crise persiste.',
      medecinContact: 'Dr Camara, +225 07 40 41 42 43',
    },
  ];
  const selected = pick(scenarios);
  return {
    hasPai: true,
    sante: {
      allergies: encrypt(selected.allergies),
      pathologies: encrypt(selected.pathologies),
      traitements: encrypt(selected.traitements),
      medecinContact: encrypt(selected.medecinContact),
      updatedAt: new Date(),
    },
  };
}

async function cleanTargetSchool(): Promise<void> {
  await Promise.all([
    Section.deleteMany({ ecoleId: ECOLE_ID }),
    Eleve.deleteMany({ ecoleId: ECOLE_ID }),
    Facility.deleteMany({ ecoleId: ECOLE_ID }),
    TeacherProfile.deleteMany({ ecoleId: ECOLE_ID }),
    Presence.deleteMany({ ecoleId: ECOLE_ID }),
    Evaluation.deleteMany({ ecoleId: ECOLE_ID }),
    Acquis.deleteMany({ ecoleId: ECOLE_ID }),
    Evenement.deleteMany({ ecoleId: ECOLE_ID }),
    EmploiDuTemps.deleteMany({ ecoleId: ECOLE_ID }),
    EcoleProgramme.deleteMany({ ecoleId: ECOLE_ID }),
    Frais.deleteMany({ ecoleId: ECOLE_ID }),
    Paiement.deleteMany({ ecoleId: ECOLE_ID }),
    PortfolioItem.deleteMany({ ecoleId: ECOLE_ID }),
    Message.deleteMany({ ecoleId: ECOLE_ID }),
    User.deleteMany({
      ecoleId: ecoleIdArg,
      roles: { $in: ['ENSEIGNANT', 'PARENT'] },
    }),
  ]);
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);

  const school = (await School.findById(ECOLE_ID).lean()) as Record<
    string,
    unknown
  > | null;
  if (!school) {
    throw new Error(`Ecole introuvable: ${ecoleIdArg}`);
  }
  const typeEtablissement = String(school.typeEtablissement ?? 'college');

  await cleanTargetSchool();

  const passwordHash = await hash(DEMO_PASSWORD, 10);
  const schoolName = String(school.nom ?? 'Ecole cible');

  const sectionDefs = sectionDefsForType(typeEtablissement, parNiveau || 1);

  const sections: SectionDoc[] = [];
  const teacherDocs: Record<string, unknown>[] = [];

  for (const def of sectionDefs) {
    for (let i = 0; i < def.count; i++) {
      const teacherId = new Types.ObjectId();
      const teacherName = `${def.niveau}${def.serie ? '-' + def.serie : ''}-${String.fromCharCode(65 + i)}`;
      teacherDocs.push({
        _id: teacherId,
        // Suffixe unique (teacherId) : sans lui, deux écoles ayant la même
        // forme de sections (ex. "TPS A") généraient le MÊME email, ce qui
        // fait échouer tout le seed dès la 2e école (E11000 sur l'index
        // unique users.email — cf. parent.${eleveId} plus bas, même logique).
        email: `ens.${teacherName.toLowerCase()}.${teacherId.toString().slice(-6)}@demo-doniso.ci`,
        passwordHash,
        roles: ['ENSEIGNANT'],
        ecoleId: ecoleIdArg,
        prenom: pick([...PRENOMS_F, ...PRENOMS_M]),
        nom: pick(NOMS),
        mfaSecret: null,
        smsOptIn: true,
      });
      sections.push({
        _id: new Types.ObjectId(),
        nom: `${def.niveau}${def.serie ? ' ' + def.serie : ''} ${String.fromCharCode(65 + i)}`,
        niveau: def.niveau,
        serie: def.serie,
        cycle: def.cycle,
        enseignantId: teacherId,
      });
    }
  }

  await User.insertMany(teacherDocs);
  await Section.insertMany(
    sections.map((s) => ({
      _id: s._id,
      ecoleId: ECOLE_ID,
      nom: s.nom,
      niveau: s.niveau,
      serie: s.serie,
      enseignantId: s.enseignantId,
      capacite: CYCLE_PAR_NIVEAU[s.niveau] === 'maternelle' ? 28 : 45,
      anneeScol,
      active: true,
    })),
  );

  // Programmes + emploi du temps : uniquement pour les sections notées par
  // matière (primaire → lycée). Le préscolaire est suivi par compétences
  // (Acquis), sans grille horaire par matière.
  const programmeKeys = new Map<
    string,
    { niveau: string; serie: string | null; matieres: Matiere[] }
  >();
  for (const section of sections) {
    const matieres = matieresForSection(section.niveau, section.serie);
    if (matieres.length === 0) continue;
    programmeKeys.set(`${section.niveau}:${section.serie ?? ''}`, {
      niveau: section.niveau,
      serie: section.serie,
      matieres,
    });
  }
  const programmeDocs = [...programmeKeys.values()].map((program) => ({
    ecoleId: ECOLE_ID,
    niveau: program.niveau,
    serie: program.serie,
    matieres: program.matieres.map((m) => ({
      code: m.code,
      libelle: m.libelle,
      coefficient: m.coefficient,
      horaireHebdo: m.horaireHebdo,
      obligatoire: true,
    })),
    domaines: [],
    customise: true,
  }));
  if (programmeDocs.length > 0) await EcoleProgramme.insertMany(programmeDocs);

  const timetableBatch = sections.flatMap((section) => buildTimetable(section));
  if (timetableBatch.length > 0) await EmploiDuTemps.insertMany(timetableBatch);

  await TeacherProfile.insertMany(
    sections.map((s) => ({
      ecoleId: ECOLE_ID,
      enseignantId: s.enseignantId,
      statutEmploi: pick(['CDI', 'CDD', 'contractuel']),
      diplomes: [
        {
          niveau: pick(['licence', 'master', 'CAPES']),
          institution: 'ENS Abidjan',
          anneeObtention: range(2012, 2024),
          intitule: 'Sciences de l education',
        },
      ],
      specialisation:
        matieresForSection(s.niveau, s.serie)[0]?.libelle ?? 'Polyvalent',
      anneeExperience: range(2, 18),
      dateEmbauche: new Date(range(2014, 2025), range(0, 8), range(1, 28)),
      diplomePrincipal: pick(['licence', 'master', 'CAPES']),
    })),
  );

  await Facility.insertMany([
    ...sections.map((s) => ({
      ecoleId: ECOLE_ID,
      nom: `Salle ${s.nom}`,
      type: 'salle_classe',
      superficie: range(45, 75),
      capacite: 45,
      etat: pick(['bon', 'bon', 'acceptable']),
      equipements: ['tableau', 'tables-bancs', 'ventilateur'],
      actif: true,
    })),
    {
      ecoleId: ECOLE_ID,
      nom: 'Bureau direction',
      type: 'bureau',
      superficie: 24,
      capacite: 4,
      etat: 'bon',
      equipements: ['ordinateur', 'armoire'],
      actif: true,
    },
    {
      ecoleId: ECOLE_ID,
      nom: 'Bibliotheque',
      type: 'bibliotheque',
      superficie: 60,
      capacite: 35,
      etat: 'bon',
      equipements: ['rayonnages', 'coin lecture'],
      actif: true,
    },
    {
      ecoleId: ECOLE_ID,
      nom: 'Bloc sanitaire eleves',
      type: 'bloc_sanitaire',
      superficie: 42,
      capacite: null,
      etat: 'acceptable',
      equipements: ['lavabos'],
      actif: true,
    },
  ]);

  const eleves: EleveDoc[] = [];
  const parentDocs: Record<string, unknown>[] = [];
  const eleveDocs: Record<string, unknown>[] = [];

  for (const section of sections) {
    const effectif =
      section.cycle === 'maternelle' ? range(16, 24) : range(24, 32);
    for (let i = 0; i < effectif; i++) {
      const isGirl = Math.random() < 0.48;
      const parentId = new Types.ObjectId();
      const eleveId = new Types.ObjectId();
      const prenomParent = pick(isGirl ? PRENOMS_F : PRENOMS_M);
      const nom = pick(NOMS);
      const prenomEleve = isGirl ? pick(PRENOMS_F) : pick(PRENOMS_M);
      const health = santePaiForStudent();

      parentDocs.push({
        _id: parentId,
        email: `parent.${eleveId.toString().slice(-8)}@demo-doniso.ci`,
        passwordHash,
        roles: ['PARENT'],
        ecoleId: ecoleIdArg,
        prenom: prenomParent,
        nom,
        telephone: `+225 07 ${range(10, 99)} ${range(10, 99)} ${range(10, 99)} ${range(10, 99)}`,
        mfaSecret: null,
        smsOptIn: true,
      });

      eleveDocs.push({
        _id: eleveId,
        ecoleId: ECOLE_ID,
        sectionId: section._id,
        parentIds: [parentId],
        prenom: prenomEleve,
        nom,
        dateNaissance: birthDateForLevel(section.niveau),
        genre: isGirl ? 'Fille' : 'Garçon',
        actif: true,
        inscritCantine: Math.random() < 0.35,
        nationalite: Math.random() < 0.92 ? 'CI' : pick(['ML', 'BF', 'GN']),
        responsablesLegaux: [
          {
            type: 'pere',
            prenom: prenomParent,
            nom,
            telephone: `+225 07 ${range(10, 99)} ${range(10, 99)} ${range(10, 99)} ${range(10, 99)}`,
            email: `parent.${eleveId.toString().slice(-8)}@demo-doniso.ci`,
            adresse: String(school.ville ?? ''),
            situationFamiliale: null,
            autoriteParentale: true,
          },
        ],
        consentementImage: {
          accord: Math.random() < 0.7,
          dateSignature: new Date(),
          dateRetrait: null,
        },
        sante: health.sante,
        vulnerabilite: {
          situationHandicap: health.hasPai
            ? Math.random() < 0.15
            : Math.random() < 0.02,
          typeHandicap: null,
          amenagementRequis: health.hasPai,
          orphelin: Math.random() < 0.08 ? 'partiel' : 'non',
          deplaceInterne: Math.random() < 0.04,
          enfantRefugie: Math.random() < 0.02,
          risqueDecrochage: Math.random() < 0.08 ? 'surveille' : 'aucun',
          priseEnChargeSociale: Math.random() < 0.12,
          observations: null,
          miseAJour: new Date(),
        },
      });
      eleves.push({
        _id: eleveId,
        sectionId: section._id,
        niveau: section.niveau,
        cycle: section.cycle,
        parentId,
        enseignantId: section.enseignantId,
        prenom: prenomEleve,
        nom,
      });
    }
  }

  await User.insertMany(parentDocs);
  await Eleve.insertMany(eleveDocs);

  const presenceDates = recentSchoolDays(10);
  const presenceBatch: Record<string, unknown>[] = [];
  for (const eleve of eleves) {
    for (const date of presenceDates) {
      for (const session of ['matin', 'apres_midi']) {
        const statut = presenceStatus();
        presenceBatch.push({
          ecoleId: ECOLE_ID,
          eleveId: eleve._id,
          sectionId: eleve.sectionId,
          date,
          session,
          statut,
          note:
            statut === 'absent'
              ? pick([
                  'Absence non signalee par la famille',
                  'Absence a verifier',
                  'Parent a contacter',
                ])
              : statut === 'justifie'
                ? pick([
                    'Certificat medical recu',
                    'Mot du parent recu',
                    'Rendez-vous familial signale',
                  ])
                : null,
          saisiPar: eleve.enseignantId.toString(),
        });
      }
    }
  }
  await Presence.insertMany(presenceBatch);

  const paiEleves = eleveDocs.filter((e) => e.sante).length;
  const absentEvents = presenceBatch.filter(
    (p) => p.statut === 'absent',
  ).length;
  const justifiedEvents = presenceBatch.filter(
    (p) => p.statut === 'justifie',
  ).length;

  const messageBatch: Record<string, unknown>[] = [];
  const expireAt = new Date(Date.now() + 365 * 24 * 3600 * 1000);
  for (const eleve of eleves.slice(0, Math.min(70, eleves.length))) {
    const createdAt = new Date(Date.now() - range(1, 20) * 24 * 3600 * 1000);
    const hasHealth = eleveDocs.some(
      (doc) => String(doc._id) === eleve._id.toString() && doc.sante,
    );
    const parentToTeacher = hasHealth
      ? `Bonjour, je confirme que le PAI de ${eleve.prenom} est a jour. Merci de me prevenir en cas de symptomes.`
      : pick([
          `Bonjour, ${eleve.prenom} sera absent ce matin pour rendez-vous familial.`,
          `Bonjour, pouvez-vous me confirmer la reception du justificatif d absence de ${eleve.prenom} ?`,
          `Bonjour, ${eleve.prenom} a oublie son cahier de liaison. Je le remettrai demain.`,
          `Bonjour, merci pour le suivi. Pouvez-vous me dire comment se passe la participation de ${eleve.prenom} ?`,
        ]);
    messageBatch.push({
      ecoleId: ECOLE_ID,
      expediteurId: eleve.parentId,
      destinataireId: eleve.enseignantId,
      sujet: hasHealth
        ? `PAI - ${eleve.prenom} ${eleve.nom}`
        : pick(['Absence a justifier', 'Suivi scolaire', 'Information parent']),
      corps: encrypt(parentToTeacher),
      lu: Math.random() < 0.72,
      expireAt,
      createdAt,
    });

    messageBatch.push({
      ecoleId: ECOLE_ID,
      expediteurId: eleve.enseignantId,
      destinataireId: eleve.parentId,
      sujet: pick([
        'Reponse suivi absence',
        'Information vie scolaire',
        'Point hebdomadaire',
      ]),
      corps: encrypt(
        pick([
          `Bonjour, nous avons bien note l information concernant ${eleve.prenom}.`,
          `Bonjour, ${eleve.prenom} a repris les cours normalement. Merci pour votre retour.`,
          `Bonjour, merci de fournir le justificatif d absence au plus tard demain matin.`,
          `Bonjour, ${eleve.prenom} progresse bien. Nous restons attentifs a son assiduite.`,
        ]),
      ),
      lu: Math.random() < 0.55,
      expireAt,
      createdAt: new Date(createdAt.getTime() + range(1, 7) * 3600 * 1000),
    });
  }
  await Message.insertMany(messageBatch);

  const minio = createMinioClient();
  if (!(await minio.bucketExists(MINIO_BUCKET))) {
    await minio.makeBucket(MINIO_BUCKET, 'eu-west-1');
  }

  const bannerFooter =
    schoolName.length > 46 ? `${schoolName.slice(0, 43)}...` : schoolName;
  const byNiveau = new Map<string, SectionDoc[]>();
  for (const section of sections) {
    const key = `${section.niveau}:${section.serie ?? ''}`;
    byNiveau.set(key, [...(byNiveau.get(key) ?? []), section]);
  }
  const premiereSection = sections[0];
  const deuxiemeSection = sections[Math.min(1, sections.length - 1)];
  const derniereSection = sections[sections.length - 1];

  const agendaDefinitions = [
    {
      daysOffset: 2,
      sectionId: null,
      titre: 'Rentrée pédagogique et coordination',
      description:
        'Réunion de cadrage des équipes, rappel des objectifs du trimestre et des priorités de suivi.',
      type: 'REUNION',
      destinataires: 'ecole',
      visibleParents: true,
      cover: {
        path: `${ecoleIdArg}/agenda/rentree-pedagogique.svg`,
        title: 'Rentrée pédagogique',
        subtitle: 'Coordination des équipes et priorités du trimestre',
        colors: ['#0f766e', '#1d4ed8'],
        accent: '#14b8a6',
      },
    },
    {
      daysOffset: 5,
      sectionId: premiereSection._id,
      titre: `Réunion parents - ${premiereSection.nom}`,
      description:
        'Présentation des équipes, du calendrier des évaluations et des attentes de l’année.',
      type: 'REUNION',
      destinataires: 'section',
      visibleParents: true,
      cover: {
        path: `${ecoleIdArg}/agenda/reunion-classe.svg`,
        title: 'Réunion parents',
        subtitle: `${premiereSection.nom} - calendrier et accompagnement`,
        colors: ['#1e3a8a', '#4338ca'],
        accent: '#60a5fa',
      },
    },
    {
      daysOffset: 8,
      sectionId: null,
      titre: 'Atelier santé, PAI et prévention',
      description:
        'Rappel des procédures santé, PAI et personnes à contacter en cas d’urgence.',
      type: 'RAPPEL',
      destinataires: 'familles',
      visibleParents: true,
      cover: {
        path: `${ecoleIdArg}/agenda/atelier-sante-pai.svg`,
        title: 'Santé & PAI',
        subtitle: 'Prévention et suivi des élèves',
        colors: ['#065f46', '#0ea5e9'],
        accent: '#34d399',
      },
    },
    {
      daysOffset: 13,
      sectionId: null,
      titre: 'Journée portes ouvertes et orientation',
      description:
        'Accueil des familles, présentation des parcours et des activités de l’établissement.',
      type: 'ACTIVITE',
      destinataires: 'familles',
      visibleParents: true,
      cover: {
        path: `${ecoleIdArg}/agenda/portes-ouvertes.svg`,
        title: 'Portes ouvertes',
        subtitle: 'Découverte des parcours et activités',
        colors: ['#7c2d12', '#f59e0b'],
        accent: '#f97316',
      },
    },
    {
      daysOffset: 18,
      sectionId: deuxiemeSection._id,
      titre: 'Sortie culturelle à la bibliothèque',
      description:
        'Séance de lecture encadrée et activité de découverte documentaire.',
      type: 'SORTIE',
      destinataires: 'section',
      visibleParents: true,
      cover: {
        path: `${ecoleIdArg}/agenda/sortie-bibliotheque.svg`,
        title: 'Sortie culturelle',
        subtitle: 'Lecture et découverte documentaire',
        colors: ['#4c1d95', '#db2777'],
        accent: '#a855f7',
      },
    },
    {
      daysOffset: 24,
      sectionId: derniereSection._id,
      titre: 'Concours interclasses et esprit d’équipe',
      description:
        'Animation sportive et pédagogique pour renforcer la cohésion des classes.',
      type: 'RYTHME',
      destinataires: 'section',
      visibleParents: true,
      cover: {
        path: `${ecoleIdArg}/agenda/interclasses.svg`,
        title: 'Interclasses',
        subtitle: 'Sport, cohésion et esprit d’équipe',
        colors: ['#7f1d1d', '#dc2626'],
        accent: '#fb7185',
      },
    },
  ] as const;

  const agendaBatch: Record<string, unknown>[] = [];
  for (const item of agendaDefinitions) {
    await uploadAgendaCover(
      minio,
      item.cover.path,
      item.cover.title,
      item.cover.subtitle,
      item.cover.colors,
      item.cover.accent,
      bannerFooter,
    );
    agendaBatch.push({
      ecoleId: ECOLE_ID,
      titre: item.titre,
      description: item.description,
      dateDebut: futureDate(item.daysOffset, 9),
      dateFin: futureDate(item.daysOffset, 11),
      type: item.type,
      destinataires: item.destinataires,
      sectionId: item.sectionId ? item.sectionId : null,
      coverMinioPath: item.cover.path,
      creePar: sections[0].enseignantId,
      visibleParents: item.visibleParents,
    });
  }
  await Evenement.insertMany(agendaBatch);

  // ── Évaluations (primaire → lycée) ────────────────────────────────────
  const evalBatch: Record<string, unknown>[] = [];
  for (const eleve of eleves) {
    if (eleve.cycle === 'maternelle') continue;
    const base = eleve.niveau === 'Tle' ? 11.5 : 12.5;
    const section = sections.find((item) => item._id.equals(eleve.sectionId));
    const matieres = section
      ? matieresForSection(section.niveau, section.serie)
      : [];
    for (const trimestre of ['T1', 'T2']) {
      for (const matiere of matieres) {
        evalBatch.push({
          ecoleId: ECOLE_ID,
          eleveId: eleve._id,
          sectionId: eleve.sectionId,
          matiere: matiere.libelle,
          type: 'devoir',
          note: note(base),
          bareme: 20,
          coefficient: matiere.coefficient,
          trimestre,
          anneeScol,
          dateEval: new Date(2025, trimestre === 'T1' ? 10 : 1, range(1, 28)),
          commentaire: null,
          saisiPar: sections[0].enseignantId,
        });
      }
    }
  }
  if (evalBatch.length > 0) await Evaluation.insertMany(evalBatch);

  // ── Acquis (préscolaire) ──────────────────────────────────────────────
  // Nécessite le référentiel de compétences de cette école (TPS/PS/MS/GS) —
  // cf. seed-referentiel.ts, lancé au préalable par l'orchestrateur seed-demo.ts.
  const acquisBatch: Record<string, unknown>[] = [];
  const maternelleNiveaux = [
    ...new Set(
      eleves.filter((e) => e.cycle === 'maternelle').map((e) => e.niveau),
    ),
  ];
  if (maternelleNiveaux.length > 0) {
    const competences = await CompetenceRef.find({
      ecoleId: ECOLE_ID,
      niveau: { $in: maternelleNiveaux },
    }).lean();
    if (competences.length === 0) {
      console.warn(
        `⚠️  Aucune compétence trouvée pour ${maternelleNiveaux.join(', ')} — ` +
          `lancez d'abord: npx ts-node -r tsconfig-paths/register scripts/seed-referentiel.ts ${ecoleIdArg}`,
      );
    } else {
      const parNiveauComp = new Map<string, typeof competences>();
      for (const c of competences) {
        const key = String((c as { niveau?: string }).niveau);
        parNiveauComp.set(key, [...(parNiveauComp.get(key) ?? []), c]);
      }
      for (const eleve of eleves) {
        if (eleve.cycle !== 'maternelle') continue;
        const comps = parNiveauComp.get(eleve.niveau) ?? [];
        for (const c of comps) {
          acquisBatch.push({
            ecoleId: ECOLE_ID,
            eleveId: eleve._id,
            competence: (c as { libelle?: string }).libelle,
            domaine: (c as { domaine?: string | null }).domaine ?? null,
            niveau: niveauMaitrise(),
            commentaire: null,
            saisiPar: eleve.enseignantId.toString(),
            periode: periodeAcquis,
          });
        }
      }
      if (acquisBatch.length > 0) await Acquis.insertMany(acquisBatch);
    }
  }

  const fraisBatch: Record<string, unknown>[] = [];
  const paiementBatch: Record<string, unknown>[] = [];
  let receipt = 0;
  for (const eleve of eleves) {
    for (const item of [
      {
        libelle: 'Inscription annuelle',
        type: 'INSCRIPTION',
        montantDu: 50000,
      },
      { libelle: 'Mensualite Mai', type: 'MENSUALITE', montantDu: 30000 },
      {
        libelle: 'Fournitures pedagogiques',
        type: 'MATERIEL',
        montantDu: 15000,
      },
    ]) {
      const fraisId = new Types.ObjectId();
      const payState = Math.random();
      const montantPaye =
        payState < 0.58
          ? item.montantDu
          : payState < 0.78
            ? Math.floor(item.montantDu / 2)
            : 0;
      const statut =
        montantPaye === 0
          ? 'IMPAYE'
          : montantPaye < item.montantDu
            ? 'PARTIEL'
            : 'SOLDE';
      fraisBatch.push({
        _id: fraisId,
        ecoleId: ECOLE_ID,
        eleveId: eleve._id,
        ...item,
        montantPaye,
        statut,
        anneeScol,
        dateEcheance: new Date(2026, 4, range(1, 28)),
      });
      if (montantPaye > 0) {
        receipt++;
        paiementBatch.push({
          ecoleId: ECOLE_ID,
          fraisId,
          eleveId: eleve._id,
          montant: montantPaye,
          modePaiement: Math.random() < 0.45 ? 'MOBILE_MONEY' : 'ESPECES',
          reference: `DEMO-${ecoleIdArg.slice(-6)}-${receipt}`,
          saisiPar: sections[0].enseignantId.toString(),
          numeroRecu: `DEMO-${ecoleIdArg.slice(-6)}-2026-${String(receipt).padStart(5, '0')}`,
          date: new Date(2026, 4, range(1, 20)),
        });
      }
    }
  }
  await Frais.insertMany(fraisBatch);
  await Paiement.insertMany(paiementBatch);

  // NB : ne force plus `typeEtablissement` (bug corrigé — l'ancien code
  // écrasait systématiquement le type réel de l'école en 'lycee').
  await School.updateOne(
    { _id: ECOLE_ID },
    {
      $set: {
        statut: 'active',
        adminCompteActif: true,
        pays: school.pays ?? 'CI',
        devise: school.devise ?? 'XOF',
      },
    },
  );

  console.log(
    `Seed termine pour ${schoolName} (${ecoleIdArg}) — type: ${typeEtablissement}`,
  );
  console.log(`Sections: ${sections.length}`);
  console.log(`Enseignants: ${teacherDocs.length}`);
  console.log(`Parents: ${parentDocs.length}`);
  console.log(`Eleves: ${eleves.length}`);
  console.log(`Presences: ${presenceBatch.length}`);
  console.log(`Absences non justifiees: ${absentEvents}`);
  console.log(`Absences justifiees: ${justifiedEvents}`);
  console.log(`Fiches sante/PAI: ${paiEleves}`);
  console.log(`Messages parent-ecole: ${messageBatch.length}`);
  console.log(`Programmes cours: ${programmeDocs.length}`);
  console.log(`Creneaux emploi du temps: ${timetableBatch.length}`);
  console.log(`Evaluations: ${evalBatch.length}`);
  console.log(`Acquis (préscolaire): ${acquisBatch.length}`);
  console.log(`Frais: ${fraisBatch.length}`);
  console.log(`Paiements: ${paiementBatch.length}`);
  console.log(
    'Mot de passe des comptes demo enseignants/parents: défini via DEMO_SEED_PASSWORD',
  );

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error('Seed echoue:', error);
  await mongoose.disconnect();
  process.exit(1);
});
