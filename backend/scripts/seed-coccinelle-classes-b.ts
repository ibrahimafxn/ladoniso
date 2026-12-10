import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose, { Types } from 'mongoose';
import { hash } from 'bcryptjs';
import {
  GROUPES_ETHNIQUES,
  type GroupeEthnique,
  pickIdentite,
  pickNomGroupe,
  pickPrenomGroupe,
} from './lib/noms-ivoiriens';
import { requireSeedPassword } from './lib/seed-credentials';

/**
 * Seed additif pour La Coccinelle Montessori.
 *
 * Usage:
 *   npm run seed:coccinelle-classes-b -- [ecoleId|nom] [--dry-run]
 */

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const ANNEE_SCOL = '2025-2026';
const DEFAULT_SELECTOR = 'coccinelle montessori';
// SEC-FIX : mot de passe lu depuis l'environnement (jamais versionné).
const DEMO_PASSWORD = requireSeedPassword('DEMO_SEED_PASSWORD');
const MARKER = 'coccinelle-classes-b-2025-2026';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const selector = args.find((arg) => !arg.startsWith('--')) ?? DEFAULT_SELECTOR;

const School = mongoose.model(
  'CocciBSeedSchool',
  new mongoose.Schema({}, { collection: 'schools', strict: false }),
);
const User = mongoose.model(
  'CocciBSeedUser',
  new mongoose.Schema({}, { collection: 'users', strict: false }),
);
const Section = mongoose.model(
  'CocciBSeedSection',
  new mongoose.Schema({}, { collection: 'sections', strict: false }),
);
const Eleve = mongoose.model(
  'CocciBSeedEleve',
  new mongoose.Schema({}, { collection: 'eleves', strict: false }),
);
const TeacherProfile = mongoose.model(
  'CocciBSeedTeacherProfile',
  new mongoose.Schema({}, { collection: 'teacher_profiles', strict: false }),
);
const EmploiDuTemps = mongoose.model(
  'CocciBSeedEmploiDuTemps',
  new mongoose.Schema({}, { collection: 'emploi_du_temps', strict: false }),
);
const Presence = mongoose.model(
  'CocciBSeedPresence',
  new mongoose.Schema({}, { collection: 'presences', strict: false }),
);

type LooseDoc = Record<string, any>;
type LeanDoc = LooseDoc & { _id: Types.ObjectId };

type SectionPlan = {
  niveau: string;
  effectifMin: number;
  effectifMax: number;
  capacite: number;
};

const SECTION_PLAN: SectionPlan[] = [
  { niveau: 'TPS', effectifMin: 12, effectifMax: 14, capacite: 24 },
  { niveau: 'PS', effectifMin: 14, effectifMax: 16, capacite: 26 },
  { niveau: 'MS', effectifMin: 16, effectifMax: 18, capacite: 28 },
  { niveau: 'GS', effectifMin: 16, effectifMax: 20, capacite: 30 },
  { niveau: 'CP1', effectifMin: 18, effectifMax: 22, capacite: 32 },
  { niveau: 'CP2', effectifMin: 18, effectifMax: 22, capacite: 32 },
  { niveau: 'CE1', effectifMin: 18, effectifMax: 22, capacite: 34 },
  { niveau: 'CE2', effectifMin: 18, effectifMax: 24, capacite: 34 },
  { niveau: 'CM1', effectifMin: 18, effectifMax: 24, capacite: 36 },
  { niveau: 'CM2', effectifMin: 18, effectifMax: 24, capacite: 36 },
];

const MATERNELLE_LEVELS = new Set(['TPS', 'PS', 'MS', 'GS']);

const SUBJECTS_MATERNELLE = [
  { matiere: 'Langage', couleur: '#2563eb' },
  { matiere: 'Maths Montessori', couleur: '#7c3aed' },
  { matiere: 'Eveil du monde', couleur: '#16a34a' },
  { matiere: 'Motricite', couleur: '#dc2626' },
  { matiere: 'Arts plastiques', couleur: '#db2777' },
  { matiere: 'Vie pratique', couleur: '#ca8a04' },
];

const SUBJECTS_PRIMAIRE = [
  { matiere: 'Francais', couleur: '#2563eb' },
  { matiere: 'Mathematiques', couleur: '#7c3aed' },
  { matiere: 'Sciences', couleur: '#16a34a' },
  { matiere: 'Histoire-Geographie', couleur: '#ca8a04' },
  { matiere: 'Anglais', couleur: '#0891b2' },
  { matiere: 'EDHC', couleur: '#475569' },
  { matiere: 'EPS', couleur: '#dc2626' },
];

