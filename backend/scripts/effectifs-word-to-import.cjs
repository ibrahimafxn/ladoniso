#!/usr/bin/env node
/* eslint-disable no-console */
/**
 * Convertit le tableau d'effectifs (.docx) envoyé par une directrice d'école
 * en deux fichiers Excel :
 *   1) un fichier au format EXACT du modèle d'import « Élèves » de Doniso
 *      (backend/src/eleves/eleves-import.service.ts), prêt à être téléversé
 *      via l'écran Élèves > Importer ;
 *   2) une liste séparée des contacts parents (téléphone + lien), car ce
 *      champ n'est pas couvert par l'import Élèves (il vit dans la fiche
 *      « responsable légal » du module Famille).
 *
 * Ne touche jamais à MongoDB : cette étape reste 100% hors base et hors Git
 * (voir backend/scripts/data/private/ dans .gitignore). Le fichier source
 * (.docx) contient des données réelles d'enfants — jamais commité.
 *
 * Usage :
 *   node backend/scripts/effectifs-word-to-import.cjs <source.docx> [--out <dossier>] [--nationalite ML]
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');

const args = process.argv.slice(2);
const docxPath = args[0];
if (!docxPath || docxPath.startsWith('--')) {
  console.error(
    'Usage: node effectifs-word-to-import.cjs <source.docx> [--out <dossier>] [--nationalite ML]',
  );
  process.exit(1);
}
function flagValue(name, fallback) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}
const OUT_DIR = flagValue(
  '--out',
  path.resolve(__dirname, 'data/private', new Date().toISOString().slice(0, 10)),
);
const NATIONALITE = flagValue('--nationalite', 'ML');
const INDICATIF_TEL = flagValue('--indicatif', '223');

// ── 1. Extraction brute du XML (word/document.xml) ─────────────────────────
const xml = execFileSync('unzip', ['-p', docxPath, 'word/document.xml'], {
  maxBuffer: 1024 * 1024 * 64,
}).toString('utf8');

function textOf(fragment) {
  const parts = [];
  const re = /<w:t[^>]*>([^<]*)<\/w:t>/g;
  let m;
  while ((m = re.exec(fragment))) parts.push(m[1]);
  return parts.join('').trim();
}

// Parcourt le corps du document en alternant paragraphes (en-têtes de
// classe) et tableaux, dans l'ordre d'apparition — un <w:tbl> est consommé
// d'un bloc donc les <w:p> internes aux cellules ne sont jamais revus.
const blocRe = /<w:tbl>[\s\S]*?<\/w:tbl>|<w:p [^>]*>[\s\S]*?<\/w:p>|<w:p>[\s\S]*?<\/w:p>/g;
const blocs = xml.match(blocRe) || [];

/** Normalise un en-tête de classe brut (« PS 2 : Maitresse : … ») en code
 * de classe court (« PS2 »), aligné sur les noms de Section attendus. */
