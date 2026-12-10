/**
 * Rééquilibrage ethnique des noms — script one-shot.
 *
 * Pourquoi : les bases dev/staging issues d'anciens seeds présentent ~95 %
 * de patronymes mandé du Nord. Ce script réattribue prénom + nom à tous
 * les utilisateurs (PARENT, ENSEIGNANT, ATSEM) et élèves d'une école en
 * piochant uniformément dans les six grands groupes ethnoculturels de CI
 * (cf. scripts/lib/noms-ivoiriens.ts).
 *
 * Garanties :
 *   - DIRECTEUR, ADMIN, SUPER_ADMIN, SUPERVISEUR_* ne sont JAMAIS touchés.
 *   - Les emails / passwordHash / rôles / liens parents↔élèves restent stables :
 *     seuls prénom et nom changent. Les logins continuent de fonctionner.
 *   - Le genre des élèves est préservé (un prénom féminin reste féminin).
 *   - Pour les parents on aligne le NOM sur celui de l'élève rattaché (cohérence
 *     familiale), tout en piochant un prénom dans le bon registre selon le rôle.
 *   - Mode --dry-run : aucune écriture, juste un rapport.
 *
 * Usage :
 *   npm run rebalance:noms -- <ecoleId> [--dry-run]
 *   npx ts-node -r tsconfig-paths/register scripts/rebalance-noms-ethniques.ts <ecoleId> [--dry-run]
 *
 * À NE JAMAIS lancer en production sans backup mongodump frais.
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose, { Types } from 'mongoose';
import {
  GROUPES_ETHNIQUES,
  GroupeEthnique,
  pickPrenomGroupe,
  pickNomGroupe,
  AKAN_NOMS,
  KROU_NOMS,
  MANDE_NORD_NOMS,
  MANDE_SUD_NOMS,
  VOLTAIQUE_NOMS,
  LAGUNAIRE_NOMS,
} from './lib/noms-ivoiriens';

if (process.env.NODE_ENV === 'production') {
  console.error('Refus d execution: NODE_ENV=production.');
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';

const args = process.argv.slice(2);
const ecoleIdArg = args.find((a) => !a.startsWith('--'));
const DRY_RUN = args.includes('--dry-run');

if (!ecoleIdArg || !Types.ObjectId.isValid(ecoleIdArg)) {
  console.error('Usage: rebalance-noms-ethniques <ecoleId> [--dry-run]');
  process.exit(1);
}

const ECOLE_ID = new Types.ObjectId(ecoleIdArg);
const ECOLE_ID_QUERY = { $in: [ECOLE_ID, ecoleIdArg] };

// Rôles préservés (jamais renommés) — l'identité de la direction et des
// superviseurs est volontairement stable.
const ROLES_PROTEGES = new Set([
  'DIRECTEUR', 'ADMIN', 'SUPER_ADMIN',
  'SUPERVISEUR_IEPP', 'SUPERVISEUR_DRENA', 'SUPERVISEUR_MENA',
]);

const User    = mongoose.model('RebUser',    new mongoose.Schema({}, { collection: 'users',    strict: false }));
const Eleve   = mongoose.model('RebEleve',   new mongoose.Schema({}, { collection: 'eleves',   strict: false }));

/** Inverse : à partir d'un nom, devine le groupe ethnique d'appartenance. */
const NOM_TO_GROUPE = new Map<string, GroupeEthnique>();
function indexNoms(): void {
  const tab: Array<[GroupeEthnique, string[]]> = [
    ['akan',      AKAN_NOMS],
    ['krou',      KROU_NOMS],
    ['mandeNord', MANDE_NORD_NOMS],
    ['mandeSud',  MANDE_SUD_NOMS],
    ['voltaique', VOLTAIQUE_NOMS],
    ['lagunaire', LAGUNAIRE_NOMS],
  ];
  for (const [g, list] of tab) {
    for (const n of list) {
      if (!NOM_TO_GROUPE.has(n)) NOM_TO_GROUPE.set(n, g);
    }
  }
}

function pickGroupe(): GroupeEthnique {
  return GROUPES_ETHNIQUES[Math.floor(Math.random() * GROUPES_ETHNIQUES.length)];
}

/** Compte les noms par groupe ethnique inféré (les noms hors-pool tombent dans "inconnu"). */
function compterParGroupe(docs: Array<{ nom?: string | null }>): Record<string, number> {
  const stats: Record<string, number> = { inconnu: 0 };
  for (const g of GROUPES_ETHNIQUES) stats[g] = 0;
  for (const d of docs) {
    const g = d.nom ? NOM_TO_GROUPE.get(d.nom) : undefined;
    if (g) stats[g] += 1;
    else stats.inconnu += 1;
  }
  return stats;
}

