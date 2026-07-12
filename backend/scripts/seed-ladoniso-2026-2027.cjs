#!/usr/bin/env node
/* eslint-disable no-console */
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
    return line
      .slice(line.indexOf('=') + 1)
      .trim()
      .replace(/^['"]|['"]$/g, '');
  }
  return null;
}

const MONGO_URI = process.env.MONGO_URI || readEnvValue('MONGO_URI');
if (!MONGO_URI) {
  console.error('MONGO_URI manquant.');
  process.exit(1);
}

const ANNEE_SCOL = '2026-2027';
const sections = [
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

const schoolSchema = new mongoose.Schema(
  {},
  { collection: 'schools', strict: false },
);
const sectionSchema = new mongoose.Schema(
  {},
  { collection: 'sections', strict: false },
);

async function main() {
  await mongoose.connect(MONGO_URI);
  const School = mongoose.model('SchoolSeed20262027', schoolSchema);
  const Section = mongoose.model('SectionSeed20262027', sectionSchema);

  const school = await School.findOne({
    $or: [
      { slug: 'ladoniso-bamako' },
      { nom: /ladoni\s*-?\s*s[oô]/i },
      { adminEmail: /ladoniso/i },
    ],
  }).lean();

  if (!school) {
    throw new Error('École Ladonisô introuvable.');
  }

  // Fiche établissement : Ladonisô est implantée à Bamako (Mali). Le schéma
  // School a `pays: 'CI'` par défaut ; on corrige ici de façon idempotente.
  // Ce champ pilote notamment l'en-tête officiel des bulletins (République
  // du Mali) et le masquage des volets MENA-CI (STATMEN, conformité).
  const fichePays = {};
  if ((school.pays || '').toUpperCase() !== 'ML') fichePays.pays = 'ML';
  if (!school.ville) fichePays.ville = 'Bamako';
  if (Object.keys(fichePays).length > 0) {
    await School.updateOne(
      { _id: school._id },
      { $set: { ...fichePays, updatedAt: new Date() } },
    );
    console.log(
      `Fiche école mise à jour: ${JSON.stringify(fichePays)} (avant: pays=${school.pays ?? 'n/a'}, ville=${school.ville ?? 'n/a'}).`,
    );
  } else {
    console.log('Fiche école déjà conforme (pays=ML).');
  }

  let created = 0;
  let existing = 0;
  for (const section of sections) {
    const res = await Section.updateOne(
      { ecoleId: school._id, anneeScol: ANNEE_SCOL, nom: section.nom },
      {
        $setOnInsert: {
          ecoleId: school._id,
          anneeScol: ANNEE_SCOL,
          nom: section.nom,
          niveau: section.niveau,
          capacite: section.capacite,
          active: true,
          enseignantId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      },
      { upsert: true },
    );
    if (res.upsertedCount > 0) created++;
    else existing++;
  }

  console.log(
    `Année ${ANNEE_SCOL} initialisée pour ${school.nom} (${school._id}). Sections créées: ${created}, existantes: ${existing}.`,
  );
}

main()
  .catch((err) => {
    console.error(err.message || err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
