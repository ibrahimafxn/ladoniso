/** Tests isolés, sans lecture des secrets du poste. */
process.env.NODE_ENV = 'test';
process.env.ENCRYPTION_KEY = 'aa'.repeat(32);
const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const fabrique = require('./seed-clair-de-lune-classe.cjs');
const { images, visuel, chemin } = require('./lib/clair-de-lune-images.cjs');
const { historiqueTps } = require('./lib/clair-de-lune-historique.cjs');
const { calendrier, heure } = require('./lib/clair-de-lune-trimestre.cjs');
const { id, ecoleId, sourceDemo, sectionId, enseignantId, anneeScol } =
  fabrique;
const jour = heure('2026-12-16', '23:00');

test('les 16 couvertures se décodent en WebP et chaque date a son propre fichier', async () => {
  const dates = Object.keys(images);
  assert.equal(new Set(dates.map((date) => chemin(ecoleId, date))).size, 16);
  for (const date of dates) {
    const miniature = await require('sharp')(await visuel(date))
      .resize(80)
      .toBuffer({ resolveWithObject: true });
    assert.equal(miniature.info.format, 'webp');
    assert.equal(miniature.info.width, 80);
  }
  await assert.rejects(visuel('2026-08-31'), /Aucun visuel/);
});

test('calendrier en heure d’Abidjan, week-ends, pause, fermeture et journée en cours', () => {
  const jours = calendrier(heure('2026-12-17', '16:29'), [
    { dateDebut: new Date('2026-11-02'), dateFin: new Date('2026-11-03') },
  ]);
  assert.equal(jours[0], '2026-09-01');
  assert.equal(jours.at(-1), '2026-12-16');
  for (const date of ['2026-09-05', '2026-10-28', '2026-11-03'])
    assert(!jours.includes(date));
  assert.equal(calendrier(new Date('2027-01-01'), []).at(-1), '2026-12-17');
});

async function classe(db) {
  const ajouter = (nom, doc) =>
    db
      .collection(nom)
      .insertOne({ ecoleId, sourceDemo, isSynthetic: true, ...doc });
  await ajouter('schools', {
    _id: ecoleId,
    adminEmail: 'admin@example.invalid',
  });
  await ajouter('sections', { _id: sectionId, active: true, enseignantId });
  for (const [cle, role] of [
    ['admin', 'ADMIN'],
    ['enseignant', 'ENSEIGNANT'],
    ['atelier', 'RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE'],
    ...Array.from({ length: 8 }, (_, i) => ['parent' + i, 'PARENT']),
  ]) {
    await ajouter('users', {
      _id: id(cle),
      ecoleId: String(ecoleId),
      roles: [role],
      email:
        cle === 'admin'
          ? 'admin@example.invalid'
          : cle + '.cdl26@example.invalid',
    });
  }
  await ajouter('activites_extra_scolaires', {
    _id: id('initiation'),
    responsableId: id('atelier'),
    statut: 'active',
  });
  for (let i = 0; i < 17; i++) await ajouter('messages', {});
  for (let i = 0; i < 8; i++) {
    const eleveId = id('eleve' + i);
    await ajouter('eleves', {
      _id: eleveId,
      sectionId,
      actif: true,
      parentIds: [id('parent' + i)],
      inscritCantine: true,
      autorisations: {
        activitesSorties: true,
        retraitParPersonnesAutorisees: true,
      },
      personnesAutorisees: [{}],
    });
    for (let k = 0; k < 6; k++)
      await ajouter('acquis', {
        eleveId,
        periode: anneeScol + '-T1',
        niveau: 'acquis',
      });
    if ([0, 2, 6].includes(i)) {
      await ajouter('consentements', {
        eleveId,
        type: 'INITIATION_RELIGIEUSE',
        accord: true,
      });
      await ajouter('inscriptions_activites_extra_scolaires', {
        eleveId,
        activiteId: id('initiation'),
        statut: 'inscrit',
      });
      for (const date of ['2026-11-25', '2026-12-02', '2026-12-09'])
        await ajouter('presences_activites_extra_scolaires', {
          eleveId,
          activiteId: id('initiation'),
          date: new Date(date),
          statut: 'present',
        });
    }
    for (const date of calendrier(jour, []).filter((d) => d >= '2026-12-03')) {
      const absent = i === 7 && date === '2026-12-11';
      for (const session of ['matin', 'apres_midi'])
        await ajouter('presences', {
          eleveId,
          date: new Date(date),
          session,
          statut: absent ? 'justifie' : 'present',
        });
      await ajouter('cantine_repas', {
        eleveId,
        date,
        etat: absent ? 'absent' : 'mange',
      });
    }
    if (i === 2 || i === 4)
      await ajouter('presences', {
        eleveId,
        date: new Date(i === 2 ? '2026-12-01' : '2026-12-02'),
        session: i === 2 ? 'matin' : 'apres_midi',
        statut: 'absent',
      });
    for (let j = 0; j < 11; j++) {
      const fraisId = id('f' + i + '-' + j),
        engagementId = id('engagement' + i);
      const partiel = (i === 2 && j === 2) || (i === 1 && j === 3);
      const montantPaye = partiel ? 42500 : j < 5 || i === 0 ? 85000 : 0;
      await ajouter('frais', {
        _id: fraisId,
        eleveId,
        engagementId,
        anneeScol,
        type: 'MENSUALITE',
        montantDu: 85000,
        montantPaye,
        statut: partiel ? 'PARTIEL' : montantPaye ? 'SOLDE' : 'IMPAYE',
        dateEcheance: new Date(Date.UTC(2026, 8 + j, 5)),
      });
      if (montantPaye)
        await ajouter('paiements', {
          fraisId,
          eleveId,
          engagementId,
          montant: montantPaye,
          statut: 'CONFIRME',
          date: new Date('2026-09-01'),
          numeroRecu: String(fraisId),
        });
    }
  }
}