function normaliserClasse(header) {
  const avant = header.split(/[(:]/)[0].trim();
  return avant.replace(/\s+(?=\d)/g, '').replace(/\s+/g, ' ').trim();
}

const classesBrutes = [];
let enTeteCourant = '';
for (const bloc of blocs) {
  if (bloc.startsWith('<w:tbl>')) {
    const lignes = [];
    const trRe = /<w:tr[^>]*>[\s\S]*?<\/w:tr>/g;
    let trMatch;
    while ((trMatch = trRe.exec(bloc))) {
      const cells = (trMatch[0].match(/<w:tc>[\s\S]*?<\/w:tc>/g) || []).map(textOf);
      lignes.push(cells);
    }
    classesBrutes.push({ classe: normaliserClasse(enTeteCourant), enTeteCourant, lignes });
    enTeteCourant = '';
  } else {
    const t = textOf(bloc);
    if (t) enTeteCourant = enTeteCourant ? `${enTeteCourant} ${t}` : t;
  }
}

// ── 2. Normalisation élève par élève ────────────────────────────────────────

/** Prénoms classés avec une confiance suffisante pour un préremplissage
 * automatique. Toute entrée absente de ce dictionnaire reste VIDE et est
 * signalée « Genre à vérifier » — jamais devinée au hasard. À enrichir au
 * fil des années plutôt que reconstruit. */
const GENRE_PAR_PRENOM = {
  // masculin
  abdel: 'Garçon', abdoulaye: 'Garçon', abdrahamane: 'Garçon', aboubacar: 'Garçon',
  adam: 'Garçon', adama: 'Garçon', 'adama-dakhil': 'Garçon', ahmadou: 'Garçon',
  alpha: 'Garçon', amadou: 'Garçon', assan: 'Garçon', boubacar: 'Garçon',
  brahim: 'Garçon', cheick: 'Garçon', daouda: 'Garçon', djime: 'Garçon',
  drissa: 'Garçon', fakaba: 'Garçon', gaoussou: 'Garçon', hamadoun: 'Garçon',
  housseyni: 'Garçon', ibrahima: 'Garçon', imran: 'Garçon', ismael: 'Garçon',
  lassine: 'Garçon', mady: 'Garçon', mahamane: 'Garçon', mahmoud: 'Garçon',
  mamadou: 'Garçon', mamoutou: 'Garçon', mody: 'Garçon', mohamed: 'Garçon',
  mouhamad: 'Garçon', muhammad: 'Garçon', oumar: 'Garçon', ousmane: 'Garçon',
  salia: 'Garçon', salif: 'Garçon', samba: 'Garçon', sekou: 'Garçon',
  seth: 'Garçon', seydou: 'Garçon', tahar: 'Garçon', yaya: 'Garçon',
  moussa: 'Garçon',
  // féminin
  assa: 'Fille',
  aicha: 'Fille', aichata: 'Fille', aiche: 'Fille', aissa: 'Fille',
  aissata: 'Fille', aissatou: 'Fille', aisse: 'Fille', alice: 'Fille',
  amina: 'Fille', aminata: 'Fille', assitan: 'Fille', azzura: 'Fille',
  binta: 'Fille', bintou: 'Fille', brigitte: 'Fille', diariatou: 'Fille',
  djeneba: 'Fille', fanta: 'Fille', farmata: 'Fille', fatimah: 'Fille',
  fatoumata: 'Fille', hawa: 'Fille', haoua: 'Fille', kadiatou: 'Fille',
  kadidia: 'Fille', kadidja: 'Fille', khadidia: 'Fille', khadidja: 'Fille',
  khadijah: 'Fille', magatte: 'Fille', maimouna: 'Fille', mariam: 'Fille',
  mansoura: 'Fille', maro: 'Fille', myriam: 'Fille', nana: 'Fille',
  nene: 'Fille', sanata: 'Fille', sokona: 'Fille', thalia: 'Fille', zara: 'Fille',
};

function deduireGenre(prenomComplet) {
  const premier = (prenomComplet.split(/\s+/)[0] || '').toLowerCase();
  return GENRE_PAR_PRENOM[premier] || null;
}

/** Découpe « MODIBO ALPHA SANGARE » -> { prenom: 'Modibo Alpha', nom: 'Sangare' }.
 * Heuristique : dernier mot = nom de famille (cohérent avec les patronymes
 * ouest-africains courants). Toujours signalée pour relecture en cas de nom
 * à un seul mot. */
function decouperNom(nomComplet) {
  const mots = nomComplet.trim().split(/\s+/).filter(Boolean);
  if (mots.length === 0) return { prenom: '', nom: '', suspect: true };
  if (mots.length === 1) return { prenom: mots[0], nom: '', suspect: true };
  const nom = mots[mots.length - 1];
  const prenom = mots.slice(0, -1).join(' ');
  return { prenom: capitaliser(prenom), nom: capitaliser(nom), suspect: false };
}

function capitaliser(s) {
  return s
    .toLowerCase()
    .split(/(\s|-)/)
    .map((part) => (part === ' ' || part === '-' ? part : part.charAt(0).toUpperCase() + part.slice(1)))
    .join('');
}

/** Parse JJ/MM/AA(AA) -> { iso, remarque }. N'invente jamais une date :
 * une valeur non fiable (année à 3 chiffres, etc.) est laissée vide et
 * signalée avec la valeur brute pour vérification par l'école. */
function parserDate(brut) {
  const s = (brut || '').trim();
  if (!s) return { iso: '', remarque: 'Date de naissance manquante' };
  const m = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
  if (!m) return { iso: '', remarque: `Date invalide (brut : « ${s} »)` };
  let [, jj, mm, aaaa] = m;
  if (aaaa.length === 2) aaaa = `20${aaaa}`;
  if (aaaa.length !== 4) return { iso: '', remarque: `Date invalide (brut : « ${s} »)` };
  const d = new Date(Number(aaaa), Number(mm) - 1, Number(jj));
  const valide =
    d.getFullYear() === Number(aaaa) && d.getMonth() === Number(mm) - 1 && d.getDate() === Number(jj);
  if (!valide) return { iso: '', remarque: `Date invalide (brut : « ${s} »)` };
  const jjOut = String(d.getDate()).padStart(2, '0');
  const mmOut = String(d.getMonth() + 1).padStart(2, '0');
  return { iso: `${jjOut}/${mmOut}/${aaaa}`, remarque: '' };
}

/** Extrait un ou plusieurs (téléphone, lien) depuis une cellule libre du
 * type « Mere 77224021 » ou « 76920606Père 76343406 ». Ajoute l'indicatif
 * Mali (+223) — jamais inventé si le numéro n'a pas 8 chiffres locaux. */
function extraireContacts(brut) {
  const s = (brut || '').trim();
  if (!s) return [];
  const contacts = [];
  const re = /(p[eè]re|m[eè]re|mamie|tante|papa|maman)?\s*(\d{6,10})\s*(p[eè]re|m[eè]re|mamie|tante)?/gi;
  let m;
  while ((m = re.exec(s))) {
    const lien = (m[1] || m[3] || '').trim();
    const numero = m[2];
    if (!numero) continue;
    const local = numero.length === 8 ? numero : null;
    contacts.push({
      lien: lien ? lien.charAt(0).toUpperCase() + lien.slice(1).toLowerCase() : '',
      telephone: local ? `+${INDICATIF_TEL} ${local}` : numero,
      remarque: local ? '' : `Numéro à ${numero.length} chiffres — à vérifier (brut : « ${s} »)`,
    });
  }
  return contacts;
}

const elevesRows = [];
const contactsRows = [];
let compteurValides = 0;
let compteurIgnores = 0;

for (const table of classesBrutes) {
  // Une classe combinée « CM1/CM2 » démarre sur son premier niveau ; une
  // ligne-marqueur interne (ex: "CM2") bascule vers le niveau suivant.
  let classeCourante = table.classe.includes('/') ? table.classe.split('/')[0] : table.classe;
  for (const cells of table.lignes) {
    const [, nomComplet, dateBrut, contactBrut] = cells;
    if (!nomComplet && !dateBrut && !contactBrut) continue; // ligne gabarit vide
    if (nomComplet === 'ELEVES') continue; // ligne d'en-tête de colonnes

    // Marqueur de sous-classe interne (ex: table "CM1/CM2" contenant une
    // ligne isolée "CM2" qui bascule les élèves suivants sur ce niveau).
    if (nomComplet && /^[A-Z]{2,4}\d?$/.test(nomComplet) && !dateBrut && !contactBrut) {
      classeCourante = nomComplet;
      continue;
    }

    if (!nomComplet) {
      compteurIgnores++;
      continue; // ligne gabarit sans nom : rien à importer
    }

    const { prenom, nom, suspect } = decouperNom(nomComplet);
    const { iso: dateNaissance, remarque: remarqueDate } = parserDate(dateBrut);
    const genre = deduireGenre(prenom);
    const contacts = extraireContacts(contactBrut);

    const remarques = [];
    if (suspect) remarques.push('Nom/prénom à vérifier (un seul mot détecté)');
    if (remarqueDate) remarques.push(remarqueDate);
    if (!genre) remarques.push('Genre à vérifier (non déduit automatiquement)');
    if (contacts.length === 0) remarques.push('Aucun contact parent détecté');

    elevesRows.push({
      prenom,
      nom,
      dateNaissance,
      genre: genre || '',
      classe: classeCourante,
      nationalite: NATIONALITE,
      remarques: remarques.join(' | '),
    });

    if (contacts.length > 0) {
      for (const c of contacts) {
        contactsRows.push({
          prenom,
          nom,
          classe: classeCourante,
          lien: c.lien,
          telephone: c.telephone,
          brut: contactBrut,
          remarque: c.remarque,
        });
      }
    } else {
      contactsRows.push({
        prenom,
        nom,
        classe: classeCourante,
        lien: '',
        telephone: '',
        brut: contactBrut || '',
        remarque: 'Aucun contact détecté',
      });
    }
    compteurValides++;
  }
}

// ── 3. Écriture des deux fichiers Excel ─────────────────────────────────────
fs.mkdirSync(OUT_DIR, { recursive: true });

async function ecrireElevesImport() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Élèves');
  ws.columns = [
    { header: 'Prénom', key: 'prenom', width: 22 },
    { header: 'Nom', key: 'nom', width: 22 },
    { header: 'Date de naissance', key: 'dateNaissance', width: 18 },
    { header: 'Genre', key: 'genre', width: 12 },
    { header: 'Classe', key: 'classe', width: 12 },
    { header: 'Nationalité', key: 'nationalite', width: 12 },
    { header: 'Remarques (ne pas importer telle quelle)', key: 'remarques', width: 50 },
  ];
  ws.getRow(1).font = { bold: true };
  for (const row of elevesRows) ws.addRow(row);
  const p = path.join(OUT_DIR, 'eleves-import.xlsx');
  await wb.xlsx.writeFile(p);
  return p;
}

