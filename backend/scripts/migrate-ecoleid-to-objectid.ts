/**
 * MIGRATION T1 — unifie le type de `ecoleId` en ObjectId.
 *
 * Contexte : `users`, `subscriptions`, `payments` stockent `ecoleId` en STRING
 * alors que ~30 autres collections utilisent ObjectId. Ce split est un piège
 * (une requête au mauvais type renvoie vide — fail-closed, pas de fuite).
 *
 * ⚠️ EXÉCUTION COUPLÉE AU CODE. Faire dans une fenêtre dédiée, PAS avant une
 * démo. Ordre impératif :
 *   1. Sauvegarde / snapshot Atlas.
 *   2. Lancer ce script (--dry-run puis réel).
 *   3. Passer les schémas à Types.ObjectId :
 *        - src/auth/user.schema.ts        (ecoleId: Types.ObjectId | null)
 *        - src/subscriptions/subscription.schema.ts (ecoleId: Types.ObjectId)
 *        - src/subscriptions/payment.schema.ts      (ecoleId: Types.ObjectId)
 *   4. Envelopper d'un `new Types.ObjectId(...)` chaque requête users-par-ecoleId :
 *        - src/statmen/builders/personnel-enseignant.builder.ts:43
 *        - src/famille/famille.service.ts:117
 *        - src/admin/admin.service.ts:133 (retirer le .toString())
 *        - src/connecteur-sige/connecteur-sige.service.ts:~624 (ecoleIdString → ObjectId)
 *        - src/notifications/notifications.service.ts (findByUser)
 *        - src/logs/logs.service.ts (findByUser)
 *        - src/eleves/eleves.service.ts (findAll/findOne : users)
 *      (le JWT continue de porter une string ; seuls les FILTRES users changent.)
 *   5. Vérifier : tsc + suite unitaire + tests d'isolation e2e + login e2e réel.
 *
 * Les valeurs `ecoleId` NON convertibles en ObjectId (scopes institutionnels
 * type 'mena-national') sont LAISSÉES telles quelles et LISTÉES : elles doivent
 * migrer vers les champs dédiés scopeIepp/scopeRegion (ecoleId=null), pas ici.
 *
 * Idempotent. Usage :
 *   cd backend && npx ts-node -r tsconfig-paths/register scripts/migrate-ecoleid-to-objectid.ts [--dry-run]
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
const COLLECTIONS = ['users', 'subscriptions', 'payments'];
const isObjectIdString = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-fA-F]{24}$/.test(v);

async function main() {
  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db!;
  console.log(dryRun ? '== DRY-RUN ==\n' : '== MIGRATION ==\n');

  for (const c of COLLECTIONS) {
    const exists = await db
      .listCollections({ name: c })
      .toArray()
      .then((a) => a.length > 0);
    if (!exists) {
      console.log(`${c}: collection absente, ignorée`);
      continue;
    }
    const docs = await db
      .collection(c)
      .find({}, { projection: { ecoleId: 1 } })
      .toArray();

    let convert = 0;
    let deja = 0;
    let nul = 0;
    const nonConvertibles = new Set<string>();

    for (const d of docs) {
      const v = d.ecoleId as unknown;
      if (v == null) {
        nul++;
        continue;
      }
      if (v instanceof Types.ObjectId) {
        deja++;
        continue;
      }
      if (isObjectIdString(v)) {
        convert++;
        if (!dryRun) {
          await db
            .collection(c)
            .updateOne(
              { _id: d._id },
              { $set: { ecoleId: new Types.ObjectId(v) } },
            );
        }
      } else if (typeof v === 'string') {
        nonConvertibles.add(v);
      }
    }

    console.log(
      `${c}: total=${docs.length} | ${dryRun ? 'à convertir' : 'convertis'}=${convert} | déjà ObjectId=${deja} | null=${nul} | non-convertibles=${nonConvertibles.size}`,
    );
    if (nonConvertibles.size > 0) {
      console.log(
        `   ⚠️ scopes NON-ObjectId (à traiter via scopeIepp/scopeRegion, PAS ici) : ${[...nonConvertibles].join(', ')}`,
      );
    }
  }

  await mongoose.disconnect();
  console.log(
    dryRun
      ? '\nDry-run terminé. Rien modifié.'
      : '\n✅ Données migrées. Étapes 3–5 (schémas + requêtes + vérifs) restent à faire.',
  );
}

main().catch((e) => {
  console.error('Migration — échec :', e);
  process.exit(1);
});
