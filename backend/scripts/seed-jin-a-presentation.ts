/**
 * Seed FONDATION — ECOLE JIN-A SCHOOL (démo présentation).
 *
 * Étape 1/2 : crée les élèves, leurs parents et un pool d'enseignants pour les
 * 16 sections existantes (TPS → Tle, année 2026-2027). Idempotent : supprime
 * uniquement son propre périmètre (sourceDemo = MARKER) avant réinsertion.
 * Ne touche jamais l'école ni les sections.
 *
 * Le contenu chronologique (présences, cantine, messages, notes, acquis,
 * bulletins, santé/PAI) est produit par seed-jin-a-content.ts (étape 2).
 *
 * Usage :
 *   npm run seed:jin-a-presentation -- [--dry-run] [--par-classe=14]
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose, { Types } from 'mongoose';
import { hash } from 'bcryptjs';
import { requireSeedPassword } from './lib/seed-credentials';

if (process.env.NODE_ENV === 'production') {
  console.error('⛔  Refus : NODE_ENV=production.');
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const ECOLE_ID = '3910186be57d405a3ee757b3';
const ANNEE_SCOL = '2026-2027';
const MARKER = 'jin-a-presentation';
// SEC-FIX : mot de passe lu depuis l'environnement (jamais versionné).
const DEMO_PASSWORD = requireSeedPassword('DEMO_SEED_PASSWORD');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const parClasse = Number(
  args.find((a) => a.startsWith('--par-classe='))?.split('=')[1] ?? 14,
);

const loose = (name: string, collection: string) =>
  mongoose.model(name, new mongoose.Schema({}, { collection, strict: false }));

type LeanDoc = Record<string, any> & { _id: Types.ObjectId };

// ── Générateur déterministe (rejouable) ──────────────────────────────────────
let seed = 20262027;
function rand(): number {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}
function pick<T>(arr: T[]): T {
  return arr[Math.floor(rand() * arr.length)];
}

const PRENOMS_G = [
  'Adama',
  'Kouassi',
  'Yao',
  'Ismaël',
  'Mohamed',
  'Junior',
  'Aboubacar',
  'Kevin',
  'Serge',
  'Christ',
  'Ibrahim',
  'Cédric',
  'Franck',
  'Aristide',
  'Éric',
  'Boubacar',
  'Landry',
  'Olivier',
  'Prince',
  'Sékou',
];
const PRENOMS_F = [
  'Awa',
  'Aya',
  'Mariam',
  'Grace',
  'Aïcha',
  'Fatou',
  'Christelle',
  'Rebecca',
  'Emmanuella',
  'Sarah',
  'Nadège',
  'Ange',
  'Prisca',
  'Ruth',
  'Kadidja',
  'Estelle',
  'Josiane',
  'Léa',
  'Divine',
  'Salimata',
];
const NOMS = [
  'Koné',
  'Traoré',
  'Kouamé',
  'Yao',
  'Bamba',
  'Diomandé',
  'Ouattara',
  'Koffi',
  'Gnahoré',
  'Assamoi',
  'Touré',
  'Cissé',
  'Diarra',
  "N'Guessan",
  'Aka',
  'Brou',
  'Konan',
  'Silué',
  'Doumbia',
  'Zadi',
];

/** Âge cible (années) au 1ᵉʳ septembre selon le niveau. */
const AGE_PAR_NIVEAU: Record<string, number> = {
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
  Tle: 18,
};

const MATIERES_POOL = [
  'Français',
  'Mathématiques',
  'Sciences',
  'Anglais',
  'Histoire-Géo',
  'EPS',
  'Éveil',
  'Arts',
];

function birthDate(niveau: string): Date {
  const age = AGE_PAR_NIVEAU[niveau] ?? 8;
  const year = 2026 - age;
  const month = 1 + Math.floor(rand() * 12);
  const day = 1 + Math.floor(rand() * 27);
  return new Date(Date.UTC(year, month - 1, day));
}

