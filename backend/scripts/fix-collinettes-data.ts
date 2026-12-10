/**
 * Correctif de cohérence des données de démonstration — EPV Les Collinettes.
 *
 * Idempotent et strictement scopé à l'école. Corrige les incohérences qui
 * rendaient le tableau de bord alarmant / incomplet :
 *   1. Personnes autorisées au retrait (2 par élève) → efface l'alerte
 *      « X élèves sans personne autorisée » et remet la météo au vert.
 *   2. Présences du jour (session matin, ~93 % présents) → indicateur
 *      « présences aujourd'hui » réaliste.
 *   3. Messages marqués lus → compteur « messages non lus » cohérent avec
 *      la boîte de réception.
 *
 * Usage :
 *   cd backend && npx ts-node -r tsconfig-paths/register scripts/fix-collinettes-data.ts
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose, { Types } from 'mongoose';
import { PRENOMS_F, PRENOMS_M, NOMS } from './lib/noms-ivoiriens';

if (process.env.NODE_ENV === 'production') {
  console.error('⛔ Refus : NODE_ENV=production.');
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const ECOLE_ID = new Types.ObjectId('6a484582a1ff489a698f1e1b');
const DIR_USER_ID = '6a484582a1ff489a698f1e1d';

const RELATIONS = [
  'Mère',
  'Père',
  'Grand-mère',
  'Grand-père',
  'Tante',
  'Oncle',
  'Nourrice',
  'Grande sœur',
];
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const tel = () =>
  '+225 0' + (1 + Math.floor(Math.random() * 8)) + ' ' +
  Array.from({ length: 4 }, () => Math.floor(Math.random() * 90 + 10)).join(' ');

async function main() {
  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db!;
  const today = new Date().toISOString().slice(0, 10);
  const todayObj = new Date(today);

  const eleves = await db
    .collection('eleves')
    .find({ ecoleId: ECOLE_ID, actif: true })
    .toArray();

  // ── 1. Personnes autorisées au retrait ──────────────────────────────────
  let nbAutorises = 0;
  for (const el of eleves) {
    if (Array.isArray(el.personnesAutorisees) && el.personnesAutorisees.length > 0)
      continue;
    const n = 2 + (Math.random() < 0.4 ? 1 : 0); // 2 ou 3
    const personnes = Array.from({ length: n }, () => {
      const f = Math.random() < 0.6;
      return {
        _id: new Types.ObjectId(),
        prenom: pick(f ? PRENOMS_F : PRENOMS_M),
        nom: (el.nom as string) ?? pick(NOMS),
        telephone: tel(),
        lienAvecEnfant: pick(RELATIONS),
        photoMinioPath: null,
      };
    });
    await db
      .collection('eleves')
      .updateOne({ _id: el._id }, { $set: { personnesAutorisees: personnes } });
    nbAutorises++;
  }

  // ── 2. Présences du jour (session matin) ────────────────────────────────
  let nbPresences = 0;
  for (const el of eleves) {
    const r = Math.random();
    const statut = r < 0.9 ? 'present' : r < 0.96 ? 'justifie' : 'absent';
    await db.collection('presences').updateOne(
      { eleveId: el._id, date: todayObj, session: 'matin' },
      {
        $set: { statut, saisiPar: DIR_USER_ID },
        $setOnInsert: { ecoleId: ECOLE_ID, note: null },
      },
      { upsert: true },
    );
    nbPresences++;
  }

  // ── 3. Messages : marquer les anciens comme lus ─────────────────────────
  const res = await db
    .collection('messages')
    .updateMany({ ecoleId: ECOLE_ID, lu: false }, { $set: { lu: true } });

  console.log('✅ Correctif EPV Les Collinettes appliqué');
  console.log(`   personnes autorisées ajoutées : ${nbAutorises} élève(s)`);
  console.log(`   présences du jour (${today})  : ${nbPresences}`);
  console.log(`   messages marqués lus          : ${res.modifiedCount}`);

  await mongoose.disconnect();
}

main().catch((e) => {
  console.error('Correctif — échec :', e);
  process.exit(1);
});
