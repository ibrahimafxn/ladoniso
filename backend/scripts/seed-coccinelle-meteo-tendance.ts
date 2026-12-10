import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose, { AnyBulkWriteOperation, Types } from 'mongoose';

/**
 * Seed « tendance 7 jours » de la météo de l'école.
 *
 * La météo de l'école (widget direction) agrège plusieurs piliers dont la
 * « Tendance 7 j. », calculée par DashboardService.getPresences7Jours() : pour
 * chacun des 7 derniers jours calendaires (aujourd'hui inclus), le taux de
 * présence = (présents + cantine) / total. Ce seed alimente donc la collection
 * `presences` sur EXACTEMENT cette fenêtre, une saisie MATIN par élève et par
 * jour, pour une « semaine parfaite » : 100 % de présence chaque jour d'école.
 *
 * Intelligent / sûr :
 * - ancré sur « aujourd'hui » (la fenêtre réellement lue par la météo) ;
 * - samedis et dimanches IGNORÉS : aucune présence n'est saisie le week-end
 *   (pas d'école) — ces jours ne comptent donc pas dans la tendance ;
 * - 100 % de présence sur chaque jour d'école → tendance 7 j. = 100 % ;
 * - idempotent : upsert sur l'index unique {eleveId, date, session} ;
 * - marqué `sourceDemo` pour un nettoyage éventuel.
 *
 * Usage:
 *   npm run seed:coccinelle-meteo -- [ecoleId|nom] [--dry-run]
 */

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const DEFAULT_SELECTOR = 'coccinelle montessori';
const MARKER = 'coccinelle-meteo-tendance';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const selector = args.find((arg) => !arg.startsWith('--')) ?? DEFAULT_SELECTOR;

const School = mongoose.model('MeteoSeedSchool', new mongoose.Schema({}, { collection: 'schools', strict: false }));
const Eleve = mongoose.model('MeteoSeedEleve', new mongoose.Schema({}, { collection: 'eleves', strict: false }));
const User = mongoose.model('MeteoSeedUser', new mongoose.Schema({}, { collection: 'users', strict: false }));
const Presence = mongoose.model('MeteoSeedPresence', new mongoose.Schema({}, { collection: 'presences', strict: false }));

type LooseDoc = Record<string, any>;
type LeanDoc = LooseDoc & { _id: Types.ObjectId };

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function schoolQueryFromSelector(value: string): Record<string, unknown> {
  if (Types.ObjectId.isValid(value)) return { _id: new Types.ObjectId(value) };
  return { nom: new RegExp(escapeRegex(value), 'i') };
}

/** Fenêtre lue par getPresences7Jours : les 7 derniers jours, aujourd'hui inclus. */
function last7Days(now = new Date()): string[] {
  const days: string[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setUTCDate(d.getUTCDate() - i);
    days.push(d.toISOString().slice(0, 10));
  }
  return days;
}

/**
 * getPresencesJour interroge date ∈ [minuit UTC, +24h[. On ancre à minuit UTC :
 * c'est la valeur canonique utilisée par le reste de l'app, ce qui fait que
 * l'upsert {eleveId, date, session} ÉCRASE une éventuelle saisie existante du
 * jour au lieu de créer un doublon (qui fausserait le taux du jour).
 */
function presenceDate(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

function isWeekend(day: string): boolean {
  const jour = new Date(`${day}T00:00:00.000Z`).getUTCDay();
  return jour === 0 || jour === 6;
}

async function resolveSchool(): Promise<LeanDoc> {
  const school = await School.findOne(schoolQueryFromSelector(selector)).lean<LeanDoc>().exec();
  if (!school) throw new Error(`Établissement introuvable: ${selector}`);
  return school;
}

async function resolveAuthor(ecoleId: Types.ObjectId): Promise<string> {
  const staff = await User.findOne({
    $or: [{ ecoleId }, { ecoleId: ecoleId.toString() }],
    roles: { $in: ['DIRECTEUR', 'ADMIN', 'ENSEIGNANT', 'ATSEM'] },
  })
    .sort({ createdAt: 1 })
    .lean<LeanDoc>()
    .exec();
  return staff?._id?.toString() ?? ecoleId.toString();
}

async function bulkWriteChunked(model: mongoose.Model<any>, ops: AnyBulkWriteOperation[], chunkSize = 500): Promise<void> {
  for (let index = 0; index < ops.length; index += chunkSize) {
    await model.bulkWrite(ops.slice(index, index + chunkSize), { ordered: false });
  }
}

/**
 * Semaine parfaite : tous les élèves comptent comme présents (présent + cantine
 * comptent tous deux comme présence dans le taux → 100 %). On garde un peu de
 * cantine pour un rendu réaliste sans jamais faire baisser le taux.
 */
function statutPresent(index: number): string {
  return index % 5 === 0 ? 'cantine' : 'present';
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);

  const school = await resolveSchool();
  const ecoleId = school._id as Types.ObjectId;

  const eleves = await Eleve.find({
    $or: [{ ecoleId }, { ecoleId: ecoleId.toString() }],
    actif: true,
  })
    .select({ _id: 1 })
    .lean<LeanDoc[]>()
    .exec();

  if (eleves.length === 0) {
    throw new Error(`Aucun élève actif pour ${school.nom}.`);
  }

  const authorId = await resolveAuthor(ecoleId);
  const days = last7Days();
  // Samedis et dimanches ignorés : pas d'école, donc aucune présence saisie.
  const schoolDays = days.filter((day) => !isWeekend(day));
  const N = eleves.length;

  const ops: AnyBulkWriteOperation[] = [];
  const apercu: { day: string; taux: number | null }[] = [];
  const joursSemes = new Set(schoolDays);

  schoolDays.forEach((day) => {
    eleves.forEach((eleve, studentIndex) => {
      // Semaine parfaite : tous présents → taux 100 % chaque jour d'école.
      const statut = statutPresent(studentIndex);

      ops.push({
        updateOne: {
          filter: { eleveId: eleve._id, date: presenceDate(day), session: 'matin' },
          update: {
            $set: {
              ecoleId,
              eleveId: eleve._id,
              date: presenceDate(day),
              session: 'matin',
              statut,
              note: null,
              saisiPar: authorId,
              sourceDemo: MARKER,
            },
          },
          upsert: true,
        },
      });
    });
  });

  for (const day of days) {
    apercu.push({ day, taux: joursSemes.has(day) ? 100 : null });
  }

  if (!dryRun && ops.length > 0) {
    await bulkWriteChunked(Presence, ops);
  }

  const tauxMoyen =
    schoolDays.reduce((s, day) => s + (joursSemes.has(day) ? 100 : 0), 0) /
    Math.max(1, schoolDays.length);

  console.log(`Seed météo — tendance 7 jours : ${school.nom}`);
  console.log(`Élèves actifs : ${N}${dryRun ? '  (dry-run)' : ''}`);
  console.log('Fenêtre lue par la météo (getPresences7Jours) :');
  for (const a of apercu) {
    const label = a.taux === null ? 'week-end — non compté' : `${a.taux} %`;
    console.log(`  ${a.day}${isWeekend(a.day) ? ' (we)' : '    '}  ${label}`);
  }
  console.log(`Taux présence moyen (jours d'école) : ${Math.round(tauxMoyen)} %`);
  console.log(`Jours d'école couverts : ${schoolDays.length}`);
  console.log(`Saisies présence upsert : ${ops.length}`);

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error('Seed météo échoué:', error);
  try {
    await mongoose.disconnect();
  } catch {}
  process.exit(1);
});