const TIMETABLE_SLOTS = [
  ['08:00', '09:00'],
  ['09:00', '10:00'],
  ['10:15', '11:15'],
  ['11:15', '12:00'],
  ['14:00', '15:00'],
  ['15:00', '16:00'],
] as const;

function random(): number {
  return Math.random();
}

function range(min: number, max: number): number {
  return min + Math.floor(random() * (max - min + 1));
}

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(random() * items.length)];
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function cycleForNiveau(niveau: string): 'maternelle' | 'primaire' {
  return MATERNELLE_LEVELS.has(niveau) ? 'maternelle' : 'primaire';
}

function birthDateForNiveau(niveau: string): Date {
  const yearByLevel: Record<string, number> = {
    TPS: 2023,
    PS: 2022,
    MS: 2021,
    GS: 2020,
    CP1: 2019,
    CP2: 2018,
    CE1: 2017,
    CE2: 2016,
    CM1: 2015,
    CM2: 2014,
  };
  return new Date(
    Date.UTC(yearByLevel[niveau] ?? 2018, range(0, 11), range(1, 27)),
  );
}

function telephone(): string {
  return `+225 07 ${range(10, 99)} ${range(10, 99)} ${range(10, 99)} ${range(10, 99)}`;
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function atIso(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function schoolQueryFromSelector(value: string): Record<string, unknown> {
  if (Types.ObjectId.isValid(value)) {
    return { _id: new Types.ObjectId(value) };
  }

  return { nom: new RegExp(escapeRegex(value), 'i') };
}

function subjectsFor(
  niveau: string,
): Array<{ matiere: string; couleur: string }> {
  return cycleForNiveau(niveau) === 'maternelle'
    ? SUBJECTS_MATERNELLE
    : SUBJECTS_PRIMAIRE;
}

function buildTimetable(
  sectionId: Types.ObjectId,
  ecoleId: Types.ObjectId,
  enseignantId: Types.ObjectId,
  niveau: string,
) {
  const subjects = subjectsFor(niveau);
  const docs: LooseDoc[] = [];

  for (let jour = 0; jour <= 4; jour += 1) {
    TIMETABLE_SLOTS.forEach(([heureDebut, heureFin], slotIndex) => {
      const subject = subjects[(jour + slotIndex) % subjects.length];
      docs.push({
        ecoleId,
        sectionId,
        jour,
        heureDebut,
        heureFin,
        matiere: subject.matiere,
        enseignantId,
        salle: `${niveau} B`,
        semaine: null,
        semainesAnnulees: [],
        description: null,
        couleur: subject.couleur,
        sourceDemo: MARKER,
      });
    });
  }

  return docs;
}

function lastSchoolDays(count: number): string[] {
  const days: string[] = [];
  const cursor = new Date(Date.UTC(2026, 4, 22));

  while (days.length < count) {
    const day = cursor.getUTCDay();
    if (day >= 1 && day <= 5) {
      days.push(cursor.toISOString().slice(0, 10));
    }
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  return days.reverse();
}

async function resolveSchool(): Promise<LeanDoc> {
  const school = await School.findOne(schoolQueryFromSelector(selector))
    .lean<LeanDoc>()
    .exec();
  if (!school) {
    throw new Error(`Etablissement introuvable: ${selector}`);
  }
  return school;
}

async function ensureTeacherProfile(
  ecoleId: Types.ObjectId,
  enseignantId: Types.ObjectId,
  niveau: string,
  write: boolean,
): Promise<boolean> {
  const existing = await TeacherProfile.findOne({ ecoleId, enseignantId })
    .lean()
    .exec();
  if (existing) {
    return false;
  }

  if (write) {
    await TeacherProfile.create({
      ecoleId,
      enseignantId,
      statutEmploi: pick(['CDI', 'CDD', 'contractuel']),
      diplomes: [
        {
          niveau: pick(['CAP', 'CEAP', 'licence', 'master']),
          institution:
            cycleForNiveau(niveau) === 'maternelle'
              ? 'Centre Montessori Abidjan'
              : 'CAFOP / ENS Abidjan',
          anneeObtention: range(2011, 2023),
          intitule:
            cycleForNiveau(niveau) === 'maternelle'
              ? 'Pedagogie prescolaire'
              : 'Sciences de l education',
        },
      ],
      specialisation:
        cycleForNiveau(niveau) === 'maternelle'
          ? 'Prescolaire et Montessori'
          : 'Primaire',
      anneeExperience: range(4, 18),
      dateEmbauche: new Date(
        Date.UTC(range(2012, 2023), range(0, 8), range(1, 27)),
      ),
      diplomePrincipal: pick(['CAP', 'CEAP', 'licence', 'master']),
      sourceDemo: MARKER,
    });
  }

  return true;
}

async function teacherLoad(
  ecoleId: Types.ObjectId,
): Promise<Map<string, number>> {
  const sections = await Section.find(
    { ecoleId, active: true, enseignantId: { $ne: null } },
    { enseignantId: 1 },
  )
    .lean<LeanDoc[]>()
    .exec();
  const load = new Map<string, number>();

  for (const section of sections) {
    const id = String(section.enseignantId);
    load.set(id, (load.get(id) ?? 0) + 1);
  }

  return load;
}

async function selectOrCreateTeacher(params: {
  ecoleId: Types.ObjectId;
  ecoleIdStr: string;
  niveau: string;
  passwordHash: string;
  usedTeacherIds: Set<string>;
  loadByTeacher: Map<string, number>;
  write: boolean;
}): Promise<{
  teacherId: Types.ObjectId;
  createdUser: boolean;
  createdProfile: boolean;
  label: string;
}> {
  const {
    ecoleId,
    ecoleIdStr,
    niveau,
    passwordHash,
    usedTeacherIds,
    loadByTeacher,
    write,
  } = params;
  const cycle = cycleForNiveau(niveau);
  const profiles = await TeacherProfile.find({ ecoleId })
    .lean<LeanDoc[]>()
    .exec();
  const profileByTeacher = new Map(
    profiles.map((profile) => [String(profile.enseignantId), profile]),
  );
  const teachers = await User.find({ ecoleId: ecoleIdStr, roles: 'ENSEIGNANT' })
    .lean<LeanDoc[]>()
    .exec();

  const candidates = teachers
    .filter((teacher) => !usedTeacherIds.has(String(teacher._id)))
    .map((teacher) => {
      const profile = profileByTeacher.get(String(teacher._id));
      const specialisation = String(
        profile?.specialisation ?? '',
      ).toLowerCase();
      const cycleScore =
        cycle === 'maternelle'
          ? Number(
              specialisation.includes('prescolaire') ||
                specialisation.includes('montessori'),
            )
          : Number(specialisation.includes('primaire'));

      return {
        teacher,
        cycleScore,
        load: loadByTeacher.get(String(teacher._id)) ?? 0,
      };
    })
    .sort(
      (a, b) =>
        b.cycleScore - a.cycleScore ||
        a.load - b.load ||
        String(a.teacher.email).localeCompare(String(b.teacher.email)),
    );

  const freeCandidate = candidates.find(
    (candidate) => candidate.load === 0 && candidate.cycleScore > 0,
  );
  if (freeCandidate) {
    const teacherId = freeCandidate.teacher._id;
    usedTeacherIds.add(String(teacherId));
    loadByTeacher.set(String(teacherId), 1);
    const createdProfile = await ensureTeacherProfile(
      ecoleId,
      teacherId,
      niveau,
      write,
    );

    return {
      teacherId,
      createdUser: false,
      createdProfile,
      label:
        `${freeCandidate.teacher.prenom ?? ''} ${freeCandidate.teacher.nom ?? ''}`.trim() ||
        String(freeCandidate.teacher.email),
    };
  }

  const identity = pickIdentite(random() < 0.55 ? 'F' : 'M');
  const teacherId = new Types.ObjectId();
  const email = `${slug(niveau)}.b.prof.${ecoleIdStr.slice(-6)}@demo-doniso.ci`;

  if (write) {
    await User.create({
      _id: teacherId,
      email,
      passwordHash,
      roles: ['ENSEIGNANT'],
      ecoleId: ecoleIdStr,
      prenom: identity.prenom,
      nom: identity.nom,
      telephone: telephone(),
      mfaSecret: null,
      smsOptIn: true,
      sourceDemo: MARKER,
    });
  }

  usedTeacherIds.add(String(teacherId));
  loadByTeacher.set(String(teacherId), 1);
  const createdProfile = await ensureTeacherProfile(
    ecoleId,
    teacherId,
    niveau,
    write,
  );

  return {
    teacherId,
    createdUser: true,
    createdProfile,
    label: `${identity.prenom} ${identity.nom}`,
  };
}

function buildStudentAndParent(params: {
  ecoleId: Types.ObjectId;
  ecoleIdStr: string;
  sectionId: Types.ObjectId;
  niveau: string;
  index: number;
  passwordHash: string;
}): { eleve: LeanDoc; parent: LeanDoc } {
  const { ecoleId, ecoleIdStr, sectionId, niveau, index, passwordHash } =
    params;
  const isGirl = random() < 0.5;
  const eleveId = new Types.ObjectId();
  const parentId = new Types.ObjectId();
  const studentIdentity = pickIdentite(isGirl ? 'F' : 'M');
  const parentSexe: 'F' | 'M' = random() < 0.55 ? 'F' : 'M';
  const parentPrenom = pickPrenomGroupe(
    studentIdentity.groupe as GroupeEthnique,
    parentSexe,
  );
  const parentNom =
    random() < 0.78
      ? studentIdentity.nom
      : pickNomGroupe(pick(GROUPES_ETHNIQUES));
  const parentType = parentSexe === 'F' ? 'mere' : 'pere';
  const email = `parent.${slug(niveau)}b.${String(index + 1).padStart(2, '0')}.${ecoleIdStr.slice(-6)}@demo-doniso.ci`;
  const phone = telephone();

  return {
    parent: {
      _id: parentId,
      email,
      passwordHash,
      roles: ['PARENT'],
      ecoleId: ecoleIdStr,
      prenom: parentPrenom,
      nom: parentNom,
      telephone: phone,
      mfaSecret: null,
      smsOptIn: true,
      sourceDemo: MARKER,
    },
    eleve: {
      _id: eleveId,
      ecoleId,
      prenom: studentIdentity.prenom,
      nom: studentIdentity.nom,
      dateNaissance: birthDateForNiveau(niveau),
      genre: isGirl ? 'Fille' : 'Garçon',
      sectionId,
      photoMinioPath: null,
      actif: true,
      inscritCantine: random() < 0.66,
      nationalite: random() < 0.93 ? 'CI' : pick(['BF', 'ML', 'GN', 'LR']),
      parentIds: [parentId],
      responsablesLegaux: [
        {
          type: parentType,
          prenom: parentPrenom,
          nom: parentNom,
          telephone: phone,
          email,
          adresse: 'Abidjan',
          situationFamiliale: null,
          autoriteParentale: true,
        },
      ],
      personnesAutorisees: [],
      sante: null,
      vulnerabilite: {
        situationHandicap: random() < 0.025,
        typeHandicap: null,
        amenagementRequis: random() < 0.05,
        orphelin: random() < 0.07 ? 'partiel' : 'non',
        deplaceInterne: random() < 0.02,
        enfantRefugie: random() < 0.01,
        risqueDecrochage: random() < 0.07 ? 'surveille' : 'aucun',
        priseEnChargeSociale: random() < 0.12,
        observations: null,
        miseAJour: new Date(),
      },
      consentementImage: {
        accord: random() < 0.78,
        dateSignature: new Date(),
        dateRetrait: null,
      },
      sourceDemo: MARKER,
    },
  };
}

function buildPresenceDocs(params: {
  ecoleId: Types.ObjectId;
  eleves: LeanDoc[];
  enseignantId: Types.ObjectId;
}): LooseDoc[] {
  const days = lastSchoolDays(8);
  const sessions = ['matin', 'apres_midi'] as const;
  const docs: LooseDoc[] = [];

  for (const eleve of params.eleves) {
    for (const day of days) {
      for (const session of sessions) {
        const absent = random() < 0.035;
        docs.push({
          ecoleId: params.ecoleId,
          eleveId: eleve._id,
          date: atIso(day),
          session,
          statut: absent
            ? random() < 0.65
              ? 'justifie'
              : 'absent'
            : eleve.inscritCantine && session === 'matin' && random() < 0.18
              ? 'cantine'
              : 'present',
          note: absent ? 'Saisie demo classe B' : null,
          saisiPar: String(params.enseignantId),
          sourceDemo: MARKER,
        });
      }
    }
  }

  return docs;
}

async function seed(): Promise<void> {
  if (process.env.NODE_ENV === 'production' && !dryRun) {
    throw new Error(
      'Refus de seed en NODE_ENV=production. Relancer avec --dry-run pour auditer.',
    );
  }

  await mongoose.connect(MONGO_URI);
  const school = await resolveSchool();
  const ecoleId = school._id;
  const ecoleIdStr = String(ecoleId);
  const passwordHash = await hash(DEMO_PASSWORD, 10);
  const loadByTeacher = await teacherLoad(ecoleId);
  const usedTeacherIds = new Set<string>();

  const summary = {
    sectionsCreated: 0,
    sectionsExisting: 0,
    teachersCreated: 0,
    profilesCreated: 0,
    parentsCreated: 0,
    elevesCreated: 0,
    timetableCreated: 0,
    presencesCreated: 0,
  };

  console.log(
    `${dryRun ? '[dry-run] ' : ''}Etablissement: ${school.nom ?? ecoleIdStr} (${ecoleIdStr})`,
  );

  for (const plan of SECTION_PLAN) {
    const sectionName = `${plan.niveau} B`;
    let section = await Section.findOne({
      ecoleId,
      nom: sectionName,
      anneeScol: ANNEE_SCOL,
    })
      .lean<LeanDoc>()
      .exec();
    const existingStudents = section
      ? await Eleve.countDocuments({
          ecoleId,
          sectionId: section._id,
          actif: true,
        })
      : 0;

    if (section && existingStudents > 0) {
      summary.sectionsExisting += 1;
      console.log(
        `- ${sectionName}: deja presente (${existingStudents} eleves), aucune duplication`,
      );
      continue;
    }

    const assignment = await selectOrCreateTeacher({
      ecoleId,
      ecoleIdStr,
      niveau: plan.niveau,
      passwordHash,
      usedTeacherIds,
      loadByTeacher,
      write: !dryRun,
    });

    if (assignment.createdUser) {
      summary.teachersCreated += 1;
    }
    if (assignment.createdProfile) {
      summary.profilesCreated += 1;
    }

    if (!section) {
      section = {
        _id: new Types.ObjectId(),
        ecoleId,
        nom: sectionName,
        niveau: plan.niveau,
        serie: null,
        enseignantId: assignment.teacherId,
        capacite: plan.capacite,
        anneeScol: ANNEE_SCOL,
        active: true,
        sourceDemo: MARKER,
      };

      if (!dryRun) {
        await Section.create(section);
      }
      summary.sectionsCreated += 1;
    } else if (!section.enseignantId && !dryRun) {
      await Section.updateOne(
        { _id: section._id },
        { $set: { enseignantId: assignment.teacherId, active: true } },
      );
      section.enseignantId = assignment.teacherId;
    }

    const effectif = range(plan.effectifMin, plan.effectifMax);
    const parentDocs: LeanDoc[] = [];
    const eleveDocs: LeanDoc[] = [];

    for (let index = 0; index < effectif; index += 1) {
      const docs = buildStudentAndParent({
        ecoleId,
        ecoleIdStr,
        sectionId: section._id,
        niveau: plan.niveau,
        index,
        passwordHash,
      });
      parentDocs.push(docs.parent);
      eleveDocs.push(docs.eleve);
    }

    const timetableDocs = buildTimetable(
      section._id,
      ecoleId,
      assignment.teacherId,
      plan.niveau,
    );
    const presenceDocs = buildPresenceDocs({
      ecoleId,
      eleves: eleveDocs,
      enseignantId: assignment.teacherId,
    });

    if (!dryRun) {
      if (parentDocs.length > 0) {
        await User.insertMany(parentDocs, { ordered: false });
      }
      if (eleveDocs.length > 0) {
        await Eleve.insertMany(eleveDocs, { ordered: false });
      }
      await EmploiDuTemps.deleteMany({
        ecoleId,
        sectionId: section._id,
        sourceDemo: MARKER,
      });
      await EmploiDuTemps.insertMany(timetableDocs);
      await Presence.insertMany(presenceDocs, { ordered: false });
    }

    summary.parentsCreated += parentDocs.length;
    summary.elevesCreated += eleveDocs.length;
    summary.timetableCreated += timetableDocs.length;
    summary.presencesCreated += presenceDocs.length;

    console.log(
      `- ${sectionName}: ${dryRun ? 'creerait' : 'cree'} ${effectif} eleves, enseignant ${assignment.label}`,
    );
  }

  console.log('\nRecapitulatif');
  console.table(summary);
}

seed()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
