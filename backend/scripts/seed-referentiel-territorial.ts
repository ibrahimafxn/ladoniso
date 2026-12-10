/**
 * Seed du référentiel territorial — DRENA et IEPP de Côte d'Ivoire.
 *
 * Usage :
 *   npx ts-node -r tsconfig-paths/register scripts/seed-referentiel-territorial.ts
 *
 * Idempotent : les DRENA/IEPP existants (par code) sont mis à jour,
 * les manquants créés. Aucune suppression. Refuse NODE_ENV=production.
 *
 * Les codes IEPP sont des codes internes Donisô générés depuis les libellés
 * DELC : le libellé, le rattachement DRENA et l'email restent tracés.
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose from 'mongoose';
import { DRENA_OFFICIELLES } from './data/drena-officielles';
import { IEPP_DELC_SOURCE, IEPP_OFFICIELLES_DELC } from './data/iepp-officielles-delc';

if (process.env.NODE_ENV === 'production') {
  console.error('⛔  Refus d\'exécution : NODE_ENV=production.');
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';

function mongoUriPourLogs(uri: string): string {
  return uri
    .replace(/\/\/([^@/]+)@/, '//***@')
    .replace(/\?.*$/, '?…');
}

const DrenaSchema = new mongoose.Schema({
  code: { type: String, unique: true }, nom: String, villeSiege: String,
  territoireAdministratif: String,
  actif: { type: Boolean, default: true },
}, { timestamps: true, collection: 'drena' });

const IeppSchema = new mongoose.Schema({
  code: { type: String, unique: true }, nom: String,
  drenaId: mongoose.Schema.Types.ObjectId,
  email: String,
  source: String,
  sourceUrl: String,
  sourcePage: Number,
  sourceRow: Number,
  niveauValidation: String,
  sourceDuplicateIndex: Number,
  actif: { type: Boolean, default: true },
}, { timestamps: true, collection: 'iepp' });

const Drena = mongoose.model('SeedDrena', DrenaSchema);
const Iepp  = mongoose.model('SeedIepp',  IeppSchema);

/**
 * Les 41 DRENA officielles et leur rattachement géographique.
 * Les IEPP proviennent de l'annuaire public DELC.
 */
const REFERENTIEL = DRENA_OFFICIELLES;

const ANCIENS_CODES_IEPP_DEMO = [
  'IEPP-ABJ-01-A', 'IEPP-ABJ-01-B', 'IEPP-ABJ-02-A', 'IEPP-ABJ-02-B',
  'IEPP-ABJ-03-A', 'IEPP-ABJ-04-A', 'IEPP-BDK-01', 'IEPP-BKE-01',
  'IEPP-BKE-02', 'IEPP-DLA-01', 'IEPP-GGN-01', 'IEPP-KOR-01',
  'IEPP-MAN-01', 'IEPP-SP-01', 'IEPP-YKR-01',
];

function verifierReferentiel(): void {
  if (REFERENTIEL.length !== DRENA_OFFICIELLES.length) {
    throw new Error(`Référentiel territorial incomplet : ${REFERENTIEL.length}/${DRENA_OFFICIELLES.length} DRENA.`);
  }

  for (const officielle of DRENA_OFFICIELLES) {
    const locale = REFERENTIEL.find((drena) => drena.code === officielle.code);
    if (
      !locale
      || locale.nom !== officielle.nom
      || locale.villeSiege !== officielle.villeSiege
      || locale.territoireAdministratif !== officielle.territoireAdministratif
    ) {
      throw new Error(`DRENA incohérente dans le référentiel territorial : ${officielle.code}.`);
    }
  }

  if (IEPP_OFFICIELLES_DELC.length !== IEPP_DELC_SOURCE.lignesPublieesExtraites) {
    throw new Error(`Référentiel IEPP DELC incomplet : ${IEPP_OFFICIELLES_DELC.length}/${IEPP_DELC_SOURCE.lignesPublieesExtraites}.`);
  }

  const codesDrena = new Set(DRENA_OFFICIELLES.map((drena) => drena.code));
  for (const iepp of IEPP_OFFICIELLES_DELC) {
    if (!codesDrena.has(iepp.drenaCode)) {
      throw new Error(`IEPP non rattachée à une DRENA Donisô : ${iepp.code} (${iepp.drenaCode}).`);
    }
  }
}

async function seed(): Promise<void> {
  verifierReferentiel();
  await mongoose.connect(MONGO_URI);
  console.log(`Connecté à ${mongoUriPourLogs(MONGO_URI)}`);

  let nbDrena = 0;
  let nbIepp = 0;
  const drenaCodeToId = new Map<string, mongoose.Types.ObjectId>();

  for (const d of REFERENTIEL) {
    const drena = await Drena.findOneAndUpdate(
      { code: d.code },
      { $set: {
        nom: d.nom,
        villeSiege: d.villeSiege,
        territoireAdministratif: d.territoireAdministratif,
        actif: true,
      } },
      { upsert: true, returnDocument: 'after' },
    );
    drenaCodeToId.set(d.code, drena!._id);
    nbDrena++;
  }

  for (const i of IEPP_OFFICIELLES_DELC) {
    const drenaId = drenaCodeToId.get(i.drenaCode);
    if (!drenaId) throw new Error(`DRENA absente pour l'IEPP ${i.code} (${i.drenaCode}).`);

    await Iepp.findOneAndUpdate(
      { code: i.code },
      { $set: {
        nom: i.nom,
        drenaId,
        email: i.email,
        source: i.source,
        sourceUrl: i.sourceUrl,
        sourcePage: i.sourcePage,
        sourceRow: i.sourceRow,
        niveauValidation: i.niveauValidation,
        sourceDuplicateIndex: i.sourceDuplicateIndex,
        actif: true,
      } },
      { upsert: true, returnDocument: 'after' },
    );
    nbIepp++;
  }

  // Ancienne entrée de démonstration fusionnant Bouaké 1 et Bouaké 2.
  await Drena.updateOne({ code: 'DRENA-BKE' }, { $set: { actif: false } });
  await Iepp.updateMany(
    { code: { $in: ANCIENS_CODES_IEPP_DEMO } },
    { $set: { actif: false, niveauValidation: 'demo_desactive' } },
  );

  console.log('\n════════════════════════════════════════════════════════');
  console.log('✅  Référentiel territorial seedé');
  console.log('════════════════════════════════════════════════════════');
  console.log(`   DRENA : ${nbDrena}`);
  console.log(`   IEPP  : ${nbIepp}`);
  console.log(`   Source IEPP : ${IEPP_DELC_SOURCE.organisme} — ${IEPP_DELC_SOURCE.lignesPublieesExtraites} lignes extraites / total annoncé ${IEPP_DELC_SOURCE.totalAnnonce}`);

  await mongoose.disconnect();
}

seed().catch((err) => { console.error('❌  Seed échoué :', err); process.exit(1); });
