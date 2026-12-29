'use strict';
// Hypothèses du pilote, pas le calendrier ni les tarifs officiels de COSSEF.
const assert = require('node:assert/strict');
const anneeScol = '2026-2027';
const sourceDemo = 'cossef-college-2026-t1-v1';
const date = (d, h = '08:00') => new Date(d + 'T' + h + ':00Z');
const arret = date('2026-12-29', '18:00');
const rentree = date('2026-10-05');
const vacances = ['2026-12-21', '2026-12-28'];
const disciplines = [
  ['Mathématiques', 4], ['Français', 4], ['Anglais', 2],
  ['Sciences naturelles', 2], ['Histoire-Géographie', 2], ['Physique-Chimie', 2],
];
const heures = [['08:00','09:00'], ['09:00','10:00'], ['10:15','11:15'], ['11:15','12:15']];
const prenoms = 'Aïssata Moussa Fatoumata Amadou Mariam Ibrahim Aminata Oumar Hawa Boubacar Fanta Yacouba'.split(' ');
const noms = 'Traoré Coulibaly Diallo Keïta Sangaré Diarra Touré Sidibé Konaté Dembélé Camara Cissé'.split(' ');
const sujets = [
  ['Entiers et opérations','Fractions','Proportionnalité','Synthèse : calcul et géométrie'],
  ['Nombres relatifs','Expressions littérales','Équations','Synthèse : algèbre et triangles'],
  ['Puissances','Factorisation','Équations','Synthèse : fonctions et géométrie'],
];
const jours = Array.from({length: 55}, (_, i) =>
  new Date(+rentree + (i + 2 * Math.floor(i / 5)) * 86400000).toISOString().slice(0,10));
const classes = Array.from({length: 6}, (_, i) => {
  const niveau = (7 + Math.floor(i / 2)) + 'e année';
  const groupe = i % 2 ? 'B' : 'A';
  return { niveau, groupe, nom: niveau + ' ' + groupe + ' · Démo', salle: 'D' + (101 + i) };
});
const cle = s => s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const creneaux = classes.flatMap((classe, c) => Array.from({length:5}, (_, jour) =>
  heures.map(([heureDebut,heureFin], h) => ({
    c, jour, heureDebut, heureFin, salle: classe.salle, m: (c + jour + h) % disciplines.length,
  }))).flat());

function epreuves(c) {
  const occupe = new Set();
  return disciplines.flatMap(([matiere, coefficient], m) => {
    const semaines = m === 0 ? [1,4,7,10] : [2 + m % 2,8 + m % 3];
    return semaines.map((semaine, k) => {
      const slots = creneaux.filter(x => x.c === c && x.m === m);
      const slot = slots.find(x => !occupe.has(semaine * 5 + x.jour));
      assert(slot, 'Deux épreuves le même jour');
      const index = semaine * 5 + slot.jour;
      occupe.add(index);
      return { m, k, matiere, coefficient, jour: jours[index], heure: slot.heureDebut,
        type: semaine >= 8 ? 'composition' : k ? 'devoir' : 'interrogation',
        commentaire: m === 0 ? sujets[Math.floor(c / 2)][k] : 'Contrôle des acquis du trimestre' };
    });
  });
}

function construire() {
  const eleves = [];
  for (const [c, classe] of classes.entries()) {
    const examens = epreuves(c);
    for (let i = 0; i < 12; i++) {
      const n = c * 12 + i;
      const enfant = { prenom: prenoms[i], nom: noms[(i + 5*c) % 12] + ' (Démo)',
        genre: i % 2 ? 'Garçon' : 'Fille', villeNaissance: 'Bamako', paysNaissance: 'ML',
        nationalite: 'ML', dateNaissance: (2014 - Math.floor(c / 2)) + '-' +
          String(i+1).padStart(2,'0') + '-' + String(c+11) };
      const notes = examens.map(x => {
        const base = 7 + (7*i + 3*c + x.m*5) % 11;
        const note = x.m === 0 && i === 0 ? [8,10,13,15][x.k] :
          Math.min(20, base + (x.m === 0 ? [0,1,-1,0,2,-1][c] : 0) + ((n + x.k*3 + x.m) % 5 - 2) + (x.k > 1 ? 1 : 0));
        return { ...x, note, bareme: 20 };
      });
      const presences = jours.map((jour,j) => {
        const absent = !notes.some(x => x.jour === jour) && (j*7 + n*11) % (i === 3 ? 9 : 37) === 0;
        return { jour, statut: absent ? ((j+n)%2 ? 'absent' : 'justifie') : 'present',
          enRetard: !absent && (j+3*n)%43 === 5 && !notes.some(x => x.jour === jour) };
      });
      const frais = ['2026-10-02','2026-10-05','2026-11-05','2026-12-07'].map((jour,j) => {
        const montantDu = j ? 30000 : 20000;
        const montantPaye = j === 3 && (n+c)%6 === 1 ? 15000 :
          (j === 3 && (n+c)%6 === 2) || (j >= 2 && (n+c)%6 === 3) ? 0 : montantDu;
        return { jour, montantDu, montantPaye, type: j ? 'MENSUALITE' : 'INSCRIPTION',
          libelle: ['Inscription','Octobre','Novembre','Décembre'][j],
          statut: montantPaye === montantDu ? 'SOLDE' : montantPaye ? 'PARTIEL' : 'IMPAYE' };
      });
      const cantine = i%3 !== 2;
      if (cantine) for (const mois of frais.slice(1)) frais.push({
        jour:mois.jour, type:'CANTINE', libelle:'Cantine · '+mois.libelle,
        montantDu:10000, montantPaye:10000, statut:'SOLDE',
      });
      eleves.push({ n, c, classe, enfant, notes, presences, frais, cantine });
    }
  }
  return eleves;
}

function bilan(eleves) {
  const lignes = eleves.flatMap(e => e.frais);
  const somme = champ => lignes.reduce((s,f) => s + f[champ],0);
  const du = somme('montantDu'), paye = somme('montantPaye');
  return { anneeScol, inscrits: eleves.length, notes: eleves.flatMap(e=>e.notes).length,
    presences: eleves.flatMap(e=>e.presences).length, du, paye, reste: du-paye,
    famillesAvecSolde: eleves.filter(e=>e.frais.some(f=>f.statut !== 'SOLDE')).length,
    classes: classes.map((classe,c) => {
      const groupe = eleves.filter(e=>e.c === c);
      const moyennes = groupe.map(e=>e.notes.filter(x=>!x.m).reduce((s,x)=>s+x.note,0)/4);
      return { classe: classe.nom, effectif: groupe.length,
        moyenneMaths: +(moyennes.reduce((s,n)=>s+n,0)/groupe.length).toFixed(2),
        sousDix: moyennes.filter(n=>n<10).length };
    }) };
}
module.exports = { anneeScol, sourceDemo, date, arret, rentree, vacances, disciplines, classes,
  creneaux, heures, construire, bilan, cle };
