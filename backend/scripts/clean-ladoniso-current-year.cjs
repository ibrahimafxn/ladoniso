#!/usr/bin/env node
/* eslint-disable no-console */
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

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
    return line
      .slice(line.indexOf('=') + 1)
      .trim()
      .replace(/^['"]|['"]$/g, '');
  }
  return null;
}

const APPLY = process.argv.includes('--apply');
const CURRENT_YEAR = '2026-2027';
const PREVIOUS_YEAR = '2025-2026';
const PREVIOUS_START = new Date('2025-09-01T00:00:00.000Z');
const CURRENT_START = new Date('2026-09-01T00:00:00.000Z');
const PREVIOUS_START_TEXT = '2025-09-01';
const CURRENT_START_TEXT = '2026-09-01';

const MONGO_URI = process.env.MONGO_URI || readEnvValue('MONGO_URI');
if (!MONGO_URI) {
  console.error('MONGO_URI manquant.');
  process.exit(1);
}

const allowedSections = [
  { nom: 'NIDO', niveau: 'NIDO', capacite: 12 },
  { nom: 'NIDO+', niveau: 'NIDO+', capacite: 14 },
  { nom: 'TPS', niveau: 'TPS', capacite: 18 },
  { nom: 'Petite Section', niveau: 'PS', capacite: 24 },
  { nom: 'Moyenne Section', niveau: 'MS', capacite: 24 },
  { nom: 'Grande Section', niveau: 'GS', capacite: 24 },
  { nom: 'CP', niveau: 'CP', capacite: 28 },
  { nom: 'CE1', niveau: 'CE1', capacite: 30 },
  { nom: 'CE2', niveau: 'CE2', capacite: 30 },
  { nom: 'CM1', niveau: 'CM1', capacite: 30 },
  { nom: 'CM2', niveau: 'CM2', capacite: 30 },
];

const looseSchema = new mongoose.Schema(
  {},
  { strict: false, collection: 'placeholder' },
);

function model(name, collection) {
  return mongoose.models[name] ?? mongoose.model(name, looseSchema, collection);
}

function schoolYearConfig(code, statut) {
  const [start, end] = code.split('-').map(Number);
  return {
    code,
    statut,
    dateDebut: `${start}-09-01`,
    dateFin: `${end}-07-31`,
    verrouillee: statut === 'cloturee' || statut === 'archivee',
    periodes: [
      {
        code: 'T1',
        libelle: 'Trimestre 1',
        dateDebut: `${start}-09-01`,
        dateFin: `${start}-12-31`,
      },
      {
        code: 'T2',
        libelle: 'Trimestre 2',
        dateDebut: `${end}-01-01`,
        dateFin: `${end}-03-31`,
      },
      {
        code: 'T3',
        libelle: 'Trimestre 3',
        dateDebut: `${end}-04-01`,
        dateFin: `${end}-07-31`,
      },
    ],
  };
}

function normalizeSchoolYears(existing = []) {
  const byCode = new Map(existing.map((item) => [item.code, item]));
  byCode.set(PREVIOUS_YEAR, {
    ...schoolYearConfig(PREVIOUS_YEAR, 'archivee'),
    ...(byCode.get(PREVIOUS_YEAR) ?? {}),
    statut: 'archivee',
    verrouillee: true,
  });
  byCode.set(CURRENT_YEAR, {
    ...schoolYearConfig(CURRENT_YEAR, 'active'),
    ...(byCode.get(CURRENT_YEAR) ?? {}),
    statut: 'active',
    verrouillee: false,
  });
  for (const item of byCode.values()) {
    if (item.code !== CURRENT_YEAR && item.statut === 'active') {
      item.statut = item.code === PREVIOUS_YEAR ? 'archivee' : 'preparation';
      item.verrouillee = item.statut === 'archivee' || item.statut === 'cloturee';
    }
  }
  return [...byCode.values()].sort((a, b) => b.code.localeCompare(a.code));
}

async function findDocs(collection, filter) {
  return mongoose.connection.db.collection(collection).find(filter).toArray();
}

async function count(collection, filter) {
  return mongoose.connection.db.collection(collection).countDocuments(filter);
}

async function deleteMany(collection, filter, backup, label) {
  const docs = await findDocs(collection, filter);
  backup[label] = docs;
  if (!APPLY) return { collection, label, matched: docs.length, deleted: 0 };
  const result = await mongoose.connection.db.collection(collection).deleteMany(filter);
  return { collection, label, matched: docs.length, deleted: result.deletedCount };
}

