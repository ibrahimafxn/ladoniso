/**
 * Seed ADDITIF et IDEMPOTENT — région DRENA « Bouaké 1 » uniquement.
 *
 * Contrairement à seed-demo-mena.ts (qui VIDE toutes les collections), ce script
 * ne touche QUE la région « Bouaké 1 » et le compte dren-bouake@drena.ci. Il est
 * sûr à lancer sur une base partagée : il ne supprime que son propre périmètre.
 *
 * But : alimenter la console territoriale du DREN avec un jeu réaliste portant
 * 4 anomalies de démonstration (alertes / priorités / recommandations) et
 * 4 IEPP distinctes (drill-down IEPP du Sprint 2).
 *
 * Usage :
 *   cd backend && npx ts-node -r tsconfig-paths/register scripts/seed-bouake1-demo.ts
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose, { Types } from 'mongoose';
import { hash } from 'bcryptjs';
import { requireSeedPassword } from './lib/seed-credentials';

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const REGION = 'Bouaké 1';
const EMAIL_MARKER = '@bke1-demo.ci'; // empreinte des enseignants créés ici
const ANNEE_SCOL = '2025-2026';
const DREN_EMAIL = 'dren-bouake@drena.ci';
// SEC-FIX : mot de passe lu depuis l'environnement (jamais versionné).
const DREN_PASSWORD = requireSeedPassword('DEMO_SEED_PASSWORD');
const BOUAKE_CENTER = { lat: 7.6906, lng: -5.0306 };

if (process.env.NODE_ENV === 'production') {
  console.error(
    '⛔  Refus : NODE_ENV=production. Données fictives interdites.',
  );
  process.exit(1);
}

// ── Schémas (loose, alignés sur seed-demo-mena.ts) ─────────────────────────
const SchoolSchema = new mongoose.Schema(
  {
    nom: String,
    ville: String,
    pays: { type: String, default: 'CI' },
    typeEtablissement: String,
    adminEmail: String,
    statut: { type: String, default: 'active' },
    devise: { type: String, default: 'XOF' },
    telephone: String,
    adresse: String,
    latitude: Number,
    longitude: Number,
    statutGeolocalisation: String,
    sourceGeolocalisation: String,
    typeGestion: String,
    numeroAgrement: String,
    codeIepp: String,
    regionDrena: String,
    adminCompteActif: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'schools' },
);
const SectionSchema = new mongoose.Schema(
  {
    ecoleId: mongoose.Schema.Types.ObjectId,
    nom: String,
    niveau: String,
    enseignantId: mongoose.Schema.Types.ObjectId,
    capacite: Number,
    anneeScol: String,
    active: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'sections' },
);
const EleveSchema = new mongoose.Schema(
  {
    ecoleId: mongoose.Schema.Types.ObjectId,
    sectionId: mongoose.Schema.Types.ObjectId,
    parentIds: { type: Array, default: [] },
    nom: String,
    prenom: String,
    dateNaissance: Date,
    genre: String,
    actif: { type: Boolean, default: true },
    responsablesLegaux: { type: Array, default: [] },
    consentementImage: { type: Object, default: { accord: false } },
  },
  { timestamps: true, collection: 'eleves' },
);
const UserSchema = new mongoose.Schema(
  {
    email: { type: String },
    passwordHash: String,
    roles: [String],
    ecoleId: String,
    nom: String,
    prenom: String,
    mfaSecret: { type: String, default: null },
    telephone: String,
    smsOptIn: { type: Boolean, default: true },
    scopeIepp: { type: String, default: null },
    scopeRegion: { type: String, default: null },
  },
  { timestamps: true, collection: 'users' },
);

const School = mongoose.model('SchoolBke1', SchoolSchema);
const Section = mongoose.model('SectionBke1', SectionSchema);
const Eleve = mongoose.model('EleveBke1', EleveSchema);
const User = mongoose.model('UserBke1', UserSchema);

// ── Référentiels minimaux ──────────────────────────────────────────────────
const IEPP_CODES = [
  'IEPP-BKE1-01',
  'IEPP-BKE1-02',
  'IEPP-BKE1-03',
  'IEPP-BKE1-04',
];
const VILLES = ['Bouaké', 'Sakassou', 'Béoumi', 'Botro'];
const PRENOMS_F = [
  'Aïcha',
  'Mariam',
  'Awa',
  'Fatou',
  'Adjoua',
  'Akissi',
  'Rokia',
];
const PRENOMS_M = [
  'Kouadio',
  'Yao',
  'Ibrahim',
  'Konan',
  'Adama',
  'Moussa',
  'Koffi',
];
const NOMS = [
  'Koné',
  'Traoré',
  'Diabaté',
  'Yao',
  'Kouassi',
  'Ouattara',
  'Bamba',
  'Touré',
];

const NIVEAUX: Record<string, string[]> = {
  maternelle: ['PS', 'MS', 'GS'],
  primaire: ['CP1', 'CP2', 'CE1', 'CE2', 'CM1', 'CM2'],
  college: ['6e', '5e', '4e', '3e'],
  lycee: ['2nde', '1ere', 'Tle'],
};

const r = (min: number, max: number) =>
  Math.floor(Math.random() * (max - min + 1)) + min;
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

/** anomalie : 0 sans enseignant · 1 sans GPS · 2 suréffectif · 3 sans élève. */
interface PlanEcole {
  type: string;
  anomalie: 0 | 1 | 2 | 3 | null;
  geoAValider?: boolean; // coords présentes mais statut non validé (≠ sans GPS)
}
const PLAN: PlanEcole[] = [
  { type: 'primaire', anomalie: 0 }, // aucun enseignant
  { type: 'college', anomalie: 1 }, // aucune géoloc (sans GPS)
  { type: 'primaire', anomalie: 2 }, // suréffectif
  { type: 'lycee', anomalie: 3 }, // aucun élève actif
  { type: 'primaire', anomalie: null },
  { type: 'college', anomalie: null, geoAValider: true }, // géoloc à valider
  { type: 'maternelle', anomalie: null },
  { type: 'lycee', anomalie: null },
];

