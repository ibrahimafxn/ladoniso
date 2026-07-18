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

/**
 * Structure de classes canonique Ladonisô (établissement `prescolaire` :
 * crèche + maternelle UNIQUEMENT — la fiche de réinscription de l'école ne
 * propose que ces classes, l'école n'affiche pas de classes qu'elle n'a
 * pas). Ces classes doivent exister pour l'année active afin d'être
 * proposées dans les écrans (bulletins, inscriptions, sorties) ; les
 * ÉLÈVES, eux, n'y entrent que par la validation d'une réinscription.
 */
const SECTIONS_CANONIQUES = [
  { nom: 'NIDO', niveau: 'NIDO', capacite: 12 },
  { nom: 'NIDO+', niveau: 'NIDO+', capacite: 14 },
  { nom: 'TPS', niveau: 'TPS', capacite: 18 },
  { nom: 'Petite Section', niveau: 'PS', capacite: 24 },
  { nom: 'Moyenne Section', niveau: 'MS', capacite: 24 },
  { nom: 'Grande Section', niveau: 'GS', capacite: 24 },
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

  const school = await School.findOne({
    $or: [
      { slug: 'ladoniso' },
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

  // Classes canoniques de l'année active : création idempotente
  // ($setOnInsert — une classe déjà présente n'est jamais modifiée).
  const Section = mongoose.model('SectionSeed20262027', sectionSchema);
  let creees = 0;
  let existantes = 0;
  for (const section of SECTIONS_CANONIQUES) {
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

  // Retire les classes hors structure canonique (ex. élémentaire CP→CM2
  // créées par erreur) — UNIQUEMENT si elles sont vides : une classe avec
  // des élèves actifs n'est jamais supprimée automatiquement.
  const Eleve = mongoose.model(
    'EleveSeed20262027',
    new mongoose.Schema({}, { collection: 'eleves', strict: false }),
  );
  const nomsCanoniques = SECTIONS_CANONIQUES.map((s) => s.nom);
  const horsStructure = await Section.find({
    ecoleId: school._id,
    anneeScol: ANNEE_SCOL,
    nom: { $nin: nomsCanoniques },
  }).lean();
  let supprimees = 0;
  for (const section of horsStructure) {
    const occupants = await Eleve.countDocuments({
      sectionId: section._id,
      actif: true,
    });
    if (occupants === 0) {
      await Section.deleteOne({ _id: section._id });
      supprimees++;
    } else {
      console.log(
        `⚠ Classe hors structure conservée (non vide) : ${section.nom} (${occupants} élève(s)).`,
      );
    }
  }

  console.log(
    `Année ${ANNEE_SCOL} contrôlée pour ${school.nom} (${school._id}). ` +
      `Classes créées: ${creees}, existantes: ${existantes}, hors structure supprimées: ${supprimees}. ` +
      `Les élèves n'y sont affectés que via la validation des réinscriptions.`,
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
