/**
 * Ajoute des évaluations fictives aux écoles de démonstration sans note.
 *
 * Usage :
 *   npm run school:backfill-evaluations-demo -- --dry-run
 *   npm run school:backfill-evaluations-demo
 *
 * Une école possédant déjà une évaluation pour l'année scolaire est ignorée.
 * Le script est donc non destructif et réexécutable sans doublon.
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose, { Types } from 'mongoose';

if (process.env.NODE_ENV === 'production') {
  console.error('Refus d’exécution : NODE_ENV=production.');
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const ANNEE_SCOL = '2025-2026';
const SOURCE_DEMO = 'national-evaluation-backfill-2025-2026';
const DRY_RUN = process.argv.includes('--dry-run');

const School = mongoose.model(
  'BackfillEvaluationSchool',
  new mongoose.Schema({}, { collection: 'schools', strict: false }),
);
const Section = mongoose.model(
  'BackfillEvaluationSection',
  new mongoose.Schema({}, { collection: 'sections', strict: false }),
);
const Eleve = mongoose.model(
  'BackfillEvaluationEleve',
  new mongoose.Schema({}, { collection: 'eleves', strict: false }),
);
const User = mongoose.model(
  'BackfillEvaluationUser',
  new mongoose.Schema({}, { collection: 'users', strict: false }),
);
const Evaluation = mongoose.model(
  'BackfillEvaluation',
  new mongoose.Schema({}, { collection: 'evaluations', strict: false }),
);

interface SchoolDoc {
  _id: Types.ObjectId;
  nom?: string | null;
}

interface StudentDoc {
  _id: Types.ObjectId;
  ecoleId: Types.ObjectId;
  sectionId: Types.ObjectId;
}

interface SectionDoc {
  _id: Types.ObjectId;
  niveau: string;
  enseignantId?: Types.ObjectId | null;
}

const MATERNELLE = ['Langage', 'Mathématiques', 'Motricité'];
const PRIMAIRE = ['Français', 'Mathématiques', 'Sciences'];
const COLLEGE = ['Français', 'Mathématiques', 'Anglais'];
const LYCEE = ['Mathématiques', 'Français', 'Sciences'];
const TRIMESTRES = [
  { trimestre: 'T1', dateEval: new Date('2025-11-20T00:00:00.000Z') },
  { trimestre: 'T2', dateEval: new Date('2026-02-19T00:00:00.000Z') },
  { trimestre: 'T3', dateEval: new Date('2026-05-14T00:00:00.000Z') },
];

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

function matieres(niveau: string): string[] {
  if (['TPS', 'PS', 'MS', 'GS'].includes(niveau)) return MATERNELLE;
  if (['CP1', 'CP2', 'CE1', 'CE2', 'CM1', 'CM2'].includes(niveau)) return PRIMAIRE;
  if (['6e', '5e', '4e', '3e'].includes(niveau)) return COLLEGE;
  return LYCEE;
}

function note(random: () => number): number {
  return Math.round((8 + random() * 9) * 2) / 2;
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);

  const schools = await School.find({})
    .select('_id nom')
    .sort({ nom: 1 })
    .lean<SchoolDoc[]>()
    .exec();

  let schoolsUpdated = 0;
  let evaluationsCreated = 0;

  for (const school of schools) {
    if (await Evaluation.countDocuments({ ecoleId: school._id, anneeScol: ANNEE_SCOL }) > 0) continue;

    const [students, sections, fallbackTeacher] = await Promise.all([
      Eleve.find({ ecoleId: school._id, actif: true })
        .select('_id ecoleId sectionId')
        .lean<StudentDoc[]>()
        .exec(),
      Section.find({ ecoleId: school._id, active: { $ne: false } })
        .select('_id niveau enseignantId')
        .lean<SectionDoc[]>()
        .exec(),
      User.findOne({ ecoleId: school._id.toString(), roles: 'ENSEIGNANT' })
        .select('_id')
        .lean<{ _id: Types.ObjectId } | null>()
        .exec(),
    ]);
    if (!fallbackTeacher || students.length === 0 || sections.length === 0) continue;

    const random = pseudoRandom(school._id.toString());
    const sectionsById = new Map(sections.map((section) => [section._id.toString(), section]));
    const evaluations: Array<Record<string, unknown>> = [];

    for (const student of students) {
      const section = sectionsById.get(student.sectionId.toString());
      if (!section) continue;
      const subjects = matieres(section.niveau);

      for (let index = 0; index < TRIMESTRES.length; index++) {
        evaluations.push({
          _id: new Types.ObjectId(),
          ecoleId: school._id,
          eleveId: student._id,
          sectionId: section._id,
          matiere: subjects[index % subjects.length],
          type: 'devoir',
          note: note(random),
          bareme: 20,
          coefficient: 1,
          trimestre: TRIMESTRES[index].trimestre,
          anneeScol: ANNEE_SCOL,
          dateEval: TRIMESTRES[index].dateEval,
          saisiPar: section.enseignantId ?? fallbackTeacher._id,
          commentaire: null,
          sourceDemo: SOURCE_DEMO,
        });
      }
    }

    console.log(`- ${school.nom ?? school._id.toString()} | ${evaluations.length} évaluation(s)`);
    if (!DRY_RUN) {
      for (let index = 0; index < evaluations.length; index += 1000) {
        await Evaluation.insertMany(evaluations.slice(index, index + 1000));
      }
    }
    schoolsUpdated++;
    evaluationsCreated += evaluations.length;
  }

  console.log('');
  console.log(`${DRY_RUN ? 'Simulation' : 'Rattrapage terminé'} : ${schoolsUpdated} école(s), ${evaluationsCreated} évaluation(s).`);
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error('Rattrapage évaluations échoué :', error instanceof Error ? error.message : error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});
