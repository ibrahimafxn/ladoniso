// Exécution depuis backend avec --env-file=../.env. Simulation sauf option --apply.
const { readFileSync } = require('node:fs');
const { MongoClient, ObjectId } = require('mongodb');

async function installer() {
  const { ecoleId, slug, pays, groupes } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const fonctions = Object.entries(groupes).flatMap(([groupe, items]) =>
    Object.entries(items).map(([code, libelle]) => ({ groupe, code, libelle })));
  if (!ObjectId.isValid(ecoleId) || typeof slug !== 'string' || typeof pays !== 'string' ||
      !fonctions.length || new Set(fonctions.map(f => f.code)).size !== fonctions.length ||
      fonctions.some(f => !/^[A-Z][A-Z0-9_]{0,63}$/.test(f.code) || !f.groupe.trim() ||
        typeof f.libelle !== 'string' || !f.libelle.trim())) throw Error('Catalogue invalide');
  const client = new MongoClient(process.env.MONGO_URI, { serverSelectionTimeoutMS: 8000 });
  try {
    const schools = client.db().collection('schools');
    const scope = { _id: new ObjectId(ecoleId), slug, pays };
    const lire = () => schools.findOne(scope, { projection: { fonctionsPersonnel: 1 } });
    const ecole = await lire();
    if (!ecole) throw Error('Établissement cible non identifié');
    const existantes = ecole.fonctionsPersonnel ?? [];
    const ajout = fonctions.filter(f => !existantes.some(g => g.code === f.code));
    console.log(slug, ajout.length, 'fonctions à ajouter');
    if (!process.argv.includes('--apply')) return;
    if (ajout.length) {
      const result = await schools.updateOne({
        ...scope, fonctionsPersonnel: ecole.fonctionsPersonnel ?? { $exists: false },
      }, { $push: { fonctionsPersonnel: { $each: ajout } } });
      if (!result.matchedCount) throw Error('Catalogue modifié entre-temps. Relancer la vérification.');
    }
    const final = (await lire()).fonctionsPersonnel;
    if (!fonctions.every(f => final.filter(g => g.code === f.code && g.libelle === f.libelle && g.groupe === f.groupe).length === 1))
      throw Error('Vérifier les codes et libellés existants.');
    console.log(slug, fonctions.length, 'fonctions vérifiées');
  } finally { await client.close(); }
}
installer().catch(err => { console.error(err.name, err.message); process.exitCode = 1; });
