'use strict';
const assert = require('node:assert/strict');
const { createHash, randomBytes } = require('node:crypto');
const { anneeScol, sourceDemo, arret, construire, bilan, classes, creneaux } = require('./lib/cossef.cjs');
const { peupler } = require('./lib/cossef-documents.cjs');
const catalogue = require('./catalogues/cossef.json');

async function main(args) {
  const options = new Set(args);
  for (const arg of options) assert(['--apply','--check','--validate','--preview','--html'].includes(arg), 'Option inconnue');
  assert(options.size <= 1, 'Choisir un seul mode');
  if (options.has('--html')) {
    const html = await require('./lib/cossef-apercu.cjs').apercu();
    require('node:fs').writeFileSync('DONISO_COSSEF.html',html,{flag:'wx'});
    return console.log('Aperçu créé : DONISO_COSSEF.html');
  }
  const eleves = construire();
  const stats = bilan(eleves);
  console.table(stats.classes);
  console.log({ ...stats, classes:stats.classes.length, creneauxRoland:creneaux.filter(x=>!x.m).length });
  if (options.has('--preview')) return;
  const { creerLot, crypto } = require('./seed-clair-de-lune-classe.cjs');
  assert.notEqual(process.env.NODE_ENV,'production','Refus en production');
  const { galerie, verifierMedias } = require('./lib/cossef-galerie.cjs');
  const { verifierLot, verifierFinances } = require('./lib/cossef-controles.cjs');
  const { chiffrerDossier } = require('../src/inscriptions/dossier-chiffrement');
  const { transitionAutorisee } = require('../src/inscriptions/dossier-scolarite.schema');
  const mongoose = require('mongoose');
  const { hash } = require('bcryptjs');
  const { ObjectId } = mongoose.Types;
  const ecoleId = new ObjectId(catalogue.ecoleId);
  const id = key => new ObjectId(createHash('sha256').update(sourceDemo+'/'+key).digest('hex').slice(0,24));
  const scope = { ecoleId, anneeScol };
  const campagnePour = row => require('./lib/cossef-cible.cjs').planCampagne(row,id('campagne'),sourceDemo);
  const apply = options.has('--apply');
  const validation = options.has('--validate');
  const dbOptions = { autoCreate:false, autoIndex:false, serverSelectionTimeoutMS:10000 };
  try {
    if (!validation) {
      const { choisirUri, verifierCible } = require('./lib/cossef-cible.cjs');
      await mongoose.connect(choisirUri(process.env), dbOptions);
      verifierCible(process.env, mongoose.connection.name, catalogue);
      console.log('Cible COSSEF', mongoose.connection.name, catalogue.ecoleId,
        process.env.COSSEF_DEMO_URI ? 'COSSEF_DEMO_URI' : 'MONGO_URI');
      if (apply) assert.equal(process.env.COSSEF_CONFIRM, mongoose.connection.name + ':cossef:2026-2027',
        'Confirmer explicitement la base, le slug et l’année.');
    }
    const db = mongoose.connection.db;
    async function contexte(session) {
      const school = await db.collection('schools').findOne({ _id:ecoleId, slug:catalogue.slug,
        pays:catalogue.pays, anneeScolaireActive:anneeScol }, {session});
      assert(school,'COSSEF Mali ou année active incorrecte');
      const where = { ecoleId:String(ecoleId), roles:'ENSEIGNANT', prenom:/\broland\b/i };
      if (process.env.COSSEF_ROLAND_ID) where._id = new ObjectId(process.env.COSSEF_ROLAND_ID);
      const profs = await db.collection('users').find(where,{session,projection:{_id:1,fonctionPersonnel:1}}).toArray();
      assert.equal(profs.length,1,'Roland introuvable ou ambigu : préciser COSSEF_ROLAND_ID');
      const prof = profs[0];
      if (prof.fonctionPersonnel) assert.match(prof.fonctionPersonnel,/math/i,'Fonction de Roland incompatible');
      const responsables = await db.collection('users').find({
        ecoleId: { $in: [String(ecoleId), ecoleId] },
        roles: { $in: ['DIRECTEUR', 'ADMIN'] },
      }, { session, projection: { _id:1, ecoleId:1, roles:1 } }).sort({ _id:1 }).toArray();
      const directeur = require('./lib/cossef-cible.cjs').choisirDirection(responsables, ecoleId, prof._id);
      if (!session) console.log('Direction COSSEF identifiée', directeur.role);
      const campagne = await db.collection('campagnes_inscription').findOne(scope,{session});
      if (!session) console.log(campagne ? 'Campagne existante conservée' :
        'Campagne absente : création prévue en mode fermé avec --apply uniquement');
      const autre = {ecoleId,sourceDemo:{$ne:sourceDemo}};
      assert(!await db.collection('cantine_menus').findOne({...autre,date:{$in:eleves[0].presences.map(p=>p.jour)}},{session}),
        'Des menus existent déjà pour ces dates. Utiliser une base de démonstration isolée.');
      assert(!await db.collection('activites_extra_scolaires').findOne({...autre,nom:require('./lib/cossef-vie.cjs').club},{session}),
        'Nom du club déjà utilisé');
      const sections = await db.collection('sections').find({ ...scope,sourceDemo:{$ne:sourceDemo},
        nom:{$in:classes.map(c=>c.nom)} },{session}).toArray();
      assert.equal(sections.length,0,'Nom de classe déjà utilisé hors scénario');
      const planning = await db.collection('emploi_du_temps').find({ ecoleId,enseignantId:prof._id,
        sourceDemo:{$ne:sourceDemo} },{session}).toArray();
      for (const ligne of planning) {
        if (ligne.semaine && (ligne.semaine<'2026-10-05' || ligne.semaine>'2026-12-14')) continue;
        assert(!creneaux.some(x=>x.m===0 && x.jour===ligne.jour &&
          x.heureDebut<ligne.heureFin && ligne.heureDebut<x.heureFin),
          'Roland a déjà un cours sur ce créneau. Aucun remplacement.');
      }
      return { roland:prof._id, direction:directeur._id, ...campagnePour(campagne) };
    }
    const ctx = validation ? { roland:id('roland'),direction:id('direction'),...campagnePour(null) } :
      await contexte();
    const lot = creerLot({ ecoleId, sourceDemo, jour:arret, id });
    if (ctx.campagneDemo) {
      lot.ajouter('CampagneInscription','campagne',{
        anneeScol, ouverte:false, typesDemandeOuverts:['INSCRIPTION'],
        niveauxOuverts:[...new Set(classes.map(c=>c.niveau))],
        fraisInscription:{ INSCRIPTION:eleves[0].frais[0].montantDu },
        piecesRequises:{}, createdAt:new Date('2026-09-01T08:00:00Z'),
      });
    }
    const contexteLot = { ...ctx, ecoleId, id, ajouter:lot.ajouter };
    const medias = galerie(contexteLot);
    await peupler(eleves,{ ...contexteLot, chiffrer:s=>crypto.encrypt(s),
      proteger:d=>chiffrerDossier(d,crypto),
      motDePasse:()=>hash(randomBytes(32).toString('hex'),10) });
    await require('./lib/cossef-pieces.cjs').piecesDossiers(lot.series.get('dossiers_scolarite'),contexteLot,medias);
    for (const doc of lot.documents) await doc.validate();
    const { series } = lot;
    verifierFinances(series.get('frais'),series.get('paiements'));
    for (const d of series.get('dossiers_scolarite'))
      for (const t of d.historique) assert(transitionAutorisee(t.de,t.vers), d.numeroDossier);
    console.log(Object.fromEntries([...series].map(([k,v])=>[k,v.length])));
    console.log('Objets MinIO prévus',medias.length);
    if (validation) return console.log('Validation des modèles sans base terminée.');

    async function inspecter(session) {
      const existant = new Map();
      for (const [collection,rows] of series) {
        const lignes = await db.collection(collection).find({ecoleId:rows[0].ecoleId,sourceDemo},{session}).toArray();
        if (lignes.length) existant.set(collection,lignes);
      }
      if (!existant.size) return false;
      verifierLot(series,existant);
      return true;
    }
    if (await inspecter()) {
      if (options.has('--check') || apply) await verifierMedias(medias,false);
      return console.log('Lot présent et contrôlé. Aucune modification.');
    }
    assert(!options.has('--check'),'Lot absent');
    if (!apply) return console.log('Simulation terminée. Aucune écriture.');
    const bucket = process.env.MINIO_BUCKET_PHOTOS;
    assert(bucket && process.env.COSSEF_CONFIRM_BUCKET===bucket, 'Confirmer le bucket MinIO de démonstration');
    const hello = await db.admin().command({ hello: 1 });
    assert(hello.setName || hello.msg === 'isdbgrid',
      'MongoDB doit accepter les transactions. Aucun média transféré.');
    await verifierMedias(medias,true);
    await mongoose.connection.transaction(async session=>{
      assert.deepEqual(await contexte(session),ctx,'Contexte modifié depuis la simulation');
      if (await inspecter(session)) return;
      for (const [collection,rows] of series)
        await db.collection(collection).insertMany(rows,{session});
      assert(await inspecter(session));
    });
    assert(await inspecter());
    console.log('COSSEF : insertion contrôlée et confirmée.');
  } finally { await mongoose.disconnect(); }
}
main(process.argv.slice(2)).catch(error=>{
  console.error(error.name, error.code || '', error.message.replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[URI]').slice(0,280));
  process.exitCode = 1;
});
