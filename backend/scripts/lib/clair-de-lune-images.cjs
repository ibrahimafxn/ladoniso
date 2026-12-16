/** Couvertures des seuls événements fictifs de TPS. Aucun remplacement ni envoi. */
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { resolve } = require('node:path');
const mongoose = require('mongoose');
const sharp = require('sharp');
const { acteurs } = require('./clair-de-lune-vie.cjs');
const { isSchoolAssetPath } = require('../../src/upload/school-asset-path');

const images = {
  '2026-09-01': 'agenda/accueil-doudous',
  '2026-09-10': 'agenda/cafe-familles',
  '2026-09-18': 'lecture-partagee',
  '2026-09-24': 'jardin-pedagogique',
  '2026-10-07': 'agenda/conte-tambour',
  '2026-10-15': 'lecture-bibliotheque',
  '2026-10-22': 'parcours-cerceaux',
  '2026-11-06': 'agenda/marche-fruits',
  '2026-11-19': 'petits-explorateurs',
  '2026-11-27': 'agenda/cafe-familles',
  '2026-12-04': 'atelier-couleurs',
  '2026-12-14': 'agenda/chant-noel',
  '2026-12-16': 'noel-tps',
  '2026-12-17': 'agenda/chant-noel',
  '2027-01-05': 'agenda/accueil-doudous',
  '2027-01-22': 'arts-plastiques',
};
const dateDe = (e) => e.dateDebut.toISOString().slice(0, 10);
const chemin = (ecoleId, date) =>
  ecoleId + '/agenda/demo-tps-' + date + '.webp';

async function visuel(date) {
  const nom = images[date];
  assert(nom, 'Aucun visuel prévu pour ' + date);
  const base = resolve(__dirname, '../../assets/clair-de-lune-gallery', nom);
  const buffer =
    nom === 'noel-tps'
      ? await sharp(base + '.svg')
          .webp()
          .toBuffer()
      : await readFile(base + '.webp');
  const meta = await sharp(buffer).metadata();
  assert(
    meta.format === 'webp' && meta.width >= 640 && meta.width > meta.height,
    'Image invalide ' + nom,
  );
  return buffer;
}

async function illustrer(ctx) {
  const {
    db,
    ecoleId,
    sourceDemo,
    sectionId,
    enseignantId,
    id,
    apply,
    stockage,
    modele,
  } = ctx;
  const scope = {
    ecoleId,
    sourceDemo,
    sectionId,
    isSynthetic: true,
    creePar: enseignantId,
    destinataires: 'section',
  };
  const evenements = db.collection('evenements');
  async function lire(session) {
    await acteurs(ctx, session);
    const liste = await evenements.find(scope, { session }).toArray();
    assert.equal(
      liste.length,
      21,
      'Installer le trimestre avant les couvertures',
    );
    assert.equal(new Set(liste.map(dateDe)).size, 21);
    for (const ev of liste) {
      const date = dateDe(ev);
      const prefix = ev.lotDemo ? 'historique-tps-t1-v1/' : '';
      assert(
        ev.titre.startsWith('DÉMO · ') &&
          ev._id.equals(id(prefix + 'agenda-' + date)),
        'Événement inattendu',
      );
      const path = chemin(ecoleId, date);
      assert(isSchoolAssetPath(path, String(ecoleId), 'agenda'));
      if (ev.coverMinioPath)
        assert.equal(
          ev.coverMinioPath,
          path,
          'Couverture personnalisée, arrêt sans remplacement',
        );
      else assert(images[date], 'Événement sans illustration disponible');
    }
    return liste;
  }
  const liste = await lire();
  const ajouts = liste.filter((ev) => !ev.coverMinioPath);
  const fichiers = new Map();
  for (const ev of ajouts)
    fichiers.set(chemin(ecoleId, dateDe(ev)), await visuel(dateDe(ev)));
  console.log({
    evenements: liste.length,
    existantes: liste.length - ajouts.length,
    aIllustrer: ajouts.length,
  });
  if (!apply && ajouts.length) return console.log('Simulation sans écriture.');
  // Chemin stable par date. Un fichier orphelin ne peut être repris que si ses octets sont identiques.
  for (let i = 0; i < liste.length; i += 4) {
    await Promise.all(
      liste.slice(i, i + 4).map(async (ev) => {
        const path = chemin(ecoleId, dateDe(ev));
        const buffer = fichiers.get(path);
        if (!(await stockage.objectExists(path))) {
          assert(apply && buffer, 'Couverture existante introuvable');
          await stockage.uploadFile(path, buffer, 'image/webp');
        }
        const flux = await stockage.getObjectStream(path);
        const contenu = [];
        for await (const morceau of flux) contenu.push(morceau);
        const relu = Buffer.concat(contenu);
        if (buffer)
          assert(buffer.equals(relu), 'Contenu différent, aucun remplacement');
        assert.equal((await sharp(relu).metadata()).format, 'webp');
      }),
    );
  }
  if (ajouts.length)
    await mongoose.connection.transaction(async (session) => {
      await lire(session);
      for (const ev of ajouts) {
        const resultat = await evenements.updateOne(
          {
            ...scope,
            _id: ev._id,
            dateDebut: ev.dateDebut,
            titre: ev.titre,
            coverMinioPath: null,
          },
          {
            $set: {
              coverMinioPath: chemin(ecoleId, dateDe(ev)),
              updatedAt: new Date(),
            },
          },
          { session },
        );
        assert.equal(
          resultat.modifiedCount,
          1,
          'Événement modifié pendant le transfert',
        );
      }
    });
  const { AgendaService } = require('../../src/agenda/agenda.service');
  const {
    SectionAccessService,
  } = require('../../src/sections/section-access.service');
  const agenda = new AgendaService(
    modele('Evenement'),
    modele('Eleve'),
    new SectionAccessService(modele('Section')),
    stockage,
  );
  for (const [role, cle] of [
    ['ENSEIGNANT', 'enseignant'],
    ['PARENT', 'parent0'],
  ]) {
    const visibles = await agenda.findByEcole(
      String(ecoleId),
      undefined,
      undefined,
      { userId: String(id(cle)), roles: [role] },
    );
    const attendus = liste.filter((e) => role !== 'PARENT' || e.visibleParents);
    const couverts = visibles.filter((e) =>
      liste.some((l) => l._id.equals(e._id)),
    );
    assert.equal(couverts.length, attendus.length);
    assert(
      couverts.every(
        (e) => e.coverUrl && attendus.some((l) => l._id.equals(e._id)),
      ),
    );
    console.log(role, couverts.length, 'couvertures accessibles');
  }
}
module.exports = { illustrer, chemin, visuel, images };
