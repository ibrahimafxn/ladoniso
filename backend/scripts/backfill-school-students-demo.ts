/**
 * Complète les écoles de démonstration qui n'ont aucun élève actif.
 *
 * Usage :
 *   npm run school:backfill-students-demo -- --dry-run
 *   npm run school:backfill-students-demo
 *
 * Le script est volontairement non destructif :
 * - une école qui possède déjà au moins un élève actif est ignorée ;
 * - les sections actives existantes sont réutilisées ;
 * - aucune donnée existante n'est supprimée ou remplacée.
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose, { Types } from 'mongoose';
import { NOMS, PRENOMS_F, PRENOMS_M } from './lib/noms-ivoiriens';

if (process.env.NODE_ENV === 'production') {
  console.error('Refus d’exécution : NODE_ENV=production.');
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const ANNEE_SCOL = '2025-2026';
const SOURCE_DEMO = 'national-student-backfill-2025-2026';
const DRY_RUN = process.argv.includes('--dry-run');

const School = mongoose.model(
  'BackfillStudentSchool',
  new mongoose.Schema({}, { collection: 'schools', strict: false }),
);
const Section = mongoose.model(
  'BackfillStudentSection',
  new mongoose.Schema({}, { collection: 'sections', strict: false }),
);
const Eleve = mongoose.model(
  'BackfillStudentEleve',
  new mongoose.Schema({}, { collection: 'eleves', strict: false }),
);
const User = mongoose.model(
  'BackfillStudentUser',
  new mongoose.Schema({}, { collection: 'users', strict: false }),
);
const Facility = mongoose.model(
  'BackfillStudentFacility',
  new mongoose.Schema({}, { collection: 'facilities', strict: false }),
);

interface SchoolDoc {
  _id: Types.ObjectId;
  nom?: string | null;
  regionDrena?: string | null;
  typeEtablissement?: string | null;
}

interface SectionDoc {
  _id: Types.ObjectId;
  ecoleId: Types.ObjectId;
  nom: string;
  niveau: string;
  enseignantId?: Types.ObjectId | null;
}

const MATERNELLE = ['TPS', 'PS', 'MS', 'GS'];
const PRIMAIRE = ['CP1', 'CP2', 'CE1', 'CE2', 'CM1', 'CM2'];
const COLLEGE = ['6e', '5e', '4e', '3e'];
const LYCEE = ['2nde', '1ere', 'Tle'];

function niveauxPourType(type?: string | null): string[] {
  if (type === 'maternelle' || type === 'prescolaire') return MATERNELLE;
  if (type === 'maternelle_primaire') return [...MATERNELLE, ...PRIMAIRE];
  if (type === 'primaire') return PRIMAIRE;
  if (type === 'college') return COLLEGE;
  if (type === 'lycee') return LYCEE;
  return [...COLLEGE, ...LYCEE.slice(0, 2)];
}

function pseudoRandom(seed: string): () => number {
  let state = 2166136261;
  for (const char of seed) {
    state ^= char.charCodeAt(0);
    state = Math.imul(state, 16777619);
  }
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(items: T[], random: () => number): T {
  return items[Math.floor(random() * items.length)];
}

function range(min: number, max: number, random: () => number): number {
  return Math.floor(random() * (max - min + 1)) + min;
}

function agePourNiveau(niveau: string): number {
  return ({
    TPS: 3, PS: 4, MS: 5, GS: 6,
    CP1: 7, CP2: 8, CE1: 9, CE2: 10, CM1: 11, CM2: 12,
    '6e': 13, '5e': 14, '4e': 15, '3e': 16,
    '2nde': 17, '1ere': 18, Tle: 19,
  } as Record<string, number>)[niveau] ?? 10;
}

function dateNaissance(niveau: string, random: () => number): Date {
  const annee = new Date().getFullYear() - agePourNiveau(niveau);
  return new Date(annee, range(0, 11, random), range(1, 28, random));
}

function vulnerabilite(random: () => number): Record<string, unknown> {
  const situationHandicap = random() < 0.025;
  return {
    situationHandicap,
    typeHandicap: situationHandicap ? pick(['moteur', 'visuel', 'auditif'], random) : null,
    amenagementRequis: situationHandicap && random() < 0.65,
    orphelin: random() < 0.06 ? 'partiel' : 'non',
    deplaceInterne: random() < 0.012,
    enfantRefugie: random() < 0.006,
    risqueDecrochage: random() < 0.055 ? 'surveille' : 'aucun',
    priseEnChargeSociale: random() < 0.08,
    observations: null,
    miseAJour: new Date(),
  };
}

async function countActiveStudents(ecoleId: Types.ObjectId): Promise<number> {
  return Eleve.countDocuments({
    ecoleId: { $in: [ecoleId, ecoleId.toString()] },
    actif: true,
  });
}

async function buildSections(
  school: SchoolDoc,
  teachers: Array<{ _id: Types.ObjectId }>,
  random: () => number,
): Promise<SectionDoc[]> {
  const existing = await Section.find({
    ecoleId: { $in: [school._id, school._id.toString()] },
    active: { $ne: false },
  }).lean<SectionDoc[]>().exec();
  if (existing.length > 0) return existing;

  const classroomCount = await Facility.countDocuments({
    ecoleId: { $in: [school._id, school._id.toString()] },
    type: 'salle_classe',
    actif: { $ne: false },
  });
  const niveaux = niveauxPourType(school.typeEtablissement);
  const sectionCount = Math.max(1, classroomCount || teachers.length || niveaux.length);
  const sections: SectionDoc[] = Array.from({ length: sectionCount }, (_, index) => {
    const niveau = niveaux[index % niveaux.length];
    const repetition = Math.floor(index / niveaux.length);
    const suffixe = String.fromCharCode(65 + repetition);
    return {
      _id: new Types.ObjectId(),
      ecoleId: school._id,
      nom: `${niveau}-${suffixe}`,
      niveau,
      enseignantId: teachers[index % Math.max(teachers.length, 1)]?._id ?? null,
    };
  });

  if (!DRY_RUN) {
    await Section.insertMany(sections.map((section) => ({
      ...section,
      capacite: range(28, 45, random),
      anneeScol: ANNEE_SCOL,
      active: true,
      sourceDemo: SOURCE_DEMO,
    })));
  }
  return sections;
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);

  const schools = await School.find({})
    .select('_id nom regionDrena typeEtablissement')
    .sort({ nom: 1 })
    .lean<SchoolDoc[]>()
    .exec();

  let schoolsUpdated = 0;
  let sectionsCreated = 0;
  let studentsCreated = 0;

  for (const school of schools) {
    if (await countActiveStudents(school._id) > 0) continue;

    const random = pseudoRandom(school._id.toString());
    const teachers = await User.find({
      ecoleId: { $in: [school._id, school._id.toString()] },
      roles: 'ENSEIGNANT',
    }).select('_id').lean<Array<{ _id: Types.ObjectId }>>().exec();
    const previousSectionCount = await Section.countDocuments({
      ecoleId: { $in: [school._id, school._id.toString()] },
      active: { $ne: false },
    });
    const sections = await buildSections(school, teachers, random);
    const newSectionCount = Math.max(0, sections.length - previousSectionCount);
    const students: Array<Record<string, unknown>> = [];

    for (const section of sections) {
      const effectif = range(20, 38, random);
      for (let index = 0; index < effectif; index++) {
        const fille = random() < 0.49;
        students.push({
          _id: new Types.ObjectId(),
          ecoleId: school._id,
          sectionId: section._id,
          parentIds: [],
          nom: pick(NOMS, random),
          prenom: pick(fille ? PRENOMS_F : PRENOMS_M, random),
          dateNaissance: dateNaissance(section.niveau, random),
          genre: fille ? 'Fille' : 'Garçon',
          actif: true,
          responsablesLegaux: [],
          personnesAutorisees: [],
          consentementImage: { accord: false, dateRetrait: null },
          vulnerabilite: vulnerabilite(random),
          sourceDemo: SOURCE_DEMO,
        });
      }
    }

    console.log(`- ${school.nom ?? school._id.toString()} | ${sections.length} section(s) | ${students.length} élève(s)`);
    if (!DRY_RUN && students.length > 0) await Eleve.insertMany(students);
    schoolsUpdated++;
    sectionsCreated += newSectionCount;
    studentsCreated += students.length;
  }

  console.log('');
  console.log(`${DRY_RUN ? 'Simulation' : 'Rattrapage terminé'} : ${schoolsUpdated} école(s), ${sectionsCreated} section(s), ${studentsCreated} élève(s).`);
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error('Rattrapage élèves échoué :', error instanceof Error ? error.message : error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});
