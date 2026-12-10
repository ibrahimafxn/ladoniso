/**
 * Orchestrateur de seed « démonstration » — commande unique à lancer après
 * la création d'une école pour peupler sa démo (structure + présentation),
 * quel que soit son `typeEtablissement`. Volontairement manuel/opt-in : la
 * création d'une école ne déclenche rien automatiquement.
 *
 * Enchaîne :
 *   1. seed-referentiel.ts <ecoleId>   — seulement si l'école a des niveaux
 *      préscolaires (maternelle / prescolaire / maternelle_primaire / mixte),
 *      requis par seed-school-demo.ts pour générer les Acquis.
 *   2. seed-school-demo.ts <ecoleId> [--par-niveau=N] — structure complète
 *      (sections, personnel, élèves, présences, notes/Acquis, etc.),
 *      adaptée au type réel de l'école.
 *   3. seed-demo-extras.cjs <ecoleId> — enrichissements de présentation
 *      (galerie, notifications, bulletins réalistes, consentements, etc.).
 *   4. seed-demo-pedagogie.cjs <ecoleId> — animations pédagogiques, carnet
 *      numérique (observations), aide à la maison (guides/recommandations/
 *      retours parents).
 *   5. seed-coccinelle-cantine.ts <ecoleId> — menus de cantine + historique
 *      vie quotidienne (repas/sieste/humeur), seulement si des élèves sont
 *      inscrits à la cantine.
 *   6. seed-coccinelle-journal-vie.ts <ecoleId> — posts du jour (journal de
 *      vie), seulement si l'école a des sections maternelle/primaire (seul
 *      périmètre couvert par ce script).
 *
 * Usage :
 *   npx ts-node -r tsconfig-paths/register scripts/seed-demo.ts <ecoleId> [--par-niveau=1]
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose, { Types } from 'mongoose';
import { spawnSync } from 'child_process';
import path from 'path';
import { NIVEAUX_MATERNELLE, NIVEAUX_PRIMAIRE } from './lib/niveaux-scolaires';
import { requireSeedPassword } from './lib/seed-credentials';

if (process.env.NODE_ENV === 'production') {
  console.error('Refus d execution: NODE_ENV=production.');
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const ecoleIdArg = process.argv[2];
const parNiveauArg = process.argv.find((a) => a.startsWith('--par-niveau='));
requireSeedPassword('DEMO_SEED_PASSWORD');

if (!ecoleIdArg || !Types.ObjectId.isValid(ecoleIdArg)) {
  console.error(
    'Usage: npx ts-node -r tsconfig-paths/register scripts/seed-demo.ts <ecoleId> [--par-niveau=1]',
  );
  process.exit(1);
}

const NIVEAUX_PRESCOLAIRES = [
  'prescolaire',
  'maternelle',
  'maternelle_primaire',
  'mixte',
];
// Périmètre couvert par seed-coccinelle-journal-vie.ts (source unique :
// lib/niveaux-scolaires.ts, pour ne pas dupliquer cette liste de codes).
const NIVEAUX_MATERNELLE_PRIMAIRE = [
  ...NIVEAUX_MATERNELLE,
  ...NIVEAUX_PRIMAIRE,
].map((n) => n.code);

const School = mongoose.model(
  'XSchoolOrchestrator',
  new mongoose.Schema({}, { collection: 'schools', strict: false }),
);
const Section = mongoose.model(
  'XSectionOrchestrator',
  new mongoose.Schema({}, { collection: 'sections', strict: false }),
);
const Eleve = mongoose.model(
  'XEleveOrchestrator',
  new mongoose.Schema({}, { collection: 'eleves', strict: false }),
);

const referentielSeed = path.resolve(__dirname, 'seed-referentiel.ts');
const schoolSeed = path.resolve(__dirname, 'seed-school-demo.ts');
const extrasSeed = path.resolve(__dirname, 'seed-demo-extras.cjs');
const pedagogieSeed = path.resolve(__dirname, 'seed-demo-pedagogie.cjs');
const cantineSeed = path.resolve(__dirname, 'seed-coccinelle-cantine.ts');
const journalVieSeed = path.resolve(
  __dirname,
  'seed-coccinelle-journal-vie.ts',
);

function runStep(label: string, command: string, args: string[]): void {
  console.log(`\n=== ${label} ===`);
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    env: process.env,
  });
  if (result.status !== 0) {
    const code = result.status ?? 1;
    console.error(`Échec de ${label} (code ${code}).`);
    process.exit(code);
  }
}

async function main() {
  await mongoose.connect(MONGO_URI);
  const school = await School.findById(ecoleIdArg).lean();
  if (!school) {
    console.error('École introuvable : ' + ecoleIdArg);
    process.exit(1);
  }
  const typeEtablissement = (school as any).typeEtablissement ?? '';
  const nom = (school as any).nom ?? ecoleIdArg;
  await mongoose.disconnect();

  console.log(
    `École : ${nom} (${ecoleIdArg}) — type: ${typeEtablissement || 'non renseigné'}`,
  );

  if (NIVEAUX_PRESCOLAIRES.includes(typeEtablissement)) {
    runStep('Référentiel de compétences (préscolaire)', process.execPath, [
      '-r',
      'ts-node/register',
      '-r',
      'tsconfig-paths/register',
      referentielSeed,
      ecoleIdArg,
    ]);
  }

  const schoolSeedArgs = [
    '-r',
    'ts-node/register',
    '-r',
    'tsconfig-paths/register',
    schoolSeed,
    ecoleIdArg,
  ];
  if (parNiveauArg) schoolSeedArgs.push(parNiveauArg);
  runStep(
    'Structure de démonstration (sections, personnel, élèves...)',
    process.execPath,
    schoolSeedArgs,
  );

  runStep(
    'Enrichissements de présentation (galerie, notifications, bulletins...)',
    process.execPath,
    [extrasSeed, ecoleIdArg],
  );

  runStep(
    'Pédagogie complémentaire (animations, carnet numérique, aide à la maison)',
    process.execPath,
    [pedagogieSeed, ecoleIdArg],
  );

  await mongoose.connect(MONGO_URI);
  const ecoleObjectId = new Types.ObjectId(ecoleIdArg);
  const nbInscritsCantine = await Eleve.countDocuments({
    ecoleId: ecoleObjectId,
    inscritCantine: true,
  });
  const nbSectionsMaterPrim = await Section.countDocuments({
    ecoleId: ecoleObjectId,
    niveau: { $in: NIVEAUX_MATERNELLE_PRIMAIRE },
  });
  await mongoose.disconnect();

  if (nbInscritsCantine > 0) {
    runStep('Cantine (menus + vie quotidienne)', process.execPath, [
      '-r',
      'ts-node/register',
      '-r',
      'tsconfig-paths/register',
      cantineSeed,
      ecoleIdArg,
    ]);
  } else {
    console.log('\n(Cantine ignorée : aucun élève inscrit à la cantine.)');
  }

  if (nbSectionsMaterPrim > 0) {
    runStep('Journal de vie (posts du jour)', process.execPath, [
      '-r',
      'ts-node/register',
      '-r',
      'tsconfig-paths/register',
      journalVieSeed,
      ecoleIdArg,
    ]);
  } else {
    console.log(
      '\n(Journal de vie ignoré : aucune section maternelle/primaire.)',
    );
  }

  console.log('\n── Seed démo terminé ──');
  console.log(`École : ${nom}`);
  console.log(
    'Mot de passe des comptes de démo (enseignants/parents/direction) : défini via DEMO_SEED_PASSWORD',
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