async function ecrireContactsParents() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Contacts parents');
  ws.columns = [
    { header: 'Prénom élève', key: 'prenom', width: 22 },
    { header: 'Nom élève', key: 'nom', width: 22 },
    { header: 'Classe', key: 'classe', width: 12 },
    { header: 'Lien', key: 'lien', width: 12 },
    { header: 'Téléphone', key: 'telephone', width: 20 },
    { header: 'Valeur brute (fichier source)', key: 'brut', width: 26 },
    { header: 'Remarque', key: 'remarque', width: 40 },
  ];
  ws.getRow(1).font = { bold: true };
  for (const row of contactsRows) ws.addRow(row);
  const p = path.join(OUT_DIR, 'contacts-parents.xlsx');
  await wb.xlsx.writeFile(p);
  return p;
}

(async () => {
  const p1 = await ecrireElevesImport();
  const p2 = await ecrireContactsParents();

  const aVerifier = elevesRows.filter((r) => r.remarques).length;
  console.log(
    JSON.stringify(
      {
        classes: classesBrutes.map((t) => t.classe),
        elevesDetectes: compteurValides,
        lignesGabaritIgnorees: compteurIgnores,
        elevesAVerifier: aVerifier,
        fichierEleves: p1,
        fichierContacts: p2,
      },
      null,
      2,
    ),
  );
})();
