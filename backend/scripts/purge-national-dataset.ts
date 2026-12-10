/**
 * PURGE du dataset national synthétique (libération d'espace Atlas M0).
 *
 * Supprime les données de démonstration des écoles synthétiques du pilotage
 * national pour libérer de la place, afin de régénérer une démo Collinettes
 * complète. NE TOUCHE PAS :
 *   - les écoles à PRÉSERVER : EPV Les Collinettes + La Coccinelle Montessori ;
 *   - la collection `schools` (le registre des écoles reste intact) ;
 *   - la collection `galerie_photos` (aucune photo supprimée) ;
 *   - les comptes plateforme sans ecoleId (ecoleId null).
 *
 * Usage :
 *   cd backend && npx ts-node -r tsconfig-paths/register scripts/purge-national-dataset.ts [--dry-run]
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose, { Types } from 'mongoose';

if (process.env.NODE_ENV === 'production') {
  console.error('⛔ Refus : NODE_ENV=production.');
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const dryRun = process.argv.includes('--dry-run');

// Écoles à PRÉSERVER (id d'origine + string).
const PRESERVE_STR = [
  '6a484582a1ff489a698f1e1b', // EPV Les Collinettes
  '6a11f2a760db4b56e540465d', // La Coccinelle Montessori
];
const PRESERVE: unknown[] = [
  ...PRESERVE_STR,
  ...PRESERVE_STR.map((s) => new Types.ObjectId(s)),
];

// Collections de DONNÉES scopées par ecoleId à purger (hors preserve).
// `schools` et `galerie_photos` volontairement absents.
const DATA_COLLECTIONS = [
  'eleves',
  'presences',
  'vie_quotidienne',
  'evaluations',
  'acquis',
  'appreciations',
  'frais',
  'paiements',
  'paiements_cinetpay',
  'cantine_menus',
  'evenements',
  'messages',
  'notifications',
  'teacher_profiles',
  'facilities',
  'referentiel_competences',
  'ecole_programmes',
  'portfolio_items',
  'justificatifs_absence',
  'pilotage_snapshots',
  'emploi_du_temps',
  'orientation_suivis',
  'recommandations_parentales',
  'observations',
  'inscription_dossiers',
  'vie_scolaire_incidents',
  'posts_du_jour',
  'animations_pedagogiques',
  'sms_logs',
];

async function main() {
  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db!;

  const before = await db.stats();
  console.log(
    `Espace avant : data=${(before.dataSize / 1048576).toFixed(1)}MB index=${(
      before.indexSize / 1048576
    ).toFixed(1)}MB objets=${before.objects}`,
  );
  console.log(dryRun ? '\n== DRY-RUN (aucune suppression) ==\n' : '\n== SUPPRESSION ==\n');

  let totalDeleted = 0;
  for (const c of DATA_COLLECTIONS) {
    const exists = await db
      .listCollections({ name: c })
      .toArray()
      .then((a) => a.length > 0);
    if (!exists) continue;
    const filter = { ecoleId: { $nin: PRESERVE, $ne: null } };
    const n = await db.collection(c).countDocuments(filter);
    if (n === 0) continue;
    if (!dryRun) await db.collection(c).deleteMany(filter);
    totalDeleted += n;
    console.log(`  ${c.padEnd(26)} ${dryRun ? 'à supprimer' : 'supprimés'} : ${n}`);
  }

  // users : ne jamais toucher les comptes des écoles préservées ni les comptes
  // plateforme sans ecoleId (ecoleId null). Supprime les users nationaux.
  const uFilter = { ecoleId: { $nin: PRESERVE, $ne: null } };
  const uN = await db.collection('users').countDocuments(uFilter);
  if (uN > 0) {
    if (!dryRun) await db.collection('users').deleteMany(uFilter);
    totalDeleted += uN;
    console.log(`  ${'users'.padEnd(26)} ${dryRun ? 'à supprimer' : 'supprimés'} : ${uN}`);
  }

  console.log(`\nTotal ${dryRun ? 'à supprimer' : 'supprimés'} : ${totalDeleted}`);

  if (!dryRun) {
    const after = await db.stats();
    console.log(
      `Espace après : data=${(after.dataSize / 1048576).toFixed(1)}MB index=${(
        after.indexSize / 1048576
      ).toFixed(1)}MB objets=${after.objects}`,
    );
    // Sonde d'écriture : quota débloqué ?
    try {
      await db.collection('_quota_probe').insertOne({ t: new Date() });
      await db.collection('_quota_probe').deleteMany({});
      console.log('✅ Écritures débloquées.');
    } catch (e) {
      console.log('❌ Écritures encore bloquées :', (e as { codeName?: string }).codeName);
    }
  }

  // Contrôle : les écoles préservées restent intactes
  const oid = new Types.ObjectId('6a484582a1ff489a698f1e1b');
  console.log(
    `\nContrôle Collinettes conservé — eleves=${await db
      .collection('eleves')
      .countDocuments({ ecoleId: oid })}, galerie=${await db
      .collection('galerie_photos')
      .countDocuments({ ecoleId: oid })}`,
  );

  await mongoose.disconnect();
}

main().catch((e) => {
  console.error('Purge — échec :', e);
  process.exit(1);
});