async function main() {
  await mongoose.connect(MONGO_URI);

  const School = model('CleanLadonisoSchool', 'schools');
  const Section = model('CleanLadonisoSection', 'sections');
  const Eleve = model('CleanLadonisoEleve', 'eleves');

  const school = await School.findOne({
    $or: [
      { slug: 'ladoniso-bamako' },
      { nom: /ladoni\s*-?\s*s[oô]/i },
      { adminEmail: /ladoniso/i },
    ],
  }).lean();

  if (!school) throw new Error('École Ladonisô introuvable.');
  const ecoleId = school._id;
  const allowedNames = allowedSections.map((section) => section.nom);
  const backup = {
    generatedAt: new Date().toISOString(),
    mode: APPLY ? 'apply' : 'dry-run',
    school,
    collections: {},
  };

  const currentSectionsBefore = await Section.find({
    ecoleId,
    anneeScol: CURRENT_YEAR,
  }).lean();
  const previousSections = await Section.find({
    ecoleId,
    anneeScol: PREVIOUS_YEAR,
  }).lean();
  const currentSectionsToDelete = currentSectionsBefore.filter(
    (section) => !allowedNames.includes(section.nom),
  );
  const removedSectionIds = [
    ...previousSections.map((section) => section._id),
    ...currentSectionsToDelete.map((section) => section._id),
  ];

  backup.collections.sectionsPrevious = previousSections;
  backup.collections.sectionsCurrentHorsFiche = currentSectionsToDelete;

  if (APPLY) {
    const anneesScolaires = normalizeSchoolYears(school.anneesScolaires ?? []);
    await School.updateOne(
      { _id: ecoleId },
      {
        $set: {
          anneeScolaireActive: CURRENT_YEAR,
          anneesScolaires,
          updatedAt: new Date(),
        },
      },
    );

    for (const section of allowedSections) {
      await Section.updateOne(
        { ecoleId, anneeScol: CURRENT_YEAR, nom: section.nom },
        {
          $set: {
            niveau: section.niveau,
            capacite: section.capacite,
            active: true,
            updatedAt: new Date(),
          },
          $setOnInsert: {
            ecoleId,
            anneeScol: CURRENT_YEAR,
            nom: section.nom,
            enseignantId: null,
            createdAt: new Date(),
          },
        },
        { upsert: true },
      );
    }
  }

  const currentSectionsAfter = APPLY
    ? await Section.find({ ecoleId, anneeScol: CURRENT_YEAR }).lean()
    : currentSectionsBefore;
  const keptCurrentSectionIds = currentSectionsAfter
    .filter((section) => allowedNames.includes(section.nom))
    .map((section) => section._id);

  const activeStudentsToArchive = await Eleve.find({
    ecoleId,
    actif: true,
    $or: [
      { sectionId: { $exists: false } },
      { sectionId: null },
      { sectionId: { $nin: keptCurrentSectionIds } },
    ],
  }).lean();
  backup.collections.elevesArchives = activeStudentsToArchive;
  const archivedStudentIds = activeStudentsToArchive.map((eleve) => eleve._id);

  if (APPLY) {
    await Section.deleteMany({
      ecoleId,
      $or: [
        { anneeScol: PREVIOUS_YEAR },
        { anneeScol: CURRENT_YEAR, nom: { $nin: allowedNames } },
      ],
    });
    await Eleve.updateMany(
      { _id: { $in: archivedStudentIds } },
      {
        $set: { actif: false, updatedAt: new Date() },
        $unset: { sectionId: '' },
      },
    );
  }

  const deletionResults = [];
  const c = backup.collections;
  deletionResults.push(
    await deleteMany(
      'evaluations',
      {
        ecoleId,
        $or: [
          { anneeScol: PREVIOUS_YEAR },
          { sectionId: { $in: removedSectionIds } },
          { eleveId: { $in: archivedStudentIds } },
        ],
      },
      c,
      'evaluations',
    ),
  );
  deletionResults.push(
    await deleteMany('frais', { ecoleId, anneeScol: PREVIOUS_YEAR }, c, 'frais'),
  );
  deletionResults.push(
    await deleteMany(
      'reinscriptions',
      { ecoleId, anneeScol: PREVIOUS_YEAR },
      c,
      'reinscriptionsPrevious',
    ),
  );
  deletionResults.push(
    await deleteMany(
      'presences',
      { ecoleId, date: { $gte: PREVIOUS_START, $lt: CURRENT_START } },
      c,
      'presences',
    ),
  );
  deletionResults.push(
    await deleteMany(
      'pointages',
      { ecoleId, date: { $gte: PREVIOUS_START_TEXT, $lt: CURRENT_START_TEXT } },
      c,
      'pointages',
    ),
  );
  deletionResults.push(
    await deleteMany(
      'vie_quotidienne',
      { ecoleId, date: { $gte: PREVIOUS_START_TEXT, $lt: CURRENT_START_TEXT } },
      c,
      'vieQuotidienne',
    ),
  );
  deletionResults.push(
    await deleteMany(
      'evenements',
      { ecoleId, dateDebut: { $gte: PREVIOUS_START, $lt: CURRENT_START } },
      c,
      'evenements',
    ),
  );
  deletionResults.push(
    await deleteMany(
      'posts_du_jour',
      {
        ecoleId,
        $or: [
          { date: { $gte: PREVIOUS_START_TEXT, $lt: CURRENT_START_TEXT } },
          { sectionId: { $in: removedSectionIds } },
        ],
      },
      c,
      'postsDuJour',
    ),
  );
  deletionResults.push(
    await deleteMany(
      'acquis',
      {
        ecoleId,
        $or: [
          { eleveId: { $in: archivedStudentIds } },
          { periode: { $in: ['2025-S1', '2025-S2', '2025-T1', '2025-T2', '2025-T3', '2026-S1'] } },
        ],
      },
      c,
      'acquis',
    ),
  );
  deletionResults.push(
    await deleteMany(
      'appreciations',
      {
        ecoleId,
        $or: [
          { eleveId: { $in: archivedStudentIds } },
          { periode: { $in: ['2025-S1', '2025-S2', '2025-T1', '2025-T2', '2025-T3', '2026-S1'] } },
        ],
      },
      c,
      'appreciations',
    ),
  );
  deletionResults.push(
    await deleteMany(
      'observations',
      {
        ecoleId,
        $or: [
          { eleveId: { $in: archivedStudentIds } },
          { periode: { $in: ['2025-S1', '2025-S2', '2025-T1', '2025-T2', '2025-T3', '2026-S1'] } },
        ],
      },
      c,
      'observations',
    ),
  );

  const backupPath = path.resolve(
    __dirname,
    '../backups',
    `ladoniso-clean-${new Date().toISOString().replace(/[:.]/g, '-')}.json`,
  );
  if (APPLY) {
    fs.mkdirSync(path.dirname(backupPath), { recursive: true });
    fs.writeFileSync(backupPath, JSON.stringify(backup, null, 2));
  }

  const finalCounts = {
    sectionsCourantesConservees: await count('sections', {
      ecoleId,
      anneeScol: CURRENT_YEAR,
      nom: { $in: allowedNames },
    }),
    sectionsHorsFicheCourantes: await count('sections', {
      ecoleId,
      anneeScol: CURRENT_YEAR,
      nom: { $nin: allowedNames },
    }),
    sectionsAnneePrecedente: await count('sections', {
      ecoleId,
      anneeScol: PREVIOUS_YEAR,
    }),
    elevesActifs: await count('eleves', { ecoleId, actif: true }),
    elevesArchivesParScript: activeStudentsToArchive.length,
  };

  console.log(
    JSON.stringify(
      {
        mode: APPLY ? 'apply' : 'dry-run',
        ecole: { id: ecoleId.toString(), nom: school.nom, slug: school.slug },
        anneeCourante: CURRENT_YEAR,
        anneeSupprimee: PREVIOUS_YEAR,
        classesFiche: allowedSections.map((section) => section.nom),
        sections: {
          anciennesASupprimer: previousSections.length,
          courantesHorsFicheASupprimer: currentSectionsToDelete.length,
          courantesFicheAvant: currentSectionsBefore.filter((section) =>
            allowedNames.includes(section.nom),
          ).length,
        },
        eleves: {
          actifsAArchiver: activeStudentsToArchive.length,
        },
        suppressions: deletionResults,
        finalCounts,
        backupPath: APPLY ? backupPath : null,
      },
      null,
      2,
    ),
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
