import 'dotenv/config';
import mongoose, { AnyBulkWriteOperation, Types } from 'mongoose';

/**
 * Seed « tendance 7 jours » de la météo de l'école.
 *
 * La météo de l'école (widget direction) agrège plusieurs piliers dont la
 * « Tendance 7 j. », calculée par DashboardService.getPresences7Jours() : pour
 * chacun des 7 derniers jours calendaires (aujourd'hui inclus), le taux de
 * présence = (présents + cantine) / total. Ce seed alimente donc la collection
 * `presences` sur EXACTEMENT cette fenêtre, une saisie MATIN par élève et par
 * jour, de façon à produire une courbe de tendance crédible et lisible.
 *
 * Intelligent / sûr :
 * - ancré sur « aujourd'hui » (la fenêtre réellement lue par la météo) ;
 * - courbe lissée, légèrement ascendante, avec un léger creux le week-end ;
 * - taux cible atteint exactement (répartition déterministe présents/absents) ;
 * - idempotent : upsert sur l'index unique {eleveId, date, session} ;
 * - marqué `sourceDemo` pour un nettoyage éventuel.
 *
 * Usage:
 *   npm run seed:coccinelle-meteo -- [ecoleId|nom] [--dry-run] \
 *       [--weekdays-only] [--min=88] [--max=96]
 */

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const DEFAULT_SELECTOR = 'coccinelle montessori';
const MARKER = 'coccinelle-meteo-tendance';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const weekdaysOnly = args.includes('--weekdays-only');
const selector = args.find((arg) => !arg.startsWith('--')) ?? DEFAULT_SELECTOR;

const TAUX_MIN = clampTaux(Number(valueArg('--min') ?? 88));
const TAUX_MAX = clampTaux(Number(valueArg('--max') ?? 96));

const School = mongoose.model('MeteoSeedSchool', new mongoose.Schema({}, { collection: 'schools', strict: false }));
const Eleve = mongoose.model('MeteoSeedEleve', new mongoose.Schema({}, { collection: 'eleves', strict: false }));
const User = mongoose.model('MeteoSeedUser', new mongoose.Schema({}, { collection: 'users', strict: false }));
const Presence = mongoose.model('MeteoSeedPresence', new mongoose.Schema({}, { collection: 'presences', strict: false }));

type LooseDoc = Record<string, any>;
type LeanDoc = LooseDoc & { _id: Types.ObjectId };

function valueArg(prefix: string): string | undefined {
  const found = args.find((arg) => arg.startsWith(`${prefix}=`));
  return found?.slice(prefix.length + 1);
}

function clampTaux(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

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

/**
 * Taux cible pour un jour donné : interpolation lissée de MIN → MAX sur la
 * semaine (tendance douce et ascendante), avec léger creux le week-end. Le
 * résultat est déterministe (même entrée → même sortie) donc rejouable.
 */
function tauxCible(days: string[], index: number): number {
  const span = Math.max(1, days.length - 1);
  const base = TAUX_MIN + ((TAUX_MAX - TAUX_MIN) * index) / span;
  // Ondulation douce pour éviter une droite parfaite, bornée à ±1.5 pt.
  const wobble = Math.sin(index * 1.3) * 1.5;
  const weekendDip = isWeekend(days[index]) ? -4 : 0;
  return clampTaux(base + wobble + weekendDip);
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
 * Statut d'un élève à un rang donné pour atteindre exactement `presentsVises`
 * présences (présent + cantine comptent comme présence dans le taux). Les
 * premiers rangs sont « présents », les derniers « absents », avec un mélange
 * réaliste (un peu de cantine côté présents, un peu de justifié côté absents).
 */
function statutPour(rang: number, presentsVises: number): string {
  if (rang < presentsVises) {
    return rang % 5 === 0 ? 'cantine' : 'present';
  }
  return rang % 3 === 0 ? 'absent' : 'justifie';
}

async function main(): Promise<void> {
  if (TAUX_MIN > TAUX_MAX) throw new Error('--min doit être ≤ --max.');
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
  const N = eleves.length;

  const ops: AnyBulkWriteOperation[] = [];
  const apercu: { day: string; taux: number; skip: boolean }[] = [];

  days.forEach((day, dayIndex) => {
    if (weekdaysOnly && isWeekend(day)) {
      apercu.push({ day, taux: 0, skip: true });
      return;
    }

    const taux = tauxCible(days, dayIndex);
    const presentsVises = Math.round((N * taux) / 100);
    apercu.push({ day, taux, skip: false });

    eleves.forEach((eleve, studentIndex) => {
      // Rotation déterministe : la répartition présents/absents change de jour
      // en jour tout en restant stable d'une exécution à l'autre.
      const rang = (studentIndex + dayIndex * 7) % N;
      const statut = statutPour(rang, presentsVises);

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

  if (!dryRun && ops.length > 0) {
    await bulkWriteChunked(Presence, ops);
  }

  const tauxMoyen =
    apercu.filter((a) => !a.skip).reduce((s, a) => s + a.taux, 0) /
    Math.max(1, apercu.filter((a) => !a.skip).length);

  console.log(`Seed météo — tendance 7 jours : ${school.nom}`);
  console.log(`Élèves actifs : ${N}${dryRun ? '  (dry-run)' : ''}`);
  console.log('Fenêtre lue par la météo (getPresences7Jours) :');
  for (const a of apercu) {
    const label = a.skip ? 'week-end ignoré' : `${a.taux} %`;
    console.log(`  ${a.day}${isWeekend(a.day) ? ' (we)' : '    '}  ${label}`);
  }
  console.log(`Taux présence moyen 7 j. : ${Math.round(tauxMoyen)} %`);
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
