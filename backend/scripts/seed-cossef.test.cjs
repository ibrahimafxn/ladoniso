'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {construire,bilan,sourceDemo,vacances,arret} = require('./lib/cossef.cjs');
const {peupler} = require('./lib/cossef-documents.cjs');
const {galerie} = require('./lib/cossef-galerie.cjs');
const {verifierFinances,verifierLot} = require('./lib/cossef-controles.cjs');
const eleves = construire();
const db = {};
const ids = new Set();
const ctx = {
  id:key=>key, ecoleId:'cossef', direction:'direction', roland:'roland', campagneId:'campagne',
  proteger:d=>d, chiffrer:s=>'test:'+s, motDePasse:async()=>'inutilisable',
  ajouter(nom,key,values) {
    assert(!ids.has(key),key);
    ids.add(key);
    const doc = { _id:key, ...values, sourceDemo, isSynthetic:true };
    (db[nom] ??= []).push(doc);
    return doc;
  },
};
const medias = galerie(ctx);
test.before(async()=>{ await peupler(eleves,ctx); });
test('un dossier inscrit par élève, aucun frais des trois transferts',()=>{
  assert.equal(db.DossierScolarite.length,75);
  assert.equal(db.Eleve.length,72);
  for (const d of db.DossierScolarite) {
    const enfant = db.Eleve.find(e=>e._id===d.eleveId);
    assert.equal(d.statut==='INSCRIT',!!enfant);
    assert.equal(d.historique.at(-1).vers,d.statut);
    if (enfant) {
      assert.equal(enfant.sectionId,d.sectionAffecteeId);
      assert.deepEqual(enfant.parentIds,d.comptesFamille);
    } else assert(!db.Frais.some(f=>f.dossierId===d._id));
  }
});
test('aucun double créneau de salle, de classe ou de professeur',()=>{
  for (const key of ['salle','sectionId','enseignantId']) {
    const slots = new Set();
    for (const x of db.EmploiDuTemps) {
      const slot = [x[key],x.jour,x.heureDebut].join('/');
      assert(!slots.has(slot),slot);
      slots.add(slot);
      assert.deepEqual(x.semainesAnnulees,vacances);
    }
  }
  assert.equal(db.Cours.filter(c=>c.enseignants.includes('roland')).length,6);
});
test('chaque note correspond à un élève présent, au bon cours et à son professeur',()=>{
  for (const v of db.Evaluation) {
    const jour = v.dateEval.toISOString().slice(0,10);
    assert(db.Eleve.some(x=>x._id===v.eleveId && x.sectionId===v.sectionId));
    assert(db.Presence.some(x=>x.eleveId===v.eleveId && x.date.toISOString().startsWith(jour) && x.statut==='present'));
    assert(db.Cours.some(x=>x.enseignants.includes(v.saisiPar) && x.sectionId===v.sectionId &&
      x.libelle===v.matiere && x.coefficient===v.coefficient));
    assert(db.EmploiDuTemps.some(x=>x.sectionId===v.sectionId && x.matiere===v.matiere &&
      x.jour===v.dateEval.getUTCDay()-1 && x.heureDebut===v.dateEval.toISOString().slice(11,16)));
    assert(v.note>=0 && v.note<=v.bareme);
  }
  assert.equal(db.Evaluation.length,1008);
  assert.equal(db.Acquis.length,288);
});
test('aucun appel ni contrôle pendant les vacances ou le week-end',()=>{
  for (const row of [...db.Presence,...db.PresenceActiviteExtraScolaire,...db.Evaluation]) {
    const d = row.date || row.dateEval;
    assert(d.getUTCDay()>=1 && d.getUTCDay()<=5 && d<new Date(vacances[0]));
  }
  for(const rows of Object.values(db)) for(const row of rows) assert(row.createdAt<=arret || row.date<=arret);
});
test('les reçus soldent exactement les montants comptabilisés',()=>{
  verifierFinances(db.Frais,db.Paiement);
  assert.equal(bilan(eleves).paye,db.Paiement.reduce((a,p)=>a+p.montant,0));
  assert.throws(()=>verifierFinances(db.Frais,db.Paiement.slice(1)));
  assert.throws(()=>verifierFinances(db.Frais,[...db.Paiement,db.Paiement[0]]));
});
test('les portions sont rapprochées des repas et de la feuille de présence',()=>{
  assert.equal(db.CantineMenu.length,55);
  for(const menu of db.CantineMenu) {
    const repas = db.CantineRepas.filter(r=>r.date===menu.date);
    assert.equal(repas.length,48);
    assert.equal(menu.portions,repas.filter(r=>r.etat!=='absent').length);
    const appels = new Set(db.Presence.filter(p=>p.statut==='present'&&p.date.toISOString().startsWith(menu.date)).map(p=>p.eleveId));
    for (const r of repas) assert.equal(appels.has(r.eleveId),r.etat!=='absent');
  }
});
test('taekwondo complet, deux en attente sans appel',()=>{
  const inscrits = db.InscriptionActiviteExtraScolaire.filter(x=>x.statut==='inscrit');
  assert.equal(inscrits.length,db.ActiviteExtraScolaire[0].capacite);
  assert.equal(db.InscriptionActiviteExtraScolaire.length,20);
  assert.equal(db.PresenceActiviteExtraScolaire.length,198);
  for(const p of db.PresenceActiviteExtraScolaire) {
    assert.equal(p.date.getUTCDay(),3);
    assert(inscrits.some(i=>i.eleveId===p.eleveId));
  }
});
test('messagerie interne et pièces de galerie sans doublon',()=>{
  assert.equal(db.Message.length,306);
  for(const m of db.Message) {
    assert(m.corps.startsWith('test:'));
    assert(db.User.some(u=>u.roles.includes('PARENT') && u.email.endsWith('@example.invalid') &&
      [m.expediteurId,m.destinataireId].includes(u._id)));
  }
  assert.equal(db.GaleriePhoto.length,36);
  assert.equal(new Set(medias.map(m=>m.path)).size,48);
  for (const row of [...db.GaleriePhoto,...db.PostDuJour]) assert(medias.some(m=>m.path===row.minioPath));
});
test('le contrôle refuse un lot incomplet ou modifié',()=>{
  const lot = new Map(Object.entries(db));
  const copie = structuredClone(lot);
  verifierLot(lot,copie);
  copie.get('Evaluation')[0].note++;
  assert.throws(()=>verifierLot(lot,copie));
  assert.throws(()=>verifierLot(lot,new Map()));
});

