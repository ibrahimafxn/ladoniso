#!/usr/bin/env node
/* eslint-disable no-console */
/**
 * Crée (idempotent) les 13 classes RÉELLES de Ladonisô pour l'année active
 * 2025-2026, telles que déclarées par la directrice (effectifs 2025-2026) :
 * NIDO, TPS1, TPS2, PS1, PS2, MS1, MS2, GS1, GS2, CP, CE1, CE2, CM1, CM2.
 *
 * Contrairement à SECTIONS_CANONIQUES de seed-ladoniso-2026-2027.cjs (qui
 * suppose « prescolaire uniquement »), la réalité 2025-2026 inclut un vrai
 * primaire (CP→CM2) et des classes dédoublées par niveau (TPS1/TPS2,
 * PS1/PS2, MS1/MS2, GS1/GS2) — deux salles physiques par niveau.
 *
 * $setOnInsert uniquement : une classe déjà présente n'est jamais modifiée.
 * Ne supprime rien. Aucune donnée d'élève ici (voir eleves-import.xlsx,
 * hors dépôt, à téléverser via Élèves > Importer).
 *
 * Usage : node backend/scripts/seed-ladoniso-sections-2025-2026.cjs
 */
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
    return line.slice(line.indexOf('=') + 1).trim().replace(/^['"]|['"]$/g, '');
  }
  return null;
}

const MONGO_URI = process.env.MONGO_URI || readEnvValue('MONGO_URI');
if (!MONGO_URI) {
  console.error('MONGO_URI manquant.');
  process.exit(1);
}

const ANNEE_SCOL = '2025-2026';

const SECTIONS_REELLES_2025_2026 = [
  { nom: 'NIDO', niveau: 'NIDO', capacite: 12 },
  { nom: 'TPS1', niveau: 'TPS', capacite: 20 },
  { nom: 'TPS2', niveau: 'TPS', capacite: 20 },
  { nom: 'PS1', niveau: 'PS', capacite: 20 },
  { nom: 'PS2', niveau: 'PS', capacite: 20 },
  { nom: 'MS1', niveau: 'MS', capacite: 20 },
  { nom: 'MS2', niveau: 'MS', capacite: 20 },
  { nom: 'GS1', niveau: 'GS', capacite: 20 },
  { nom: 'GS2', niveau: 'GS', capacite: 20 },
  { nom: 'CP', niveau: 'CP', capacite: 28 },
  { nom: 'CE1', niveau: 'CE1', capacite: 30 },
  { nom: 'CE2', niveau: 'CE2', capacite: 30 },
  { nom: 'CM1', niveau: 'CM1', capacite: 30 },
  { nom: 'CM2', niveau: 'CM2', capacite: 30 },
];

const schoolSchema = new mongoose.Schema({}, { collection: 'schools', strict: false });
const sectionSchema = new mongoose.Schema({}, { collection: 'sections', strict: false });

async function main() {
  await mongoose.connect(MONGO_URI);
  const School = mongoose.model('SchoolSeed20252026', schoolSchema);
  const Section = mongoose.model('SectionSeed20252026', sectionSchema);

  const school = await School.findOne({
    $or: [
      { slug: 'ladoniso' },
      { slug: 'ladoniso-bamako' },
      { nom: /ladoni\s*-?\s*s[oô]/i },
      { adminEmail: /ladoniso/i },
    ],
  }).lean();
  if (!school) throw new Error('École Ladonisô introuvable.');

  if ((school.anneeScolaireActive || '') !== ANNEE_SCOL) {
    console.log(
      `⚠ anneeScolaireActive en base = « ${school.anneeScolaireActive} », différent de ${ANNEE_SCOL} — ` +
        'les sections sont tout de même créées pour cette année, mais vérifiez la config si inattendu.',
    );
  }

  let creees = 0;
  let existantes = 0;
  for (const section of SECTIONS_REELLES_2025_2026) {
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
    if (res.upsertedCount > 0) creees++;
    else existantes++;
  }

  console.log(
    `Année ${ANNEE_SCOL} — ${school.nom} (${school._id}). ` +
      `Classes créées: ${creees}, déjà existantes: ${existantes} / ${SECTIONS_REELLES_2025_2026.length} attendues.`,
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
