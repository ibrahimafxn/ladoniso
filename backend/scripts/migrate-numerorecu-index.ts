/**
 * MIGRATION — remplace l'index unique global sur `paiements.numeroRecu` par
 * un index composé unique `{ ecoleId, numeroRecu }`.
 *
 * Contexte : le numéro de reçu est généré par un compteur atomique scopé par
 * école (`numeroRecu:${ecoleId}:${year}` dans frais.service.ts et
 * paiements-mobile.service.ts). Deux écoles génèrent donc chacune un premier
 * reçu "REC-2026-00001" indépendant. L'ancien index unique global sur
 * `numeroRecu` seul rejetait ce doublon légitime entre écoles (E11000),
 * faisant échouer la confirmation de paiement de la 2e école concernée.
 *
 * Cette migration ne touche aucune donnée, seulement l'index :
 *   1. Vérifie qu'il n'existe pas de vrai doublon {ecoleId, numeroRecu}
 *      (ce qui serait un bug distinct, pas celui visé ici).
 *   2. Supprime l'ancien index unique `numeroRecu_1` s'il existe.
 *   3. Crée le nouvel index unique composé `{ ecoleId: 1, numeroRecu: 1 }`.
 * Idempotent — sûr à ré-exécuter (skip si déjà migré).
 *
 * Usage :
 *   cd backend && npx ts-node -r tsconfig-paths/register scripts/migrate-numerorecu-index.ts [--dry-run]
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose from 'mongoose';

if (process.env.NODE_ENV === 'production') {
  console.error('⛔ Refus : NODE_ENV=production.');
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const dryRun = process.argv.includes('--dry-run');

async function main() {
  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db!;
  console.log(dryRun ? '== DRY-RUN ==\n' : '== MIGRATION ==\n');

  const exists = await db
    .listCollections({ name: 'paiements' })
    .toArray()
    .then((a) => a.length > 0);
  if (!exists) {
    console.log('paiements: collection absente, rien à faire.');
    await mongoose.disconnect();
    return;
  }

  const collection = db.collection('paiements');

  // 1. Détecter de vrais doublons {ecoleId, numeroRecu} (bug distinct).
  const doublons = await collection
    .aggregate([
      { $group: { _id: { ecoleId: '$ecoleId', numeroRecu: '$numeroRecu' }, count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
    ])
    .toArray();

  if (doublons.length > 0) {
    console.error(
      `⛔ ${doublons.length} doublon(s) {ecoleId, numeroRecu} détecté(s) — ce n'est PAS le bug visé par cette migration. Investiguer avant de créer l'index unique composé :`,
    );
    console.error(doublons);
    await mongoose.disconnect();
    process.exit(1);
  }
  console.log('✓ Aucun doublon {ecoleId, numeroRecu} — sûr de créer l\'index composé.');

  // 2. Supprimer l'ancien index unique global sur numeroRecu.
  const indexes = await collection.indexes();
  const ancienIndex = indexes.find(
    (i) => i.key && Object.keys(i.key).length === 1 && i.key.numeroRecu === 1 && i.unique,
  );
  if (ancienIndex?.name) {
    console.log(`Ancien index global trouvé : ${ancienIndex.name}`);
    if (!dryRun) {
      await collection.dropIndex(ancienIndex.name);
      console.log(`  → supprimé.`);
    } else {
      console.log('  → (dry-run, non supprimé)');
    }
  } else {
    console.log('Pas d\'ancien index unique global sur numeroRecu (déjà migré ?).');
  }

  // 3. Créer le nouvel index composé unique.
  const dejaPresent = (await collection.indexes()).some(
    (i) => i.key?.ecoleId === 1 && i.key?.numeroRecu === 1 && i.unique,
  );
  if (dejaPresent) {
    console.log('Index composé {ecoleId, numeroRecu} déjà présent — rien à faire.');
  } else if (!dryRun) {
    await collection.createIndex({ ecoleId: 1, numeroRecu: 1 }, { unique: true });
    console.log('✓ Index composé unique {ecoleId, numeroRecu} créé.');
  } else {
    console.log('(dry-run) Index composé {ecoleId, numeroRecu} serait créé.');
  }

  await mongoose.disconnect();
  console.log(dryRun ? '\nDry-run terminé. Rien modifié.' : '\n✅ Migration terminée.');
}

main().catch((e) => {
  console.error('Migration — échec :', e);
  process.exit(1);
});