const { choisirUri, verifierCible } = require('./lib/cossef-cible.cjs');
const catalogue = require('./catalogues/cossef.json');
const dev = { NODE_ENV:'development', MONGO_URI:'local', MINIO_BUCKET_PHOTOS:'ent-photos' };
test('MONGO_URI accepte uniquement la cible de test COSSEF prévue', () => {
  assert.equal(choisirUri(dev), 'local');
  verifierCible(dev, 'ladoniso', catalogue);
  assert.throws(() => verifierCible(dev, 'autre', catalogue));
  assert.throws(() => verifierCible(dev, 'ladoniso', {...catalogue, ecoleId:'autre'}));
  assert.throws(() => verifierCible({...dev, MINIO_BUCKET_PHOTOS:'autre'}, 'ladoniso', catalogue));
});
test('refus en production ou sans configuration et conservation de la copie dédiée', () => {
  for (const NODE_ENV of ['production', 'staging', undefined])
    assert.throws(() => choisirUri({...dev, NODE_ENV}));
  assert.throws(() => choisirUri({...dev, MONGO_URI:''}));
  const copie = {...dev, COSSEF_DEMO_URI:'copie'};
  assert.equal(choisirUri(copie), 'copie');
  verifierCible(copie, 'doniso_demo', catalogue);
  assert.throws(() => choisirUri({...copie, NODE_ENV:'production'}));
});

const { choisirDirection } = require('./lib/cossef-cible.cjs');
const adminLocal = { _id:'admin', ecoleId:'cossef', roles:['ADMIN'] };
test('direction : priorité au directeur même si un administrateur apparaît avant', () => {
  const dir = { _id:'dir', ecoleId:{ toString:()=> 'cossef' }, roles:['DIRECTEUR'] };
  assert.equal(choisirDirection([adminLocal,dir],'cossef','roland')._id,'dir');
});
test('direction : accepte un ADMIN de cette école en l’absence de directeur', () => {
  assert.deepEqual(choisirDirection([adminLocal],'cossef','roland'),{_id:'admin',role:'ADMIN'});
});
test('direction : refuse les comptes hors école, globaux et celui de Roland', () => {
  assert.throws(()=>choisirDirection([
    {...adminLocal,ecoleId:'autre'}, {...adminLocal,roles:['SUPER_ADMIN','ADMIN']},
    {...adminLocal,_id:'roland'}, {...adminLocal,roles:['ENSEIGNANT']},
  ],'cossef','roland'),/aucun DIRECTEUR/);
});

const { planCampagne } = require('./lib/cossef-cible.cjs');
test('campagne absente : même identifiant avant et après insertion', () => {
  const avant = planCampagne(null,'c1',sourceDemo);
  assert.equal(avant.campagneDemo,true);
  assert.deepEqual(planCampagne({_id:'c1',sourceDemo,isSynthetic:true,ouverte:false},'c1',sourceDemo),avant);
});
test('campagne existante : préserve son référentiel et ne la recrée pas', () => {
  const piecesRequises = { INSCRIPTION:{COLLEGE:[]} };
  const row = Object.freeze({_id:'locale',ouverte:true,piecesRequises});
  assert.deepEqual(planCampagne(row,'c1',sourceDemo),{campagneId:'locale',piecesRequises,campagneDemo:false});
});
test('refus de remplacer une campagne de démo ouverte ou réidentifiée', () => {
  const row = {_id:'c1',sourceDemo,isSynthetic:true,ouverte:true};
  assert.throws(()=>planCampagne(row,'c1',sourceDemo));
  assert.throws(()=>planCampagne({...row,ouverte:false},'autre',sourceDemo));
});