test('simulation, conflits, transaction, relecture des KPI et rejeu', async (t) => {
  const replica = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  t.after(async () => {
    await mongoose.disconnect();
    await replica.stop();
  });
  await mongoose.connect(replica.getUri(), {
    autoCreate: false,
    autoIndex: false,
  });
  const db = mongoose.connection.db;
  const ctx = { ...fabrique, db, jour, verifier: async () => {} };
  await classe(db);
  const projection = await historiqueTps(ctx);
  assert.equal(await db.collection('pointages').countDocuments(), 0);
  assert.equal(projection.finances.recus, 48);
  assert.equal(projection.evaluations, 48);
  await assert.rejects(historiqueTps({ ...ctx, check: true }), /incomplet/);
  const autre = { _id: id('autre'), ecoleId, date: '2026-09-01' };
  await db.collection('cantine_menus').insertOne({ ...autre });
  await assert.rejects(
    historiqueTps({ ...ctx, apply: true }),
    /hors démonstration/,
  );
  await db.collection('cantine_menus').deleteOne({ _id: autre._id });
  await db
    .collection('cantine_repas')
    .insertOne({ ...autre, eleveId: id('autreEnfant') });
  // Conflit de clé en fin d'insertion, après les deux modifications de frais.
  const collision = fabrique.series.get('paiements')[0]._id;
  await db
    .collection('paiements')
    .insertOne({ _id: collision, ecoleId: id('autreEcole') });
  await assert.rejects(historiqueTps({ ...ctx, apply: true }), /E11000/);
  assert.equal(await db.collection('pointages').countDocuments(), 0);
  assert.equal(
    await db.collection('frais').countDocuments({ statut: 'PARTIEL' }),
    2,
  );
  await db.collection('paiements').deleteOne({ _id: collision });
  assert.deepEqual(await historiqueTps({ ...ctx, apply: true }), projection);
  const sortie = { dateDebut: heure('2026-09-24', '09:00') };
  const associer = (coverMinioPath) =>
    db.collection('evenements').updateOne(sortie, { $set: { coverMinioPath } });
  assert.equal((await associer('inattendu.webp')).modifiedCount, 1);
  await assert.rejects(historiqueTps({ ...ctx, check: true }), /Ligne modifiée/);
  await associer(chemin(ecoleId, '2026-09-24'));
  assert.deepEqual(
    await historiqueTps({ ...ctx, jour: new Date('2027-01-18'), check: true }),
    projection,
  );
  // Exécuter le vrai pipeline Mongo avec échéances passées, futures et sans date.
  const { FraisService } = require('../src/frais/frais.service');
  const service = new FraisService(fabrique.modele('Frais'));
  service.getIntegriteRecouvrement = async () => ({ fiable: true });
  const ecoleTest = id('ecole-calcul');
  await db.collection('frais').insertMany(
    [
      {
        dateEcheance: new Date('2001-01-01'),
        montantPaye: 50,
        statut: 'PARTIEL',
      },
      {
        dateEcheance: new Date('2099-01-01'),
        montantPaye: 100,
        statut: 'SOLDE',
      },
      { dateEcheance: null, montantPaye: 0, statut: 'IMPAYE' },
    ].map((f) => ({ ...f, ecoleId: ecoleTest, anneeScol, montantDu: 100 })),
  );
  const bilan = await service.getDashboard(String(ecoleTest), anneeScol);
  assert.equal(bilan.totalDu, 300);
  assert.deepEqual(bilan.exigible, {
    au: bilan.exigible.au,
    du: 100,
    paye: 50,
    reste: 50,
    avances: 100,
    sansDate: 1,
    taux: 50,
  });
  const appels = await db.collection('presences').countDocuments();
  assert.deepEqual(await historiqueTps({ ...ctx, apply: true }), projection);
  assert.equal(await db.collection('presences').countDocuments(), appels);
  assert(await db.collection('cantine_repas').findOne(autre));
  const pointage = (i, date) =>
    db.collection('pointages').findOne({ eleveId: id('eleve' + i), date });
  assert.equal(await pointage(7, '2026-12-11'), null);
  assert.equal((await pointage(2, '2026-12-01')).heureArrivee, '11:45');
  assert.equal((await pointage(4, '2026-12-02')).heureDepart, '12:40');
  const message = await db
    .collection('messages')
    .findOne({ lotDemo: { $exists: true } });
  assert(!message.corps.includes('DÉMO'));
  assert(fabrique.crypto.decrypt(message.corps).startsWith('DÉMO'));
  await db
    .collection('pointages')
    .updateOne(
      { lotDemo: { $exists: true } },
      { $set: { heureDepart: '06:00' } },
    );
  await assert.rejects(
    historiqueTps({ ...ctx, check: true }),
    /Ligne modifiée/,
  );
});