function nomEcole(type: string, ville: string, i: number): string {
  const prefixe =
    type === 'lycee'
      ? 'Lycée Moderne'
      : type === 'college'
        ? 'Collège Moderne'
        : type === 'maternelle'
          ? 'École Maternelle'
          : 'EPP';
  return `${prefixe} ${ville} ${i + 1}`;
}

function dateNaissance(niveau: string): Date {
  const ageBase: Record<string, number> = {
    PS: 4,
    MS: 5,
    GS: 6,
    CP1: 7,
    CP2: 8,
    CE1: 9,
    CE2: 10,
    CM1: 11,
    CM2: 12,
    '6e': 13,
    '5e': 14,
    '4e': 15,
    '3e': 16,
    '2nde': 17,
    '1ere': 18,
    Tle: 19,
  };
  const age = ageBase[niveau] ?? 10;
  return new Date(2026 - age, r(0, 11), r(1, 28));
}

async function main(): Promise<void> {
  const hostLog = MONGO_URI.replace(/\/\/[^@/]+@/, '//***@').replace(
    /\?.*$/,
    '',
  );
  console.log(`▸ Connexion : ${hostLog}`);
  await mongoose.connect(MONGO_URI);

  // 1) Nettoyage ciblé du périmètre « Bouaké 1 » (idempotence, sans toucher au reste)
  const anciennes = await School.find({ regionDrena: REGION })
    .select('_id')
    .lean();
  const anciensIds = anciennes.map((s) => s._id);
  if (anciensIds.length) {
    await Section.deleteMany({ ecoleId: { $in: anciensIds } });
    await Eleve.deleteMany({ ecoleId: { $in: anciensIds } });
  }
  await User.deleteMany({
    email: new RegExp(`${EMAIL_MARKER.replace('.', '\\.')}$`),
  });
  await School.deleteMany({ regionDrena: REGION });
  console.log(
    `▸ Nettoyage : ${anciensIds.length} ancienne(s) école(s) « ${REGION} » retirée(s).`,
  );

  const pwd = await hash(DREN_PASSWORD, 10);
  const compteur = { ecoles: 0, sections: 0, enseignants: 0, eleves: 0 };

  for (let e = 0; e < PLAN.length; e++) {
    const { type, anomalie, geoAValider } = PLAN[e];
    const ville = VILLES[e % VILLES.length];
    const codeIepp = IEPP_CODES[e % IEPP_CODES.length]; // round-robin → 4 IEPP
    const ecoleId = new Types.ObjectId();

    const geo =
      anomalie === 1
        ? {
            latitude: null,
            longitude: null,
            statutGeolocalisation: 'non_renseignee',
            sourceGeolocalisation: null,
          }
        : {
            latitude: Number(
              (BOUAKE_CENTER.lat + (Math.random() - 0.5) * 0.18).toFixed(6),
            ),
            longitude: Number(
              (BOUAKE_CENTER.lng + (Math.random() - 0.5) * 0.18).toFixed(6),
            ),
            statutGeolocalisation: geoAValider ? 'a_verifier' : 'validee',
            sourceGeolocalisation: 'seed_bouake1_demo',
          };

    await School.create({
      _id: ecoleId,
      nom: nomEcole(type, ville, e),
      ville,
      pays: 'CI',
      typeEtablissement: type,
      adminEmail: `admin.bke1.${e}${EMAIL_MARKER}`,
      statut: 'active',
      telephone: `+225 ${r(10, 99)} ${r(100, 999)} ${r(100, 999)}`,
      adresse: `Quartier Centre, ${ville}`,
      ...geo,
      typeGestion: pick(['public', 'prive_laic', 'prive_catholique']),
      numeroAgrement: `AG-2023-${String(r(1, 9999)).padStart(4, '0')}`,
      codeIepp,
      regionDrena: REGION,
      adminCompteActif: true,
    });
    compteur.ecoles++;

    // Sections
    const sections: Array<{ _id: Types.ObjectId; niveau: string }> = [];
    for (const niveau of NIVEAUX[type]) {
      const nbCl = r(1, 2);
      for (let c = 0; c < nbCl; c++) {
        const sectionId = new Types.ObjectId();
        sections.push({ _id: sectionId, niveau });
        await Section.create({
          _id: sectionId,
          ecoleId,
          nom: `${niveau}-${String.fromCharCode(65 + c)}`,
          niveau,
          capacite: r(30, 45),
          anneeScol: ANNEE_SCOL,
          active: true,
        });
        compteur.sections++;
      }
    }

    // Enseignants — 0 si anomalie 0, 1 si suréffectif (anomalie 2), sinon ~1/section
    const nbEns =
      anomalie === 0 ? 0 : anomalie === 2 ? 1 : sections.length + r(1, 2);
    const ensIds: Types.ObjectId[] = [];
    for (let i = 0; i < nbEns; i++) {
      const ensId = new Types.ObjectId();
      ensIds.push(ensId);
      await User.create({
        _id: ensId,
        email: `ens.bke1.${e}.${i}${EMAIL_MARKER}`,
        passwordHash: pwd,
        roles: ['ENSEIGNANT'],
        ecoleId: ecoleId.toString(),
        prenom: pick([...PRENOMS_F, ...PRENOMS_M]),
        nom: pick(NOMS),
        smsOptIn: false,
        scopeIepp: null,
        scopeRegion: null,
      });
      compteur.enseignants++;
    }
    if (ensIds.length) {
      for (let i = 0; i < sections.length; i++) {
        await Section.updateOne(
          { _id: sections[i]._id },
          { $set: { enseignantId: ensIds[i % ensIds.length] } },
        );
      }
    }

    // Élèves — aucun si anomalie 3
    for (const section of anomalie === 3 ? [] : sections) {
      const effectif = r(24, 36);
      const batch = Array.from({ length: effectif }, () => {
        const fille = Math.random() < 0.49;
        return {
          _id: new Types.ObjectId(),
          ecoleId,
          sectionId: section._id,
          parentIds: [],
          nom: pick(NOMS),
          prenom: fille ? pick(PRENOMS_F) : pick(PRENOMS_M),
          dateNaissance: dateNaissance(section.niveau),
          genre: fille ? 'Fille' : 'Garçon',
          actif: true,
        };
      });
      await Eleve.insertMany(batch);
      compteur.eleves += batch.length;
    }
  }

  // 2) Compte DREN repointé sur « Bouaké 1 »
  await User.updateOne(
    { email: DREN_EMAIL, ecoleId: null },
    {
      $set: {
        email: DREN_EMAIL,
        passwordHash: pwd,
        roles: ['SUPERVISEUR_DRENA'],
        ecoleId: 'drena-bouake-1',
        prenom: 'Direction',
        nom: 'Régionale',
        scopeRegion: REGION,
        scopeIepp: null,
        smsOptIn: false,
        mfaSecret: null,
      },
    },
    { upsert: true },
  );

  console.log('✅  Seed « Bouaké 1 » terminé :', JSON.stringify(compteur));
  console.log(
    `   IEPP distinctes : ${IEPP_CODES.length} · anomalies : sans-enseignant, sans-GPS, suréffectif, sans-élève`,
  );
  console.log(
    `   Compte : ${DREN_EMAIL} / défini via DEMO_SEED_PASSWORD → scopeRegion « ${REGION} »`,
  );
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('❌  Échec seed Bouaké 1 :', err);
  await mongoose.disconnect();
  process.exit(1);
});