function slugify(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/gi, '.')
    .toLowerCase()
    .replace(/^\.|\.$/g, '');
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  const School = loose('JinSchool', 'schools');
  const Section = loose('JinSection', 'sections');
  const Eleve = loose('JinEleve', 'eleves');
  const User = loose('JinUser', 'users');

  const ecoleObjId = new Types.ObjectId(ECOLE_ID);
  const school = await School.findById(ecoleObjId).lean<LeanDoc>();
  if (!school) throw new Error('École JIN-A introuvable.');

  const sections = await Section.find({
    ecoleId: ecoleObjId,
    active: { $ne: false },
  }).lean<LeanDoc[]>();
  if (sections.length === 0)
    throw new Error('Aucune section active pour JIN-A.');

  const passwordHash = await hash(DEMO_PASSWORD, 10);

  // ── Enseignants (pool) ──
  const teacherDocs: LeanDoc[] = [];
  const NB_TEACHERS = 12;
  for (let i = 0; i < NB_TEACHERS; i++) {
    const genreF = rand() > 0.5;
    const prenom = genreF ? pick(PRENOMS_F) : pick(PRENOMS_G);
    const nom = pick(NOMS);
    teacherDocs.push({
      _id: new Types.ObjectId(),
      email: `ens.${slugify(prenom)}.${slugify(nom)}.${i}@jin-a.demo`,
      passwordHash,
      roles: ['ENSEIGNANT'],
      ecoleId: ECOLE_ID,
      nom,
      prenom,
      matieres: [pick(MATIERES_POOL), pick(MATIERES_POOL)],
      isDemo: true,
      sourceDemo: MARKER,
    });
  }

  // ── Élèves + parents ──
  const eleveDocs: LeanDoc[] = [];
  const parentDocs: LeanDoc[] = [];

  for (const section of sections) {
    const niveau = String(section.niveau ?? '');
    for (let i = 0; i < parClasse; i++) {
      const genreF = rand() > 0.5;
      const prenom = genreF ? pick(PRENOMS_F) : pick(PRENOMS_G);
      const nom = pick(NOMS);
      const eleveId = new Types.ObjectId();
      const parentId = new Types.ObjectId();

      const parentPrenom = pick(rand() > 0.5 ? PRENOMS_F : PRENOMS_G);
      parentDocs.push({
        _id: parentId,
        email: `parent.${slugify(prenom)}.${slugify(nom)}.${String(eleveId).slice(-5)}@jin-a.demo`,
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
        dateNaissance: birthDate(niveau),
        genre: genreF ? 'Fille' : 'Garçon',
        sectionId: section._id,
        actif: true,
        inscritCantine: rand() > 0.25,
        nationalite: rand() > 0.9 ? pick(['BF', 'ML', 'GN', 'CI']) : 'CI',
        parentIds: [parentId],
        responsablesLegaux: [
          {
            lien: rand() > 0.5 ? 'mere' : 'pere',
            nom,
            prenom: parentPrenom,
            telephone: `+225 07 ${10 + Math.floor(rand() * 89)} ${10 + Math.floor(rand() * 89)} ${1000 + Math.floor(rand() * 8999)}`,
            estContactPrincipal: true,
          },
        ],
        sourceDemo: MARKER,
      });
    }
  }

  if (dryRun) {
    console.log('── DRY-RUN — aucune écriture ──');
  } else {
    // Idempotence : purge du périmètre du seed (jamais l'école/sections/admin).
    await Eleve.deleteMany({ ecoleId: ecoleObjId, sourceDemo: MARKER });
    await User.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: MARKER });
    await User.insertMany(teacherDocs, { ordered: false });
    await User.insertMany(parentDocs, { ordered: false });
    // insertMany par lots pour rester léger
    for (let i = 0; i < eleveDocs.length; i += 500) {
      await Eleve.insertMany(eleveDocs.slice(i, i + 500), { ordered: false });
    }
  }

  console.log(`Seed fondation JIN-A : ${school.nom}`);
  console.log(`  Sections          : ${sections.length}`);
  console.log(`  Enseignants créés : ${teacherDocs.length}`);
  console.log(`  Parents créés     : ${parentDocs.length}`);
  console.log(
    `  Élèves créés      : ${eleveDocs.length} (${parClasse}/classe)${dryRun ? '  (dry-run)' : ''}`,
  );
  console.log('  Mot de passe démo : défini via DEMO_SEED_PASSWORD');

  await mongoose.disconnect();
}

main().catch(async (e) => {
  console.error('Seed JIN-A fondation — échec :', e);
  try {
    await mongoose.disconnect();
  } catch {}
  process.exit(1);
});
