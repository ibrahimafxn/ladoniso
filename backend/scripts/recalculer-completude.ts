/**
 * RATTRAPAGE — initialise `Eleve.completude` sur les fiches existantes.
 *
 * Le score est calculé à chaque écriture, mais les élèves déjà en base n'en
 * ont jamais reçu. Sans ce rattrapage, la vue école les compterait tous à
 * 0 % : elle annoncerait « aucun dossier tenu » le jour du déploiement, ce
 * qui est faux et décourageant.
 *
 * Idempotent : recalcule à partir de l'état courant, sans jamais rien
 * détruire. Peut être rejoué autant de fois que nécessaire — notamment après
 * une évolution du barème.
 *
 * Usage :
 *   npx ts-node scripts/recalculer-completude.ts --dry-run
 *   npx ts-node scripts/recalculer-completude.ts
 */
import * as mongoose from 'mongoose';
import { calculerCompletude } from '../src/completude/completude.calcul';

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const dryRun = process.argv.includes('--dry-run');

async function main() {
  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db!;
  const eleves = db.collection('eleves');
  const sections = db.collection('sections');
  const pieces = db.collection('pieces_justificatives');

  // Le niveau conditionne l'applicabilité des habitudes de crèche : le lire
  // une fois pour toutes évite une requête par élève.
  const niveauParSection = new Map<string, string>();
  for (const s of await sections
    .find({}, { projection: { niveau: 1 } })
    .toArray()) {
    niveauParSection.set(String(s._id), s.niveau as string);
  }

  // Les pièces sont créées AU DÉPÔT, quand le dossier n'a pas encore d'élève :
  // elles restaient donc orphelines pour toujours après l'inscription. Un
  // élève sans pièce obligatoire voit tout le domaine PIÈCES sortir de son
  // dénominateur — son score paraît excellent parce qu'on a cessé de compter
  // ce qui lui manque. On répare le lien AVANT de recalculer quoi que ce soit.
  const dossiers = mongoose.connection.db!.collection('dossiers_scolarite');
  let rattachees = 0;
  for (const dossier of await dossiers
    .find({ eleveId: { $ne: null } }, { projection: { eleveId: 1 } })
    .toArray()) {
    if (dryRun) {
      rattachees += await pieces.countDocuments({
        dossierId: dossier._id,
        eleveId: null,
      });
      continue;
    }
    const res = await pieces.updateMany(
      { dossierId: dossier._id, eleveId: null },
      { $set: { eleveId: dossier.eleveId } },
    );
    rattachees += res.modifiedCount ?? 0;
  }

  const tous = await eleves.find({}).toArray();
  const repartition = { complets: 0, aCompleter: 0, bloques: 0 };
  let ecrits = 0;

  for (const eleve of tous) {
    const obligatoires = await pieces
      .find(
        { eleveId: eleve._id, obligatoire: true },
        { projection: { libelle: 1, statut: 1 } },
      )
      .toArray();

    const resultat = calculerCompletude({
      eleve: eleve as never,
      niveau: eleve.sectionId
        ? (niveauParSection.get(String(eleve.sectionId)) ?? null)
        : null,
      pieces: obligatoires.map((p) => ({
        libelle: String(p.libelle),
        validee: p.statut === 'VALIDEE' || p.statut === 'REPORTEE',
      })),
    });

    if (resultat.score >= 100) repartition.complets += 1;
    else repartition.aCompleter += 1;
    if (resultat.bloquants > 0) repartition.bloques += 1;

    if (!dryRun) {
      await eleves.updateOne(
        { _id: eleve._id },
        {
          $set: {
            completude: {
              score: resultat.score,
              bloquants: resultat.bloquants,
              calculeLe: new Date(),
            },
          },
        },
      );
      ecrits += 1;
    }
  }

  const moyenne = tous.length
    ? Math.round(
        (repartition.complets * 100 + repartition.aCompleter * 0) / tous.length,
      )
    : 0;

  console.log(dryRun ? '— SIMULATION —' : '— APPLIQUÉ —');
  console.log(`pièces rattachées : ${rattachees}`);
  console.log(`élèves examinés   : ${tous.length}`);
  console.log(`dossiers complets : ${repartition.complets}`);
  console.log(`à compléter       : ${repartition.aCompleter}`);
  console.log(`dont bloqués      : ${repartition.bloques}`);
  console.log(`part de complets  : ${moyenne} %`);
  if (!dryRun) console.log(`scores écrits     : ${ecrits}`);

  await mongoose.disconnect();
}

main().catch((erreur) => {
  console.error('Rattrapage interrompu :', erreur);
  process.exit(1);
});
