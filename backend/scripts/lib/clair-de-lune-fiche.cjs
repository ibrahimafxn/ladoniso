/** Fiche A4 de démonstration. Uniquement les agrégats de la classe contrôlée. */
const PDFDocument = require('pdfkit');
const { writeFile } = require('node:fs/promises');
const { resolve } = require('node:path');
const nombre = (n) => n.toLocaleString('fr-FR').replaceAll('\u202f', ' ');
const date = (s) => s.split('-').reverse().join('/');

async function fiche(k) {
  const pdf = new PDFDocument({
    size: 'A4',
    margin: 0,
    info: {
      Title: 'Clair de Lune | Les indicateurs de TPS Démo',
      Author: 'DONISO',
    },
  });
  const blocs = [];
  const fin = new Promise((ok, ko) => {
    pdf.on('data', (b) => blocs.push(b));
    pdf.on('end', () => ok(Buffer.concat(blocs)));
    pdf.on('error', ko);
  });
  const encre = '#10384B',
    vert = '#006C63',
    gris = '#455E68',
    pale = '#E4F3F0',
    or = '#FFD498';
  const lib = (x, y, s, taille = 10, c = encre, gras = false) =>
    pdf
      .font(gras ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(taille)
      .fillColor(c)
      .text(s, x, y, { lineBreak: false });
  const barre = (x, y, w, h, c) => pdf.rect(x, y, w, h).fill(c);
  const titre = (y, n, s) => {
    lib(38, y + 3, n, 11, vert, true);
    lib(63, y, s, 15, encre, true);
  };
  barre(0, 0, 596, 123, encre);
  lib(38, 23, 'DONISO    /    GROUPE SCOLAIRE CLAIR DE LUNE', 10, or, true);
  lib(38, 46, 'Les indicateurs de TPS Démo', 26, 'white', true);
  lib(
    38,
    88,
    '8 élèves fictifs    /    ' +
      k.jours +
      ' jours de classe    /    Du ' +
      date(k.du) +
      ' au ' +
      date(k.au),
    11,
    'white',
  );
  titre(151, '01', 'De l’appel au déjeuner');
  const r = k.repas;
  for (const [x, val, label] of [
    [38, k.tauxPresence + ' %', 'de présence'],
    [216, nombre(k.suivis), 'suivis journaliers'],
    [393, nombre(k.menus), 'menus archivés'],
  ]) {
    barre(x, 181, 164, 64, pale);
    lib(x + 12, 190, val, 22, vert, true);
    lib(x + 12, 219, label, 10, encre);
  }
  lib(
    38,
    260,
    nombre(k.presents) +
      ' présences sur ' +
      nombre(k.appels) +
      ' demi-journées, dont ' +
      nombre(k.retards) +
      ' arrivées en retard.',
    10.5,
  );
  lib(
    38,
    278,
    'Sur ' +
      nombre(k.jours * 8) +
      ' déjeuners prévus, ' +
      r.mange +
      ' repas complets, ' +
      r.partiel +
      ' partiels, ' +
      r.non_mange +
      ' non consommés et ' +
      r.absent +
      ' absences.',
    10.5,
  );
  lib(
    38,
    296,
    'Chaque journée passée à l’école relie un suivi, un déjeuner et les heures d’entrée et de sortie.',
    10,
    gris,
  );
  titre(330, '02', 'Les progrès observés en classe');
  lib(
    38,
    357,
    'Gestes réalisés sans aide en langage et en motricité, sur deux observations par enfant',
    10,
    gris,
  );
  k.reperes.forEach(({ date: d, gestesAutonomes: g, mesures: m }, i) => {
    const y = 380 + i * 24;
    lib(38, y, date(d), 10, encre, true);
    barre(119, y + 1, 375, 9, pale);
    if (g) barre(119, y + 1, (g * 375) / m, 9, vert);
    lib(510, y, g + ' / ' + m, 10, encre, true);
  });
  lib(
    38,
    460,
    k.valides +
      ' acquis validés sur ' +
      k.competences +
      ' évaluations de compétences (' +
      k.tauxAcquis +
      ' %). Le graphique suit deux gestes.',
    10.5,
  );
  lib(
    38,
    478,
    k.sorties +
      ' sorties pédagogiques, ' +
      k.inscrits +
      ' inscriptions à ' +
      k.ateliers +
      ' ateliers et ' +
      k.attente +
      ' demande en attente.',
    10,
    gris,
  );
  titre(514, '03', 'Que reste-t-il à encaisser ?');
  const f = k.finances;
  for (const [x, label, key, du, paye] of [
    [38, 'Échéances déjà dues', f.tauxEchu, f.duEchu, f.payeEchu],
    [306, 'Année scolaire entière', f.tauxAnnuel, f.duAnnuel, f.encaisse],
  ]) {
    barre(x, 545, 251, 87, encre);
    lib(x + 13, 557, label, 11, 'white', true);
    lib(x + 13, 576, key + ' %', 19, or, true);
    lib(x + 13, 608, nombre(paye) + ' / ' + nombre(du) + ' FCFA', 10, 'white');
  }
  lib(
    38,
    651,
    'Reste à encaisser sur les échéances déjà dues',
    11,
    encre,
    true,
  );
  lib(38, 672, nombre(f.resteEchu) + ' FCFA', 22, vert, true);
  lib(
    38,
    707,
    'Les ' +
      f.recus +
      ' reçus totalisent ' +
      nombre(f.encaisse) +
      ' FCFA, dont ' +
      nombre(f.avance) +
      ' FCFA versés d’avance.',
    10.5,
  );
  lib(
    38,
    725,
    'Les avances comptent dans le total annuel. Elles ne réduisent pas les impayés des autres familles.',
    10,
    gris,
  );
  barre(38, 763, 519, 1, pale);
  lib(38, 780, 'DÉMONSTRATION   /   DONNÉES FICTIVES', 9, vert, true);
  lib(
    38,
    798,
    'Chiffres recalculés à partir des enregistrements de TPS Démo. Pourcentages arrondis à l’unité.',
    9,
    gris,
  );
  pdf.end();
  await writeFile(
    resolve(__dirname, '../../../docs/Clair-de-Lune-KPI.pdf'),
    await fin,
  );
}

// Seuls les nombres contrôlés et la date peuvent sortir vers cet exemple public.
async function presentation(k) {
  const { readFile } = require('node:fs/promises');
  const assert = require('node:assert/strict');
  const modele = await readFile(
    resolve(__dirname, 'clair-de-lune-presentation.html'),
    'utf8',
  );
  const chiffres = {
    ...k,
    ...k.finances,
    ...k.repas,
    nonMange: k.repas.non_mange,
    sept: k.reperes[0].gestesAutonomes,
    oct: k.reperes[1].gestesAutonomes,
    dec: k.reperes[2].gestesAutonomes,
  };
  assert(/^2026-12-1[67]$/.test(k.au));
  let html = modele.replace(/{{(\w+)}}/g, (_, cle) => {
    if (cle === 'fin') return date(k.au);
    assert(Number.isSafeInteger(chiffres[cle]), cle);
    return nombre(chiffres[cle]);
  });
  // Miniatures intégrées pour garder un seul fichier utilisable hors réseau.
  const { visuel } = require('./clair-de-lune-images.cjs');
  for (const [marqueur, date] of html.matchAll(/IMAGE-(2026-\d{2}-\d{2})/g)) {
    const miniature = await require('sharp')(await visuel(date))
      .resize({ width: 720 })
      .webp({ quality: 76 })
      .toBuffer();
    html = html.replace(
      marqueur,
      'data:image/webp;base64,' + miniature.toString('base64'),
    );
  }
  await writeFile(
    resolve(__dirname, '../../../frontend/src/assets/demo-tps.html'),
    html,
  );
}
module.exports = { fiche, presentation };
