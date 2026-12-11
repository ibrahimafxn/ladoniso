/**
 * RESTAURATION — EPV Les Collinettes.
 *
 * Répare l'incident du reseed : `seed-collinettes.ts` a recréé l'école avec un
 * NOUVEL `_id`, orphelinant ~30 000 documents (users/élèves, cantine, galerie,
 * frais, évaluations, appréciations, vie_quotidienne, référentiel, paiements,
 * facilities…) qui pointent tous encore vers l'`_id` d'ORIGINE.
 *
 * AUCUNE donnée métier n'avait été détruite : seuls le document école, ses
 * sections et le compte de direction l'avaient été. Ce script :
 *   1. supprime la fausse école recréée (NEW_ID) + ses sections ;
 *   2. recrée l'école avec son `_id` d'ORIGINE (OLD_ID) → reconnecte tout ;
 *   3. recrée les 6 sections avec leurs `_id` d'origine (récupérés depuis les
 *      évaluations) pour relier les vues « par classe » ;
 *   4. rebranche le compte de direction sur l'école d'origine.
 *
 * Idempotent et strictement scopé à Collinettes. Sûr à relancer.
 *
 * Usage :
 *   cd backend && npx ts-node -r tsconfig-paths/register scripts/restore-collinettes.ts
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose, { Types } from 'mongoose';

if (process.env.NODE_ENV === 'production') {
  console.error('⛔ Refus : NODE_ENV=production.');
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';

const OLD_ID = '6a484582a1ff489a698f1e1b'; // école Collinettes d'origine (démo riche)
const NEW_ID = '6a4a2527be3fd568191a2276'; // fausse école créée par le reseed du 2026-07-05
const SLUG = 'epv-les-collinettes';
const ADMIN_EMAIL = 'direction@epvlescollinettes.ci';
const ANNEE_SCOL = '2025-2026';

// Libellés de sections standard (programme français maternelle + primaire).
// L'essentiel restauré est le lien par `_id` ; le libellé reste corrigeable en UI.
const NIVEAUX: Array<{ niveau: string; nom: string; capacite: number }> = [
  { niveau: 'PS', nom: 'Petite Section', capacite: 25 },
  { niveau: 'MS', nom: 'Moyenne Section', capacite: 25 },
  { niveau: 'GS', nom: 'Grande Section', capacite: 28 },
  { niveau: 'CP1', nom: 'CP', capacite: 30 },
  { niveau: 'CE1', nom: 'CE1', capacite: 30 },
  { niveau: 'CM2', nom: 'CM2', capacite: 32 },
];

async function main() {
  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db!;
  const oldObj = new Types.ObjectId(OLD_ID);
  const newObj = new Types.ObjectId(NEW_ID);

  const schools = db.collection('schools');
  const sections = db.collection('sections');
  const users = db.collection('users');
  const evaluations = db.collection('evaluations');

  // ── 1. Supprimer la fausse école recréée + ses sections ────────────────────
  const delSec = await sections.deleteMany({ ecoleId: newObj });
  const delSchool = await schools.deleteOne({ _id: newObj });
  console.log(
    `1) Fausse école supprimée : école=${delSchool.deletedCount}, sections=${delSec.deletedCount}`,
  );

  // ── 2. Recréer l'école avec son _id d'ORIGINE (reconnecte tous les orphelins)
  // On libère d'abord le slug puis on réécrit le document à l'_id d'origine.
  await schools.deleteOne({ _id: oldObj });
  await schools.insertOne({
    _id: oldObj,
    nom: 'EPV Les Collinettes',
    slug: SLUG,
    ville: 'Abidjan',
    pays: 'CI',
    typeEtablissement: 'maternelle_primaire',
    adminEmail: ADMIN_EMAIL,
    statut: 'active',
    devise: 'XOF',
    telephone: '+225 27 22 40 28 54',
    adresse: 'Cocody Angré, à proximité du nouveau CHU',
    emailEtablissement: 'contact@epvlescollinettes.ci',
    siteWeb: 'https://www.epvlescollinettes.com',
    latitude: 5.396,
    longitude: -3.985,
    statutGeolocalisation: 'a_verifier',
    sourceGeolocalisation: 'seed_demo',
    typeGestion: 'prive_laic',
    numeroAgrement: null,
    dateOuverture: null,
    regime: 'externat',
    regionDrena: 'Abidjan 4',
    departement: 'Abidjan',
    commune: 'Cocody',
    quartier: 'Angré',
    zoneImplantation: 'urbaine',
    directeurNom: 'Directrice — EPV Les Collinettes',
    directeurTelephone: '+225 07 48 48 42 42',
    directeurEmail: ADMIN_EMAIL,
    adminCompteActif: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  } as never);
  console.log(`2) École recréée à l'_id d'origine ${OLD_ID}`);

  // ── 3. Recréer les sections avec leurs _id d'origine (depuis les évaluations)
  const secIds: unknown[] = await evaluations.distinct('sectionId', {
    ecoleId: oldObj,
  });
  const orderedSecIds = secIds
    .filter((s): s is Types.ObjectId => s instanceof Types.ObjectId)
    .sort((a, b) => a.toString().localeCompare(b.toString()));

  await sections.deleteMany({ ecoleId: oldObj });
  if (orderedSecIds.length > 0) {
    const docs = orderedSecIds.map((sid, i) => {
      const n = NIVEAUX[i] ?? {
        niveau: `CL${i + 1}`,
        nom: `Classe ${i + 1}`,
        capacite: 30,
      };
      return {
        _id: sid,
        ecoleId: oldObj,
        nom: n.nom,
        niveau: n.niveau,
        capacite: n.capacite,
        anneeScol: ANNEE_SCOL,
        active: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
    });
    await sections.insertMany(docs as never[]);
  }
  console.log(
    `3) Sections recréées avec leurs _id d'origine : ${orderedSecIds.length}`,
  );

  // ── 4. Rebrancher le compte de direction sur l'école d'origine ─────────────
  const admin = await users.updateOne(
    { email: ADMIN_EMAIL, ecoleId: { $in: [OLD_ID, NEW_ID] } },
    { $set: { ecoleId: OLD_ID, roles: ['ADMIN', 'DIRECTEUR'] } },
  );
  console.log(
    `4) Compte de direction rebranché (matched=${admin.matchedCount}, modified=${admin.modifiedCount})`,
  );

  // ── Vérification : reconnexion des orphelins ───────────────────────────────
  console.log('\n── Vérification reconnexion (docs désormais reliés à l\'école) ──');
  const cols = [
    'users',
    'cantine_menus',
    'galerie_photos',
    'frais',
    'evaluations',
    'appreciations',
    'vie_quotidienne',
    'referentiel_competences',
    'paiements',
    'facilities',
    'teacher_profiles',
    'sections',
  ];
  for (const c of cols) {
    const nObj = await db.collection(c).countDocuments({ ecoleId: oldObj });
    const nStr = await db.collection(c).countDocuments({ ecoleId: OLD_ID });
    console.log(`   ${c.padEnd(24)} ${nObj + nStr}`);
  }

  await mongoose.disconnect();
  console.log('\n✅ Restauration terminée. Portail : /login/' + SLUG);
}

main().catch((e) => {
  console.error('Restauration — échec :', e);
  process.exit(1);
});
