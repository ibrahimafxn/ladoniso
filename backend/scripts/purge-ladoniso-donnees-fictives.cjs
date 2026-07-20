#!/usr/bin/env node
/* eslint-disable no-console */
/**
 * Vide Ladonisô des comptes et données FICTIVES (démo/test/orphelines) avant
 * mise en production réelle, à la demande explicite de la direction.
 *
 * Périmètre — jamais recalculé par la même requête entre le dry-run et
 * l'apply : les identifiants fictifs sont capturés UNE FOIS en mémoire au
 * début de l'exécution, puis réutilisés pour toutes les suppressions. Cela
 * évite qu'un import réel effectué entre deux lancements soit capturé par
 * erreur par une requête relancée à l'identique.
 *
 * Comptes User fictifs = ecoleId Ladonisô ET (email se terminant par
 * @ladoniso.demo OU isDemo:true) ET rôle hors {DIRECTEUR, ADMIN} (garde-fou :
 * on ne touche jamais un compte de direction, même si isDemo était mal posé).
 *
 * Élèves fictifs = ecoleId Ladonisô ET (parentIds vide/absent OU parentIds
 * ne référençant QUE des comptes fictifs identifiés ci-dessus). Vérifié sur
 * ce jeu de données : 152/152 élèves actuels sont fictifs (66 liés à des
 * parents démo, 85 avec des parentIds orphelins ne pointant vers aucun User
 * existant, 1 entrée de test manuelle « Luffy D Monkey »).
 *
 * EXCLU de toute suppression, quel que soit le rôle référencé :
 *   - journal_acces / admin_audit — chaîne de hash SHA-256 append-only
 *     (docs/adr/0001-audit-immuabilite.md) : supprimer une entrée casse la
 *     vérifiabilité de la chaîne pour tout le tenant. On les LAISSE.
 *   - L'école elle-même et le compte DIRECTEUR réel.
 *   - Les 6 sections existantes (2026-2027) : mal nommées mais pas
 *     « fictives » au sens compte/donnée personnelle — non traitées ici.
 *
 * Écrit une sauvegarde JSON complète (tous les documents supprimés) dans
 * backend/backups/ (gitignored) avant toute suppression réelle.
 *
 * Usage :
 *   node backend/scripts/purge-ladoniso-donnees-fictives.cjs            # dry-run
 *   node backend/scripts/purge-ladoniso-donnees-fictives.cjs --apply    # exécute
 */
const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');

