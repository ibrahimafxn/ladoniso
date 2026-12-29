'use strict';
const { classes, date, sourceDemo } = require('./cossef.cjs');
const albums = [
  ['2026-10-05','Bienvenue au collège','#174956','Lire son emploi du temps','08 h 00   ·   09 h 00   ·   10 h 15   ·   11 h 15'],
  ['2026-10-21','Dojo du mercredi','#492969','Les valeurs du taekwondo','Respect   /   Équilibre   /   Maîtrise de soi'],
  ['2026-11-06','Sciences et cantine','#155741','Du menu à l’assiette','Observer   /   Décrire   /   Comparer'],
  ['2026-11-13','École et familles','#883f2c','Le rendez-vous des parents','Présences   /   Progrès   /   Objectifs'],
  ['2026-12-04','Le labo de Roland','#123e78','Défi : compléter la suite','Trouve la règle puis explique-la à un camarade.'],
  ['2026-12-18','Fin du trimestre','#164e63','Mon bilan en trois étapes','Une réussite   /   Une difficulté   /   Un objectif'],
];
const mots = [
  ['Repères','Classes','Horaires','Équipe','Rythme','Entraide'],
  ['Saluer','Écouter','Observer','Répéter','Coopérer','Progresser'],
  ['Fonio','Mil','Niébé','Riz','Papaye','Lentilles'],
  ['Questions','Dialogue','Écoute','Suivi','Confiance','Soutien'],
  [],
  ['Lire','Écrire','Calculer','Comparer','Expliquer','Partager'],
];
function galerie({ ajouter, ecoleId, direction, roland, id }) {
  const medias = [];
  for (const [a,[jour,album,couleur,titre,texte]] of albums.entries()) {
    for (const [c,classe] of classes.entries()) {
      const index = a*6+c;
      const motif = a===4 ? [1,2,3,4].map(n=>n*(c+2)).join('  ·  ')+'  ·  ?' : mots[a][c];
      const label = classe.niveau+' · Groupe '+classe.groupe;
      const path = ecoleId+'/galerie/'+sourceDemo+'/'+index+'.webp';
      const sectionId = id('classe'+c);
      const auteur = String(a===4 ? roland : direction);
      const legende = label+' — '+titre+' : '+motif;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800">
        <rect width="1200" height="800" fill="${couleur}"/>
        <g fill="none" stroke="#a9ede1" opacity=".19" stroke-width="12">
        ${Array.from({length:7},(_,i)=>'<circle cx="'+(1000+c*31)+'" cy="210" r="'+(66+53*i)+'"/>').join('')}
        </g><g font-family="DejaVu Sans,sans-serif" fill="#ffffff">
        <text x="72" y="96" font-size="29" letter-spacing="3">COSSEF    /    DONISÔ    ·    DÉMO</text>
        <rect x="72" y="155" width="100" height="10" rx="5" fill="#ffd278"/>
        <text x="72" y="265" font-size="45">${titre}</text>
        <text x="72" y="415" font-size="78" font-weight="bold" fill="#ffd278">${motif}</text>
        <text x="72" y="507" font-size="32">${texte}</text>
        <path d="M72 650 H1128" stroke="#fff" opacity=".4"/>
        <text x="72" y="719" font-size="30">${label}</text>
        <text x="1128" y="719" font-size="28" text-anchor="end">${jour.split('-').reverse().join(' / ')}</text>
        </g></svg>`;
      medias.push({path,svg});
      ajouter('GaleriePhoto','galerie'+index,{ sectionId, album:'Démo · '+album, minioPath:path,
        legende, uploadedBy:auteur, type:'photo', mimeType:'image/webp',createdAt:date(jour,'16:45') });
      if (a===4 || a===5) ajouter('PostDuJour','journal'+index,{sectionId,auteurId:auteur,date:jour,
        minioPath:ecoleId+'/posts/'+sectionId+'/'+sourceDemo+'-'+a+'.webp',legende,createdAt:date(jour,'16:50')});
      if (a===4 || a===5) medias.push({path:ecoleId+'/posts/'+sectionId+'/'+sourceDemo+'-'+a+'.webp',svg});
    }
  }
  return medias;
}
async function verifierMedias(medias, appliquer) {
  const {ConfigService} = require('@nestjs/config');
  const {UploadService} = require('../../src/upload/upload.service');
  const storage = new UploadService(new ConfigService());
  const sharp = require('sharp');
  for (const {path,svg,buffer,mimeType} of medias) {
    if (await storage.objectExists(path)) continue;
    if (!appliquer) throw Error('Média manquant : '+path);
    const image = buffer || await sharp(Buffer.from(svg)).webp({quality:90}).toBuffer();
    await storage.uploadFile(path,image,mimeType || 'image/webp');
    if (!await storage.objectExists(path)) throw Error('Transfert non confirmé : '+path);
  }
}
module.exports = { galerie, verifierMedias };