function pourcent(part: number, total: number): string {
  if (total === 0) return '  0,0%';
  return `${(part * 100 / total).toFixed(1).padStart(5)}%`;
}

function afficherStats(label: string, stats: Record<string, number>): void {
  const total = Object.values(stats).reduce((a, b) => a + b, 0);
  console.log(`\n  ${label} (n=${total}) :`);
  for (const g of [...GROUPES_ETHNIQUES, 'inconnu']) {
    const v = stats[g] ?? 0;
    console.log(`    ${g.padEnd(11)} ${String(v).padStart(5)}  ${pourcent(v, total)}`);
  }
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  indexNoms();

  console.log(`Rééquilibrage école ${ECOLE_ID.toHexString()}${DRY_RUN ? ' (DRY-RUN)' : ''}`);

  // ─── Étape 1 : élèves ────────────────────────────────────────────────
  // On choisit d'abord le groupe ethnique de l'élève → le nom de famille
  // sera réutilisé pour ses parents.
  const eleves = await Eleve.find({ ecoleId: ECOLE_ID_QUERY }).lean();
  console.log(`\nÉlèves trouvés : ${eleves.length}`);

  const avantEleves = compterParGroupe(eleves as Array<{ nom?: string }>);
  afficherStats('AVANT — élèves par groupe ethnique du nom', avantEleves);

  // _id élève → { groupe, nom } pour propagation aux parents
  const choixParEleve = new Map<string, { groupe: GroupeEthnique; nom: string }>();
  const updatesEleves: Array<{ updateOne: { filter: { _id: Types.ObjectId }; update: { $set: Record<string, string> } } }> = [];

  for (const e of eleves as Array<{ _id: Types.ObjectId; genre?: string; parentIds?: Types.ObjectId[] }>) {
    const groupe = pickGroupe();
    const sexe: 'F' | 'M' = e.genre === 'Fille' ? 'F' : 'M';
    const prenom = pickPrenomGroupe(groupe, sexe);
    const nom = pickNomGroupe(groupe);
    choixParEleve.set(String(e._id), { groupe, nom });
    updatesEleves.push({
      updateOne: { filter: { _id: e._id }, update: { $set: { prenom, nom } } },
    });
  }

  if (!DRY_RUN && updatesEleves.length > 0) {
    await Eleve.bulkWrite(updatesEleves);
  }

  // ─── Étape 2 : utilisateurs (parents + enseignants + ATSEM) ──────────
  const users = await User.find({
    ecoleId: ECOLE_ID_QUERY,
    roles: { $in: ['PARENT', 'ENSEIGNANT', 'ATSEM'] },
  }).lean();

  // Indexer les parents par élève (champ parentIds côté élève)
  const parentToEleves = new Map<string, string[]>();
  for (const e of eleves as Array<{ _id: Types.ObjectId; parentIds?: Types.ObjectId[] }>) {
    for (const pid of e.parentIds ?? []) {
      const key = String(pid);
      const arr = parentToEleves.get(key) ?? [];
      arr.push(String(e._id));
      parentToEleves.set(key, arr);
    }
  }

  console.log(`\nUtilisateurs concernés (PARENT/ENSEIGNANT/ATSEM) : ${users.length}`);
  const avantUsers = compterParGroupe(users as Array<{ nom?: string }>);
  afficherStats('AVANT — comptes par groupe ethnique du nom', avantUsers);

  const updatesUsers: Array<{ updateOne: { filter: { _id: Types.ObjectId }; update: { $set: Record<string, string> } } }> = [];
  let renommesParents = 0;
  let renommesEnseignants = 0;
  let protegesIgnores = 0;

  for (const u of users as Array<{
    _id: Types.ObjectId;
    roles?: string[];
    prenom?: string | null;
  }>) {
    const roles = u.roles ?? [];
    if (roles.some((r) => ROLES_PROTEGES.has(r))) {
      protegesIgnores += 1;
      continue;
    }

    let groupe: GroupeEthnique;
    let nom: string;
    if (roles.includes('PARENT')) {
      // Aligner sur l'élève rattaché (cohérence familiale).
      const eleveIds = parentToEleves.get(String(u._id)) ?? [];
      const ref = eleveIds.length > 0 ? choixParEleve.get(eleveIds[0]) : undefined;
      if (ref) {
        groupe = ref.groupe;
        nom = ref.nom;
      } else {
        groupe = pickGroupe();
        nom = pickNomGroupe(groupe);
      }
      renommesParents += 1;
    } else {
      // Enseignants / ATSEM : pioche uniforme.
      groupe = pickGroupe();
      nom = pickNomGroupe(groupe);
      renommesEnseignants += 1;
    }

    // Heuristique de sexe : on conserve l'orientation du prénom courant en
    // testant son appartenance aux pools féminins. À défaut, sexe au hasard.
    const sexe: 'F' | 'M' = devinerSexe(u.prenom ?? '') ?? (Math.random() < 0.5 ? 'F' : 'M');
    const prenom = pickPrenomGroupe(groupe, sexe);

    updatesUsers.push({
      updateOne: { filter: { _id: u._id }, update: { $set: { prenom, nom } } },
    });
  }

  if (!DRY_RUN && updatesUsers.length > 0) {
    await User.bulkWrite(updatesUsers);
  }

  // ─── Étape 3 : rapport final ─────────────────────────────────────────
  const apresEleves = DRY_RUN
    ? simulerStats(updatesEleves)
    : compterParGroupe((await Eleve.find({ ecoleId: ECOLE_ID_QUERY }, { nom: 1 }).lean()) as Array<{ nom?: string }>);
  const apresUsers = DRY_RUN
    ? simulerStats(updatesUsers)
    : compterParGroupe(
        (await User.find(
          { ecoleId: ECOLE_ID_QUERY, roles: { $in: ['PARENT', 'ENSEIGNANT', 'ATSEM'] } },
          { nom: 1 },
        ).lean()) as Array<{ nom?: string }>,
      );

  afficherStats(`APRÈS${DRY_RUN ? ' (simulé)' : ''} — élèves`, apresEleves);
  afficherStats(`APRÈS${DRY_RUN ? ' (simulé)' : ''} — comptes`, apresUsers);

  console.log('\nRécapitulatif :');
  console.log(`  élèves renommés        : ${updatesEleves.length}`);
  console.log(`  parents renommés       : ${renommesParents}`);
  console.log(`  enseignants/ATSEM      : ${renommesEnseignants}`);
  console.log(`  comptes protégés ignorés (DIRECTEUR/ADMIN/SUPERVISEUR…) : ${protegesIgnores}`);
  if (DRY_RUN) {
    console.log('\n[DRY-RUN] Aucune écriture effectuée. Retirer --dry-run pour appliquer.');
  } else {
    console.log('\nTerminé. Les emails et liens parents↔élèves sont inchangés.');
  }

  await mongoose.disconnect();
}

