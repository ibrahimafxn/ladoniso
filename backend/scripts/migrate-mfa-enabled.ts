/**
 * MIGRATION — renseigne `User.mfaEnabled` sur les comptes existants.
 *
 * Contexte : la MFA devient facultative pour ADMIN et DIRECTEUR (les autres
 * rôles de MFA_REQUIRED_ROLES restent contraints). Le choix du titulaire est
 * conservé dans le nouveau champ `mfaEnabled`, absent des documents créés
 * avant ce déploiement.
 *
 * `AuthService.resolveMfaRegime` lit délibérément ce champ en `!== false` :
 * un compte historique déjà enrôlé (secret présent, champ absent) reste donc
 * protégé même SANS cette migration — elle n'est pas un prérequis de
 * déploiement, et son absence ne désactive la MFA de personne.
 *
 * Ce qu'elle apporte : rendre le champ conforme à la réalité, pour qu'il soit
 * exploitable en requête (taux de couverture MFA, audit ARTCI, relances des
 * comptes non protégés) sans avoir à recroiser `mfaSecret` à chaque fois.
 *
 * Règle appliquée, sur les seuls documents où `mfaEnabled` est absent :
 *   - secret TOTP présent  → mfaEnabled = true  (MFA effective aujourd'hui)
 *   - pas de secret        → mfaEnabled = false (rien à conserver)
 *
 * Aucune suppression, aucun secret touché. Idempotent : les documents qui
 * portent déjà le champ ne sont jamais réécrits, sûr à ré-exécuter.
 *
 * Usage :
 *   cd backend && npx ts-node -r tsconfig-paths/register scripts/migrate-mfa-enabled.ts [--dry-run]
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
    .listCollections({ name: 'users' })
    .toArray()
    .then((a) => a.length > 0);
  if (!exists) {
    console.log('users: collection absente, rien à faire.');
    await mongoose.disconnect();
    return;
  }

  const users = db.collection('users');
  const sansChamp = { mfaEnabled: { $exists: false } };

  // `$ne: null` couvre d'un seul tenant le champ absent et le champ à null —
  // les deux signifient « pas de secret », et `default: null` du schéma fait
  // que la seconde forme est la plus courante en base.
  const aProteger = { ...sansChamp, mfaSecret: { $nin: [null] } };
  const aLaisser = { ...sansChamp, mfaSecret: { $in: [null] } };

  const nbProteger = await users.countDocuments(aProteger);
  const nbLaisser = await users.countDocuments(aLaisser);

  console.log(`comptes sans mfaEnabled, AVEC secret TOTP : ${nbProteger}`);
  console.log(`comptes sans mfaEnabled, sans secret      : ${nbLaisser}`);

  if (dryRun) {
    console.log('\n(dry-run : aucune écriture)');
    await mongoose.disconnect();
    return;
  }

  const r1 = await users.updateMany(aProteger, { $set: { mfaEnabled: true } });
  const r2 = await users.updateMany(aLaisser, { $set: { mfaEnabled: false } });

  console.log(`\nmfaEnabled=true  : ${r1.modifiedCount} document(s)`);
  console.log(`mfaEnabled=false : ${r2.modifiedCount} document(s)`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect();
  process.exit(1);
});
