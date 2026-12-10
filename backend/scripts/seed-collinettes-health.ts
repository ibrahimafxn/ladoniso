/**
 * Normalise les fiches santé de démonstration d'EPV Les Collinettes.
 *
 * Garantit exactement 25 élèves actifs avec une allergie déclarée. Le script
 * est idempotent et strictement limité à l'identifiant stable de l'école.
 *
 * Usage :
 *   npm run seed:collinettes-health
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import * as crypto from 'crypto';
import mongoose, { Types } from 'mongoose';

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const ECOLE_ID = new Types.ObjectId('6a484582a1ff489a698f1e1b');
const ALLERGY_COUNT = 25;
const SOURCE_DEMO = 'collinettes-health-demo-2025-2026';

if (process.env.NODE_ENV === 'production') {
  console.error('Refus d’exécution : NODE_ENV=production.');
  process.exit(1);
}

const Eleve = mongoose.model(
  'CollinettesHealthEleve',
  new mongoose.Schema({}, { collection: 'eleves', strict: false }),
);

const ALLERGY_SCENARIOS = [
  {
    allergies: 'Arachides et fruits à coque.',
    pathologies: 'Allergie alimentaire documentée.',
    traitements: 'Trousse PAI disponible à la direction.',
  },
  {
    allergies: 'Lait et produits laitiers.',
    pathologies: 'Intolérance sévère signalée par la famille.',
    traitements: 'Éviction alimentaire et surveillance pendant les repas.',
  },
  {
    allergies: 'Poussière et pollen.',
    pathologies: 'Rhinite allergique saisonnière.',
    traitements: 'Prévenir la famille si les symptômes persistent.',
  },
  {
    allergies: 'Pénicilline.',
    pathologies: 'Allergie médicamenteuse déclarée.',
    traitements: 'Ne pas administrer sans validation médicale.',
  },
];

function encrypt(value: string): string {
  const rawKey = process.env.ENCRYPTION_KEY;
  if (!rawKey || !/^[0-9a-fA-F]{64}$/.test(rawKey)) {
    throw new Error('ENCRYPTION_KEY invalide ou absente.');
  }

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(
    'aes-256-gcm',
    Buffer.from(rawKey, 'hex'),
    iv,
    { authTagLength: 16 },
  );
  const encrypted = Buffer.concat([
    cipher.update(value, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    iv.toString('hex'),
    tag.toString('hex'),
    encrypted.toString('hex'),
  ].join(':');
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);

  const students = await Eleve.find({ ecoleId: ECOLE_ID, actif: true })
    .select('_id')
    .sort({ sectionId: 1, nom: 1, prenom: 1, _id: 1 })
    .lean<Array<{ _id: Types.ObjectId }>>()
    .exec();

  if (students.length < ALLERGY_COUNT) {
    throw new Error(
      `Effectif insuffisant : ${students.length} élève(s), ${ALLERGY_COUNT} requis.`,
    );
  }

  const now = new Date();
  const operations = students.map((student, index) => {
    if (index >= ALLERGY_COUNT) {
      return {
        updateOne: {
          filter: { _id: student._id, ecoleId: ECOLE_ID },
          update: { $set: { sante: null } },
        },
      };
    }

    const scenario = ALLERGY_SCENARIOS[index % ALLERGY_SCENARIOS.length];
    return {
      updateOne: {
        filter: { _id: student._id, ecoleId: ECOLE_ID },
        update: {
          $set: {
            sante: {
              allergies: encrypt(scenario.allergies),
              pathologies: encrypt(scenario.pathologies),
              traitements: encrypt(scenario.traitements),
              medecinContact: encrypt(
                'Centre médical de Cocody Angré — contact famille dans le PAI.',
              ),
              updatedAt: now,
              sourceDemo: SOURCE_DEMO,
            },
          },
        },
      },
    };
  });

  const result = await Eleve.bulkWrite(operations);
  console.log('Santé EPV Les Collinettes normalisée.');
  console.log(`Élèves actifs : ${students.length}`);
  console.log(`Allergies déclarées : ${ALLERGY_COUNT}`);
  console.log(`Fiches modifiées : ${result.modifiedCount}`);

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(
    'Normalisation santé échouée :',
    error instanceof Error ? error.message : error,
  );
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});