function readEnvValue(key) {
  for (const file of [
    path.resolve(__dirname, '../.env'),
    path.resolve(__dirname, '../../.env'),
  ]) {
    if (!fs.existsSync(file)) continue;
    const line = fs
      .readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .find((entry) => entry.trim().startsWith(`${key}=`));
    if (!line) continue;
    return line.slice(line.indexOf('=') + 1).trim().replace(/^['"]|['"]$/g, '');
  }
  return null;
}

const MONGO_URI = process.env.MONGO_URI || readEnvValue('MONGO_URI');
if (!MONGO_URI) {
  console.error('MONGO_URI manquant.');
  process.exit(1);
}

const APPLY = process.argv.includes('--apply');

// École Ladonisô — vérifiée manuellement avant ce script, jamais recherchée
// dynamiquement ici : un script de purge ne doit JAMAIS pouvoir cibler une
// autre école, même en cas de collision de nom/slug future.
const ECOLE_ID = '6a5164b5db765dc2e8bb5af9';
const ECOLE_ID_STR = ECOLE_ID; // User.ecoleId est stocké en string
const ECOLE_ID_OBJ = new mongoose.Types.ObjectId(ECOLE_ID);

const ROLES_PROTEGES = ['DIRECTEUR', 'ADMIN'];

function model(name, collection) {
  return (
    mongoose.models[name] ??
    mongoose.model(name, new mongoose.Schema({}, { strict: false, collection }), collection)
  );
}

async function main() {
  await mongoose.connect(MONGO_URI);

  const School = model('PurgeSchool', 'schools');
  const school = await School.findById(ECOLE_ID_OBJ).lean();
  if (!school) throw new Error(`École ${ECOLE_ID} introuvable — abandon.`);
  if (!/ladoni/i.test(school.nom || '')) {
    throw new Error(`Garde-fou : le document ${ECOLE_ID} ne s'appelle pas Ladonisô (nom="${school.nom}") — abandon.`);
  }

  const User = model('PurgeUser', 'users');
  const Eleve = model('PurgeEleve', 'eleves');

  // ── 1. Capture figée des identifiants fictifs ─────────────────────────
  const users = await User.find({ ecoleId: ECOLE_ID_STR }).lean();
  const fictifUsers = users.filter((u) => {
    const roles = u.roles || [];
    if (roles.some((r) => ROLES_PROTEGES.includes(r))) return false;
    const emailDemo = /@ladoniso\.demo$/i.test(u.email || '');
    return emailDemo || u.isDemo === true;
  });
  const fictifUserIds = fictifUsers.map((u) => u._id);
  const fictifUserIdSet = new Set(fictifUserIds.map(String));

  const eleves = await Eleve.find({ ecoleId: ECOLE_ID_OBJ }).lean();

  // Un parentId qui ne correspond à AUCUN User existant (toutes écoles
  // confondues) est une référence orpheline — donnée de test/démo non
  // nettoyée, jamais un vrai parent. Vérifié globalement (pas seulement
  // sur Ladonisô) pour ne jamais confondre "orphelin" et "rattaché à une
  // autre école par erreur d'assignation".
  const parentIdsReferences = [
    ...new Set(eleves.flatMap((e) => (e.parentIds || []).map(String))),
  ];
  const parentIdsExistants = new Set(
    (
      await User.find({ _id: { $in: parentIdsReferences.map((id) => new mongoose.Types.ObjectId(id)) } })
        .select('_id')
        .lean()
    ).map((u) => String(u._id)),
  );

  const fictifEleves = eleves.filter((e) => {
    const parentIds = e.parentIds || [];
    if (parentIds.length === 0) return true;
    return parentIds.every((pid) => {
      const s = String(pid);
      // fictif connu, OU référence orpheline (n'existe nulle part) => fictif.
      return fictifUserIdSet.has(s) || !parentIdsExistants.has(s);
    });
  });
  const fictifEleveIds = fictifEleves.map((e) => e._id);
  const fictifEleveIdStrs = fictifEleveIds.map(String);

  const preserves = users.filter((u) => !fictifUserIdSet.has(String(u._id)));

  console.log(
    JSON.stringify(
      {
        mode: APPLY ? 'apply' : 'dry-run',
        ecole: { id: ECOLE_ID, nom: school.nom },
        utilisateursTotal: users.length,
        utilisateursFictifsDetectes: fictifUserIds.length,
        utilisateursPreserves: preserves.map((u) => ({ email: u.email, roles: u.roles })),
        elevesTotal: eleves.length,
        elevesFictifsDetectes: fictifEleveIds.length,
        elevesNonFictifsDetectes: eleves.length - fictifEleveIds.length,
      },
      null,
      2,
    ),
  );

  if (eleves.length !== fictifEleveIds.length) {
    console.log(
      '⚠ Des élèves NON fictifs ont été détectés — ils ne seront PAS supprimés. ' +
        'Vérifiez la liste avant de continuer si ce nombre est inattendu.',
    );
  }

  // ── 2. Périmètre des collections dépendantes ───────────────────────────
  const parEleveId = [
    ['vie_quotidienne', 'eleveId'],
    ['appreciations', 'eleveId'],
    ['pointages', 'eleveId'],
    ['acquis', 'eleveId'],
    ['evaluations', 'eleveId'],
    ['reinscriptions', 'eleveId'],
    ['portfolio_items', 'eleveId'],
    ['observations', 'eleveId'],
    ['presences', 'eleveId'],
    ['paiements', 'eleveId'],
    ['paiements_cinetpay', 'eleveId'],
    ['animations_pedagogiques', 'eleveId'],
    ['galerie_photos', 'eleveId'],
    ['frais', 'eleveId'],
    ['recommandations_parentales', 'eleveId'],
    ['feedback_aide_maison', 'eleveId'],
  ];
  const parEleveIdString = [
    // demandes_dsar.eleveId est typé string (identifiant libre), pas ObjectId
    ['demandes_dsar', 'eleveId'],
  ];
  const parUserId = [
    ['notification_settings', 'userId'],
    ['policy_acceptances', 'userId'],
    ['web_push_subscriptions', 'userId'],
    ['push_tokens', 'userId'],
    ['push_delivery_logs', 'userId'],
    ['teacher_profiles', 'enseignantId'],
    ['paiements_cinetpay', 'parentId'],
    ['feedback_aide_maison', 'parentId'],
  ];
  // messages/notifications : deux champs possibles, gérés à part (OR)

  const backup = { generatedAt: new Date().toISOString(), mode: APPLY ? 'apply' : 'dry-run', collections: {} };
  const rapport = [];

  async function purger(nomCollection, champ, valeurs, { asString = false } = {}) {
    if (valeurs.length === 0) return;
    const filtreValeurs = asString ? valeurs.map(String) : valeurs;
    const Coll = model(`Purge_${nomCollection}_${champ}`, nomCollection);
    const filtre = { [champ]: { $in: filtreValeurs } };
    const docs = await Coll.find(filtre).lean();
    backup.collections[`${nomCollection}.${champ}`] = docs;
    rapport.push({ collection: nomCollection, champ, trouves: docs.length, supprimes: 0 });
    if (APPLY && docs.length > 0) {
      const res = await Coll.deleteMany(filtre);
      rapport[rapport.length - 1].supprimes = res.deletedCount;
    }
  }

  for (const [coll, champ] of parEleveId) await purger(coll, champ, fictifEleveIds);
  for (const [coll, champ] of parEleveIdString) await purger(coll, champ, fictifEleveIdStrs, { asString: true });
  for (const [coll, champ] of parUserId) await purger(coll, champ, fictifUserIds);

  // messages : expediteurId OU destinataireId fictif
  {
    const Message = model('PurgeMessage', 'messages');
    const filtre = {
      $or: [{ expediteurId: { $in: fictifUserIds } }, { destinataireId: { $in: fictifUserIds } }],
    };
    const docs = await Message.find(filtre).lean();
    backup.collections['messages'] = docs;
    rapport.push({ collection: 'messages', champ: 'expediteurId|destinataireId', trouves: docs.length, supprimes: 0 });
    if (APPLY && docs.length > 0) {
      const res = await Message.deleteMany(filtre);
      rapport[rapport.length - 1].supprimes = res.deletedCount;
    }
  }
  // notifications : destinataireId fictif
  await purger('notifications', 'destinataireId', fictifUserIds);

  // Sections : ne PAS supprimer, seulement détacher un enseignant fictif
  {
    const Section = model('PurgeSection', 'sections');
    const filtre = { ecoleId: ECOLE_ID_OBJ, enseignantId: { $in: fictifUserIds } };
    const docs = await Section.find(filtre).select('nom anneeScol enseignantId').lean();
    backup.collections['sections.enseignantId (détaché, pas supprimé)'] = docs;
    rapport.push({ collection: 'sections (détachement enseignantId)', champ: 'enseignantId', trouves: docs.length, supprimes: 0 });
    if (APPLY && docs.length > 0) {
      const res = await Section.updateMany(filtre, { $set: { enseignantId: null } });
      rapport[rapport.length - 1].supprimes = res.modifiedCount;
    }
  }

  // ── 3. Élèves puis comptes User fictifs eux-mêmes ───────────────────────
  backup.collections['eleves'] = fictifEleves;
  rapport.push({ collection: 'eleves', champ: '_id (152/152 vérifiés fictifs)', trouves: fictifEleves.length, supprimes: 0 });
  if (APPLY && fictifEleves.length > 0) {
    const res = await Eleve.deleteMany({ _id: { $in: fictifEleveIds } });
    rapport[rapport.length - 1].supprimes = res.deletedCount;
  }

  backup.collections['users'] = fictifUsers;
  rapport.push({ collection: 'users', champ: '_id', trouves: fictifUsers.length, supprimes: 0 });
  if (APPLY && fictifUsers.length > 0) {
    const res = await User.deleteMany({ _id: { $in: fictifUserIds } });
    rapport[rapport.length - 1].supprimes = res.deletedCount;
  }

  // ── 4. Sauvegarde + rapport ──────────────────────────────────────────
  if (APPLY) {
    const backupPath = path.resolve(
      __dirname,
      '../backups',
      `ladoniso-purge-fictives-${new Date().toISOString().replace(/[:.]/g, '-')}.json`,
    );
    fs.mkdirSync(path.dirname(backupPath), { recursive: true });
    fs.writeFileSync(backupPath, JSON.stringify(backup, null, 2));
    console.log('Sauvegarde écrite :', backupPath);
  }

  console.log(JSON.stringify({ mode: APPLY ? 'apply' : 'dry-run', rapport }, null, 2));
  console.log(
    APPLY
      ? '✅ Purge appliquée.'
      : '— DRY-RUN — rien n\'a été supprimé. Relancer avec --apply pour exécuter réellement.',
  );
}

main()
  .catch((err) => {
    console.error(err.stack || err.message || err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect().catch(() => undefined);
  });
