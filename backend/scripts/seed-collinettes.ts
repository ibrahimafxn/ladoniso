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
import 'dotenv/config';
import mongoose from 'mongoose';
import { hash } from 'bcryptjs';

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const SLUG = 'epv-les-collinettes';
const ADMIN_EMAIL = 'direction@epvlescollinettes.ci'; // À CONFIRMER
const ADMIN_PASSWORD = 'Collinettes2026!'; // identifiant de démonstration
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

  // ── Nettoyage du périmètre propre (idempotence) ──
  const existing = await School.findOne({
    $or: [{ slug: SLUG }, { adminEmail: ADMIN_EMAIL }],
  }).lean();
  if (existing) {
    await Section.deleteMany({ ecoleId: existing._id });
    await School.deleteOne({ _id: existing._id });
  }
  await User.deleteOne({ email: ADMIN_EMAIL });

  // ── École ──
  const ecole = await School.create({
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
    numeroAgrement: null, // À CONFIRMER
    dateOuverture: null, // À CONFIRMER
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
  });

  // ── Compte de direction (démo) ──
  const passwordHash = await hash(ADMIN_PASSWORD, 10);
  await User.create({
    email: ADMIN_EMAIL,
    passwordHash,
    roles: ['ADMIN', 'DIRECTEUR'],
    ecoleId: ecole._id.toString(),
    nom: 'Direction',
    prenom: 'EPV Les Collinettes',
    isDemo: true,
  });

  // ── Classes (programme français : maternelle + primaire) ──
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
      ecoleId: ecole._id,
      nom: n.nom,
      niveau: n.niveau,
      capacite: n.capacite,
      anneeScol: ANNEE_SCOL,
      active: true,
    })),
  );

  console.log('✅ EPV Les Collinettes seedée.');
  console.log(`   école _id : ${ecole._id.toString()}`);
  console.log(`   portail   : /login/${SLUG}`);
  console.log(`   direction : ${ADMIN_EMAIL} / ${ADMIN_PASSWORD}`);
  console.log(`   classes   : ${niveaux.length} (${ANNEE_SCOL})`);

  await mongoose.disconnect();
}

main().catch((e) => {
  console.error('Seed EPV Les Collinettes — échec :', e);
  process.exit(1);
});
