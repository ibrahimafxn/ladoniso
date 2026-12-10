/**
 * MIGRATION — attribue un `_id` stable à chaque responsable légal existant.
 *
 * Contexte : `Eleve.responsablesLegaux[]` utilisait `_id: false` (pas
 * d'identifiant par entrée). La liaison compte↔responsable (père/mère) se
 * faisait par position dans le tableau, fragile en cas de modification
 * concurrente. Le schéma passe à `_id: true` (voir src/eleves/eleve.schema.ts)
 * et `FamilleService.createParent` référence désormais un responsable par son
 * `_id`, plus par index.
 *
 * Les responsables créés APRÈS ce déploiement reçoivent automatiquement un
 * `_id` (Mongoose). Ceux créés AVANT n'en ont pas en base tant que cette
 * migration (ou une prochaine sauvegarde de la fiche famille, qui réassigne
 * tout le tableau) n'est pas passée. Jusque-là, ils s'affichent côté front
 * mais NE PEUVENT PAS être sélectionnés pour lier un compte (id absent).
 *
 * Aucune donnée n'est modifiée ou supprimée : uniquement l'ajout d'un `_id`
 * (ObjectId neuf) sur les entrées qui n'en ont pas. Idempotent — ne touche
 * jamais une entrée qui a déjà un `_id`, sûr à ré-exécuter.
 *
 * Usage :
 *   cd backend && npx ts-node -r tsconfig-paths/register scripts/migrate-responsable-ids.ts [--dry-run]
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

async function main() {
  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db!;
  console.log(dryRun ? '== DRY-RUN ==\n' : '== MIGRATION ==\n');

  const exists = await db
    .listCollections({ name: 'eleves' })
    .toArray()
    .then((a) => a.length > 0);
  if (!exists) {
    console.log('eleves: collection absente, rien à faire.');
    await mongoose.disconnect();
    return;
  }

  const eleves = await db
    .collection('eleves')
    .find({}, { projection: { responsablesLegaux: 1 } })
    .toArray();

  let elevesTouches = 0;
  let responsablesTouches = 0;
  let elevesDejaOk = 0;

  for (const e of eleves) {
    const liste = (e.responsablesLegaux ?? []) as Array<{ _id?: unknown }>;
    if (liste.length === 0) continue;

    const setOps: Record<string, unknown> = {};
    liste.forEach((r, i) => {
      if (!r._id) {
        setOps[`responsablesLegaux.${i}._id`] = new Types.ObjectId();
        responsablesTouches++;
      }
    });

    if (Object.keys(setOps).length === 0) {
      elevesDejaOk++;
      continue;
    }

    elevesTouches++;
    if (!dryRun) {
      await db.collection('eleves').updateOne({ _id: e._id }, { $set: setOps });
    }
  }

  console.log(
    `eleves avec responsables=${eleves.filter((e) => (e.responsablesLegaux ?? []).length > 0).length} | ` +
      `${dryRun ? 'à corriger' : 'corrigés'}=${elevesTouches} | déjà migrés=${elevesDejaOk} | ` +
      `responsables ${dryRun ? 'à identifier' : 'identifiés'}=${responsablesTouches}`,
  );

  await mongoose.disconnect();
  console.log(dryRun ? '\nDry-run terminé. Rien modifié.' : '\n✅ Migration terminée.');
}

main().catch((e) => {
  console.error('Migration — échec :', e);
  process.exit(1);
});