function devinerSexe(prenom: string): 'F' | 'M' | null {
  if (!prenom) return null;
  const p = prenom.trim();
  const ensembles: Array<{ sexe: 'F' | 'M'; pool: string[] }> = [
    { sexe: 'F', pool: require('./lib/noms-ivoiriens').PRENOMS_F },
    { sexe: 'M', pool: require('./lib/noms-ivoiriens').PRENOMS_M },
  ];
  for (const { sexe, pool } of ensembles) {
    if (pool.includes(p)) return sexe;
  }
  // Heuristique secours pour anciens seeds (Mariam/Fatou côté F, Yao/Adama côté M…)
  const fAnciens = ['Awa', 'Mariam', 'Fatou', 'Aminata', 'Sarah', 'Bintou', 'Kadiatou', 'Rokia', 'Yasmine', 'Assita', 'Akissi', 'Adjoua', 'Akoua', 'Aya', 'Affoué', 'Coumba', 'Salimata', 'Fatima'];
  const mAnciens = ['Adama', 'Ibrahim', 'Mamadou', 'Souleymane', 'Yao', 'Kouame', 'Kouamé', 'Moussa', 'Bakary', 'Brahima', 'Konan', 'Kouassi', 'Kouadio', 'Aboubacar', 'Cheick', 'Lassina', 'Sékou', 'Tidjane', 'Vakaba'];
  if (fAnciens.includes(p)) return 'F';
  if (mAnciens.includes(p)) return 'M';
  return null;
}

function simulerStats(
  updates: Array<{ updateOne: { update: { $set: Record<string, string> } } }>,
): Record<string, number> {
  return compterParGroupe(updates.map((u) => ({ nom: u.updateOne.update.$set.nom })));
}

main().catch(async (error) => {
  console.error('Rééquilibrage échoué :', error);
  await mongoose.disconnect();
  process.exit(1);
});
