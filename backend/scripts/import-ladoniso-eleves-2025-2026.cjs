#!/usr/bin/env node
/* eslint-disable no-console */
/**
 * Insère les VRAIS élèves 2025-2026 de Ladonisô, à partir du fichier généré
 * par effectifs-word-to-import.cjs (même format que le modèle d'import
 * natif de l'appli). N'insère que les lignes sans blocage (Genre et Date de
 * naissance présents) — les lignes signalées « Remarques » sont listées en
 * sortie pour complément manuel ultérieur via l'écran Élèves, jamais
 * devinées ici.
 *
 * Lit un fichier réel (PII) hors dépôt — jamais commité.
 *
 * Usage : node backend/scripts/import-ladoniso-eleves-2025-2026.cjs <eleves-import.xlsx>
 */
const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');

function readEnvValue(key) {
  for (const file of [path.resolve(__dirname, '../.env'), path.resolve(__dirname, '../../.env')]) {
    if (!fs.existsSync(file)) continue;
    const line = fs.readFileSync(file, 'utf8').split(/\r?\n/).find((l) => l.trim().startsWith(`${key}=`));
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

const xlsxPath = process.argv[2];
if (!xlsxPath) {
  console.error('Usage: node import-ladoniso-eleves-2025-2026.cjs <eleves-import.xlsx>');
  process.exit(1);
}

const ECOLE_ID = '6a5164b5db765dc2e8bb5af9';
const ANNEE_SCOL = '2025-2026';

function parseDateFr(s) {
  const m = String(s || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const [, jj, mm, aaaa] = m;
  return new Date(Date.UTC(Number(aaaa), Number(mm) - 1, Number(jj)));
}

async function main() {
  await mongoose.connect(MONGO_URI);
  const School = mongoose.model('ImpSchool', new mongoose.Schema({}, { strict: false, collection: 'schools' }));
  const Section = mongoose.model('ImpSection', new mongoose.Schema({}, { strict: false, collection: 'sections' }));
  const Eleve = mongoose.model('ImpEleve', new mongoose.Schema({}, { strict: false, collection: 'eleves' }));

  const school = await School.findById(new mongoose.Types.ObjectId(ECOLE_ID)).lean();
  if (!school || !/ladoni/i.test(school.nom || '')) {
    throw new Error('Garde-fou : école Ladonisô introuvable ou nom inattendu — abandon.');
  }

  const sections = await Section.find({ ecoleId: school._id, anneeScol: ANNEE_SCOL }).select('_id nom').lean();
  const sectionParNom = new Map(sections.map((s) => [s.nom.trim().toLowerCase(), s._id]));
  if (sections.length === 0) {
    throw new Error(`Aucune section ${ANNEE_SCOL} trouvée — lancer seed-ladoniso-sections-2025-2026.cjs d'abord.`);
  }

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(xlsxPath);
  const ws = wb.getWorksheet('Élèves');

  const aInserer = [];
  const bloques = [];
  ws.eachRow((row, i) => {
    if (i === 1) return;
    const prenom = String(row.getCell(1).value || '').trim();
    const nom = String(row.getCell(2).value || '').trim();
    const dateBrut = String(row.getCell(3).value || '').trim();
    const genre = String(row.getCell(4).value || '').trim();
    const classe = String(row.getCell(5).value || '').trim();
    const nationalite = String(row.getCell(6).value || '').trim() || 'ML';
    const remarques = String(row.getCell(7).value || '').trim();

    const date = parseDateFr(dateBrut);
    const sectionId = sectionParNom.get(classe.toLowerCase());

    const blocages = [];
    if (!prenom || !nom) blocages.push('Prénom/Nom manquant');
    if (!date) blocages.push(`Date de naissance invalide/absente (« ${dateBrut} »)`);
    if (!genre || !['Garçon', 'Fille'].includes(genre)) blocages.push('Genre manquant/invalide');
    if (!sectionId) blocages.push(`Classe « ${classe} » introuvable en base`);

    if (blocages.length > 0) {
      bloques.push({ ligne: i, prenom, nom, classe, blocages, remarquesOrigine: remarques });
      return;
    }

    aInserer.push({
      ecoleId: school._id,
      prenom,
      nom,
      dateNaissance: date,
      genre,
      sectionId,
      nationalite,
      actif: true,
      inscritCantine: false,
      parentIds: [],
      responsablesLegaux: [],
      personnesAutorisees: [],
      sante: null,
      vulnerabilite: null,
      consentementImage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  // Dé-doublonnage défensif (prénom+nom+date), au cas où le script serait relancé.
  const existants = await Eleve.find({ ecoleId: school._id }).select('prenom nom dateNaissance').lean();
  const clesExistantes = new Set(
    existants.map((e) => `${e.prenom}|${e.nom}|${new Date(e.dateNaissance).toISOString().slice(0, 10)}`.toLowerCase()),
  );
  const nouveaux = aInserer.filter(
    (e) => !clesExistantes.has(`${e.prenom}|${e.nom}|${e.dateNaissance.toISOString().slice(0, 10)}`.toLowerCase()),
  );
  const doublons = aInserer.length - nouveaux.length;

  let inserted = [];
  if (nouveaux.length > 0) {
    inserted = await Eleve.insertMany(nouveaux, { ordered: false });
  }

  const parClasse = {};
  for (const e of nouveaux) {
    const nomClasse = [...sectionParNom.entries()].find(([, id]) => String(id) === String(e.sectionId))?.[0];
    parClasse[nomClasse] = (parClasse[nomClasse] || 0) + 1;
  }

  console.log(
    JSON.stringify(
      {
        ecole: school.nom,
        anneeScol: ANNEE_SCOL,
        elevesInseres: inserted.length,
        doublonsIgnores: doublons,
        elevesBloques: bloques.length,
        parClasse,
      },
      null,
      2,
    ),
  );
  if (bloques.length > 0) {
    console.log('--- Lignes bloquées (à compléter manuellement via Élèves > Fiche élève) ---');
    console.log(bloques.map((b) => `L${b.ligne} ${b.prenom} ${b.nom} (${b.classe}): ${b.blocages.join(' ; ')}`).join('\n'));
  }
}

main()
  .catch((err) => {
    console.error(err.stack || err.message || err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect().catch(() => undefined);
  });
