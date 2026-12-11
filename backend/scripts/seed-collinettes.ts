/**
 * Seed ADDITIF et IDEMPOTENT — établissement « EPV Les Collinettes » (démo).
 *
 * Insère l'école, son compte de direction et un jeu de classes réaliste
 * (programme français : maternelle + primaire). Sûr à relancer : il supprime
 * uniquement son propre périmètre (slug + adminEmail) avant de réinsérer.
 *
 * Portail de connexion dédié : /login/epv-les-collinettes
 *
 * Usage :
 *   cd backend && npx ts-node -r tsconfig-paths/register scripts/seed-collinettes.ts
 *
 * ⚠️ Informations à confirmer avec la directrice (marquées « À CONFIRMER ») :
 *   nom exact de la directrice, email officiel, agrément, effectifs, coordonnées.
 *   Source coordonnées : annuaire GoAfricaOnline (Cocody Angré, près du CHU).
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose from 'mongoose';
import { hash } from 'bcryptjs';
import { requireSeedPassword } from './lib/seed-credentials';

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
// _id STABLE de l'école : garantit l'idempotence. Sans cela, chaque exécution
// régénérait un _id et orphelinait toutes les données liées (users, cantine,
// galerie, frais, évaluations…). NE PAS modifier — c'est l'id historique.
const ECOLE_ID = '6a484582a1ff489a698f1e1b';
const SLUG = 'epv-les-collinettes';
const ADMIN_EMAIL = 'direction@epvlescollinettes.ci'; // À CONFIRMER
// SEC-FIX : mot de passe lu depuis l'environnement (jamais versionné).
const ADMIN_PASSWORD = requireSeedPassword('DEMO_SEED_PASSWORD');
const ANNEE_SCOL = '2025-2026';

if (process.env.NODE_ENV === 'production') {
  console.error('⛔  Refus : NODE_ENV=production. Seed de démo interdit.');
  process.exit(1);
}

const SchoolSchema = new mongoose.Schema(
  {
    nom: String,
    slug: String,
    ville: String,
    pays: { type: String, default: 'CI' },
    typeEtablissement: String,
    adminEmail: String,
    statut: { type: String, default: 'active' },
    devise: { type: String, default: 'XOF' },
    telephone: String,
    adresse: String,
    emailEtablissement: String,
    siteWeb: String,
    latitude: Number,
    longitude: Number,
    statutGeolocalisation: String,
    sourceGeolocalisation: String,
    typeGestion: String,
    numeroAgrement: String,
    dateOuverture: String,
    regime: String,
    regionDrena: String,
    departement: String,
    sousPrefecture: String,
    commune: String,
    quartier: String,
    zoneImplantation: String,
    directeurNom: String,
    directeurTelephone: String,
    directeurEmail: String,
    adminCompteActif: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'schools' },
);

const UserSchema = new mongoose.Schema(
  {
    email: String,
    passwordHash: String,
    roles: { type: Array, default: [] },
    ecoleId: String,
    nom: String,
    prenom: String,
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'users' },
);

const SectionSchema = new mongoose.Schema(
  {
    ecoleId: mongoose.Schema.Types.ObjectId,
    nom: String,
    niveau: String,
    capacite: Number,
    anneeScol: String,
    active: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'sections' },
);

async function main() {
  await mongoose.connect(MONGO_URI);
  const School = mongoose.model('SeedSchool', SchoolSchema);
  const User = mongoose.model('SeedUser', UserSchema);
  const Section = mongoose.model('SeedSection', SectionSchema);

  const ecoleObjId = new mongoose.Types.ObjectId(ECOLE_ID);

  // ── École (UPSERT sur _id stable) ──
  // ⚠️ NON destructif : on n'efface JAMAIS l'école ni ses sections. Le relancer
  // met à jour les champs sans changer l'_id → aucun lien orphelin.
  await School.updateOne(
    { _id: ecoleObjId },
    {
      $set: {
        nom: 'EPV Les Collinettes',
        slug: SLUG,
        ville: 'Abidjan',
        pays: 'CI',
        typeEtablissement: 'maternelle_primaire', // maternelle + primaire (prog. français)
        adminEmail: ADMIN_EMAIL,
        statut: 'active',
        devise: 'XOF',
        telephone: '+225 27 22 40 28 54', // annuaire GoAfricaOnline
        adresse: 'Cocody Angré, à proximité du nouveau CHU',
        emailEtablissement: 'contact@epvlescollinettes.ci', // À CONFIRMER
        siteWeb: 'https://www.epvlescollinettes.com',
        latitude: 5.396, // Cocody Angré (approx.) — À VÉRIFIER
        longitude: -3.985,
        statutGeolocalisation: 'a_verifier',
        sourceGeolocalisation: 'seed_demo',
        typeGestion: 'prive_laic',
        regime: 'externat',
        regionDrena: 'Abidjan 4', // Cocody ⊂ DRENA Abidjan 4 — À VÉRIFIER
        departement: 'Abidjan',
        commune: 'Cocody',
        quartier: 'Angré',
        zoneImplantation: 'urbaine',
        directeurNom: 'Directrice — EPV Les Collinettes', // À CONFIRMER
        directeurTelephone: '+225 07 48 48 42 42', // annuaire GoAfricaOnline
        directeurEmail: ADMIN_EMAIL,
        adminCompteActif: true,
      },
    },
    { upsert: true },
  );

  // ── Compte de direction (démo, UPSERT par email) ──
  const passwordHash = await hash(ADMIN_PASSWORD, 10);
  await User.updateOne(
    { email: ADMIN_EMAIL, ecoleId: ECOLE_ID },
    {
      $set: {
        passwordHash,
        roles: ['ADMIN', 'DIRECTEUR'],
        ecoleId: ECOLE_ID,
        nom: 'Direction',
        prenom: 'EPV Les Collinettes',
        isDemo: true,
      },
    },
    { upsert: true },
  );

  // ── Classes : créées UNIQUEMENT si absentes (ne jamais réorpheliner les
  //    sectionId déjà référencés par les évaluations / emplois du temps) ──
  const nbSections = await Section.countDocuments({ ecoleId: ecoleObjId });
  if (nbSections === 0) {
    const niveaux: Array<{ niveau: string; nom: string; capacite: number }> = [
      { niveau: 'PS', nom: 'Petite Section', capacite: 25 },
      { niveau: 'MS', nom: 'Moyenne Section', capacite: 25 },
      { niveau: 'GS', nom: 'Grande Section', capacite: 28 },
      { niveau: 'CP1', nom: 'CP', capacite: 30 },
      { niveau: 'CE1', nom: 'CE1', capacite: 30 },
      { niveau: 'CM2', nom: 'CM2', capacite: 32 },
    ];
    await Section.insertMany(
      niveaux.map((n) => ({
        ecoleId: ecoleObjId,
        nom: n.nom,
        niveau: n.niveau,
        capacite: n.capacite,
        anneeScol: ANNEE_SCOL,
        active: true,
      })),
    );
  }

  console.log('✅ EPV Les Collinettes seedée (idempotent, _id stable).');
  console.log(`   école _id : ${ECOLE_ID}`);
  console.log(
    `   sections  : ${nbSections === 0 ? 6 : nbSections} (préservées)`,
  );
  console.log(`   portail   : /login/${SLUG}`);
  console.log(`   direction : ${ADMIN_EMAIL} / défini via DEMO_SEED_PASSWORD`);

  await mongoose.disconnect();
}

main().catch((e) => {
  console.error('Seed EPV Les Collinettes — échec :', e);
  process.exit(1);
});
