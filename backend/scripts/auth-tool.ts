/**
 * Outil CLI de diagnostic et réparation des comptes utilisateurs.
 *
 * Usage :
 *   npm run auth:list
 *      → liste tous les comptes (email, rôles, ecoleId, statut hash)
 *   npm run auth:diag -- <email>
 *      → diagnostique pourquoi un email donné ne peut pas se connecter
 *   npm run auth:reset-password -- <email> <nouveauMotDePasse>
 *      → réinitialise le mot de passe d'un compte
 *   npm run auth:attach-orphans -- [ecoleId]
 *      → rattache les utilisateurs sans ecoleId à une école par défaut
 *        (la 1re école créée si ecoleId non fourni)
 *   npm run auth:list-schools
 *      → liste toutes les écoles (utile pour récupérer un ecoleId)
 *   npm run auth:promote-super-admin -- <email>
 *      → promeut un compte existant au rôle SUPER_ADMIN (concepteur SaaS).
 *        Crée le compte si introuvable (demande un mot de passe).
 *   npm run auth:create-super-admin -- <email> <motDePasse>
 *      → crée directement un compte SUPER_ADMIN.
 *
 * Refuse de tourner en production.
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose from 'mongoose';
import { hash } from 'bcryptjs';

if (process.env.NODE_ENV === 'production') {
  console.error('⛔  Refus d\'exécution en production. Utilisez plutôt l\'admin Mongo officiel.');
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';

// Schemas allégés pour ne pas dépendre de tout le AppModule
const UserSchema = new mongoose.Schema({}, { collection: 'users', strict: false });
const SchoolSchema = new mongoose.Schema({}, { collection: 'schools', strict: false });
const User   = mongoose.model('AuthToolUser', UserSchema);
const School = mongoose.model('AuthToolSchool', SchoolSchema);

const [, , cmd, ...args] = process.argv;
type LooseDoc = Record<string, unknown>;

function getString(doc: LooseDoc, key: string, fallback = ''): string {
  const value = doc[key];
  return typeof value === 'string' ? value : fallback;
}

function getStringArray(doc: LooseDoc, key: string): string[] {
  const value = doc[key];
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);

  switch (cmd) {
    case 'list':                 await listUsers();    break;
    case 'list-schools':         await listSchools();  break;
    case 'diag':                 await diag(args[0]);  break;
    case 'reset-password':       await resetPassword(args[0], args[1]); break;
    case 'attach-orphans':       await attachOrphans(args[0]);          break;
    case 'promote-super-admin':  await promoteSuperAdmin(args[0]);                break;
    case 'create-super-admin':   await createSuperAdmin(args[0], args[1]);        break;
    default:
      console.log('Commandes :\n'
        + '  list\n'
        + '  list-schools\n'
        + '  diag <email>\n'
        + '  reset-password <email> <pwd>\n'
        + '  attach-orphans [ecoleId]\n'
        + '  promote-super-admin <email>\n'
        + '  create-super-admin <email> <pwd>');
  }

  await mongoose.disconnect();
}

// ── list ─────────────────────────────────────────────────────────────────────
async function listUsers(): Promise<void> {
  const users = await User.find({}).select({ email: 1, roles: 1, ecoleId: 1, passwordHash: 1, mfaSecret: 1 }).lean();
  console.log(`\n📋  ${users.length} utilisateur(s) en base :\n`);
  console.log('EMAIL'.padEnd(48) + 'RÔLES'.padEnd(36) + 'ECOLE_ID'.padEnd(28) + 'HASH');
  console.log('─'.repeat(130));
  for (const u of users) {
    const user = u as LooseDoc;
    const email   = String(user['email'] ?? '(vide)').padEnd(48);
    const roles   = (getStringArray(user, 'roles').join(',') || '—').padEnd(36);
    const ecoleId = String(user['ecoleId'] ?? '(orphelin)').padEnd(28);
    const hasHash = user['passwordHash'] ? '✓' : '✗';
    console.log(`${email}${roles}${ecoleId}${hasHash}`);
  }
}

// ── list-schools ─────────────────────────────────────────────────────────────
async function listSchools(): Promise<void> {
  const schools = await School.find({}).select({ nom: 1, ville: 1, statut: 1, adminEmail: 1 }).lean();
  console.log(`\n🏫  ${schools.length} école(s) en base :\n`);
  console.log('ID'.padEnd(28) + 'NOM'.padEnd(42) + 'VILLE'.padEnd(22) + 'STATUT'.padEnd(14) + 'ADMIN');
  console.log('─'.repeat(140));
  for (const s of schools) {
    const sch = s as LooseDoc;
    const id     = String(sch['_id']).padEnd(28);
    const nom    = String(sch['nom'] ?? '').slice(0, 40).padEnd(42);
    const ville  = String(sch['ville'] ?? '').padEnd(22);
    const statut = String(sch['statut'] ?? '').padEnd(14);
    console.log(`${id}${nom}${ville}${statut}${sch['adminEmail'] ?? ''}`);
  }
}

// Une adresse peut désigner plusieurs comptes indépendants. Refuser toute
// mutation ambiguë plutôt que sélectionner arbitrairement un établissement.
async function assertUnambiguousEmail(email: string): Promise<void> {
  if ((await User.countDocuments({ email })) > 1) {
    throw new Error('Plusieurs comptes pour cet email. Utilisez la gestion des utilisateurs de l’école concernée (identifiant du compte requis).');
  }
}

// ── diag ─────────────────────────────────────────────────────────────────────
async function diag(emailArg: string | undefined): Promise<void> {
  if (!emailArg) { console.error('Usage : diag <email>'); return; }
  const email = emailArg.toLowerCase();
  await assertUnambiguousEmail(email);
  const user = await User.findOne({ email }).lean() as LooseDoc | null;

  console.log(`\n🔍  Diagnostic pour ${email}\n`);
  if (!user) {
    console.log('   ✗ Aucun utilisateur trouvé avec cet email (en minuscules).');
    // Tentative case-insensitive pour détecter un legacy non-normalisé
    const ci = await User.findOne({ email: { $regex: new RegExp('^' + emailArg + '$', 'i') } }).lean() as LooseDoc | null;
    if (ci) {
      console.log(`   ⚠  Mais trouvé en case-insensitive : "${ci['email']}". Email en base non normalisé.`);
      console.log(`      → Fix : db.users.updateOne({_id:ObjectId("${ci['_id']}")}, {$set:{email:"${String(ci['email']).toLowerCase()}"}});`);
    }
    return;
  }

  const roles = getStringArray(user, 'roles');
  const isSuperAdmin = roles.includes('SUPER_ADMIN');
  const ecoleIdDisplay = user['ecoleId'] ?? (isSuperAdmin ? 'normalement null pour SUPER_ADMIN' : '⚠  ORPHELIN (pas d\'ecoleId)');

  console.log(`   ✓ Utilisateur trouvé (id=${user['_id']})`);
  console.log(`     Rôles      : ${roles.join(', ') || '(aucun)'}`);
  console.log(`     ecoleId    : ${ecoleIdDisplay}`);
  console.log(`     mfaSecret  : ${user['mfaSecret'] ? 'configuré' : 'non configuré'}`);
  console.log(`     hash       : ${user['passwordHash'] ? '✓ présent' : '✗ MANQUANT — utilisateur ne peut pas se connecter'}`);

  if (!user['ecoleId'] && !isSuperAdmin) {
    console.log('\n   💡 Cet utilisateur n\'a pas d\'ecoleId — utilisez `auth:attach-orphans` pour le rattacher.');
  }
  if (!user['passwordHash']) {
    console.log('\n   💡 Pas de hash → utilisez `auth:reset-password <email> <pwd>` pour en définir un.');
  }
}

// ── reset-password ───────────────────────────────────────────────────────────
async function resetPassword(emailArg: string | undefined, pwd: string | undefined): Promise<void> {
  if (!emailArg || !pwd) { console.error('Usage : reset-password <email> <motDePasse>'); return; }
  const email = emailArg.toLowerCase();
  await assertUnambiguousEmail(email);
  const user = await User.findOne({ email }).select({ _id: 1 }).lean() as LooseDoc | null;
  if (!user) { console.error(`✗  Utilisateur ${email} introuvable.`); return; }

  const passwordHash = await hash(pwd, 12);
  await User.updateOne({ _id: user['_id'] }, { $set: { passwordHash } });
  console.log(`✓  Mot de passe réinitialisé pour ${email}.`);
}

// ── attach-orphans ──────────────────────────────────────────────────────────
async function attachOrphans(targetEcoleId: string | undefined): Promise<void> {
  // Si pas d'ecoleId fourni, on prend la 1re école active de la base
  let ecoleId = targetEcoleId;
  if (!ecoleId) {
    const ecole = await School.findOne({}).sort({ createdAt: 1 }).lean() as LooseDoc | null;
    if (!ecole) {
      console.error('✗  Aucune école en base. Créez d\'abord une école (UI ou seed-admin.ts).');
      return;
    }
    ecoleId = String(ecole['_id']);
    console.log(`ℹ️   Aucun ecoleId fourni → utilisation de l'école par défaut : ${getString(ecole, 'nom', '(sans nom)')} (${ecoleId})`);
  } else {
    const exists = await School.findById(ecoleId).lean();
    if (!exists) { console.error(`✗  École ${ecoleId} introuvable.`); return; }
  }

  // Trouve les users orphelins (pas d'ecoleId, ou vide, ou null)
  const orphans = await User.find({
    $or: [
      { ecoleId: { $exists: false } },
      { ecoleId: null },
      { ecoleId: '' },
    ],
  }).select({ email: 1, roles: 1 }).lean();

  if (orphans.length === 0) {
    console.log('✓  Aucun utilisateur orphelin trouvé. Tout est bon.');
    return;
  }

  console.log(`\n📦  ${orphans.length} utilisateur(s) orphelin(s) à rattacher à ${ecoleId} :\n`);
  for (const o of orphans) {
    const u = o as LooseDoc;
    console.log(`   • ${u['email']}  [${getStringArray(u, 'roles').join(',') || '?'}]`);
  }

  await User.updateMany(
    {
      $or: [
        { ecoleId: { $exists: false } },
        { ecoleId: null },
        { ecoleId: '' },
      ],
    },
    { $set: { ecoleId } },
  );
  console.log(`\n✓  ${orphans.length} utilisateur(s) rattaché(s) à l'école ${ecoleId}.`);
}

// ── promote-super-admin ─────────────────────────────────────────────────────
async function promoteSuperAdmin(emailArg: string | undefined): Promise<void> {
  if (!emailArg) { console.error('Usage : promote-super-admin <email>'); return; }
  const email = emailArg.toLowerCase();
  await assertUnambiguousEmail(email);
  const user = await User.findOne({ email }).lean() as LooseDoc | null;
  if (!user) {
    console.error(`✗  Utilisateur ${email} introuvable. Utilisez plutôt :`);
    console.error(`   npm run auth:create-super-admin -- ${email} <motDePasse>`);
    return;
  }
  const roles = getStringArray(user, 'roles');
  if (roles.includes('SUPER_ADMIN')) {
    console.log(`ℹ️   ${email} est déjà SUPER_ADMIN.`);
    return;
  }
  // On remplace les rôles pour éviter qu'un ADMIN d'école accumule les deux casquettes.
  await User.updateOne({ _id: user['_id'] }, { $set: { roles: ['SUPER_ADMIN'], ecoleId: null } });
  console.log(`✓  ${email} promu SUPER_ADMIN (rôles précédents : ${roles.join(',') || '∅'}).`);
  console.log('   ecoleId réinitialisé à null (un concepteur n\'est pas attaché à une école).');
}

// ── create-super-admin ──────────────────────────────────────────────────────
async function createSuperAdmin(emailArg: string | undefined, pwd: string | undefined): Promise<void> {
  if (!emailArg || !pwd) { console.error('Usage : create-super-admin <email> <motDePasse>'); return; }
  const email = emailArg.toLowerCase();
  const exists = await User.findOne({ email, ecoleId: null }).select({ _id: 1 }).lean();
  if (exists) {
    console.error(`✗  ${email} existe déjà. Utilisez plutôt promote-super-admin.`);
    return;
  }
  const passwordHash = await hash(pwd, 12);
  await User.create({
    email,
    passwordHash,
    roles: ['SUPER_ADMIN'],
    ecoleId: null,
    prenom: 'Concepteur',
    nom: 'Doniso',
    mfaSecret: null,
  });
  console.log(`✓  Compte SUPER_ADMIN ${email} créé.`);
  console.log('   Connectez-vous → vous serez redirigé vers /supervision.');
}

main().catch((err) => { console.error(err); process.exit(1); });
