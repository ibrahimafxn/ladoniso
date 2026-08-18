/**
 * RATTRAPAGE — archive la promotion laissée active par une clôture antérieure.
 *
 * Jusqu'à ce correctif, `clotureAnnee` retirait le `sectionId` des élèves
 * sans les archiver. Comme l'élève ne porte pas d'année scolaire — c'est sa
 * section qui la porte — la promotion clôturée restait comptée comme
 * l'effectif de l'école : « 160 actifs · 0 archivé » au lendemain d'une
 * clôture, avec les alertes de sécurité et les « nouveaux inscrits » qui
 * allaient avec.
 *
 * Règle appliquée : est archivé tout élève ACTIF qui n'est rattaché à AUCUNE
 * section active de l'année scolaire en cours. C'est exactement l'état que la
 * clôture aurait dû produire.
 *
 * Réversible : la réinscription depuis un dossier repose `actif: true` en même
 * temps que la nouvelle section. Un directeur peut aussi réactiver une fiche
 * à la main (PATCH /eleves/:id).
 *
 * Idempotent : rejouable sans effet supplémentaire.
 *
 * ATTENTION — un élève inscrit cette année mais pas ENCORE affecté à une
 * classe entre dans le critère. C'est un état transitoire légitime en cours
 * d'année : le script distingue les deux populations à l'affichage, et
 * n'écrit RIEN sans `--appliquer`. Contrairement aux autres rattrapages du
 * dépôt, la simulation est ici le défaut — l'opération touche toute une
 * promotion.
 *
 * Usage :
 *   npx ts-node scripts/archiver-cohorte-cloturee.ts
 *   npx ts-node scripts/archiver-cohorte-cloturee.ts --ecole=<ObjectId|slug>
 *   npx ts-node scripts/archiver-cohorte-cloturee.ts --annee=2026-2027 --appliquer
 */
import * as mongoose from 'mongoose';

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const dryRun = !process.argv.includes('--appliquer');

function argument(nom: string): string | null {
  const brut = process.argv.find((a) => a.startsWith(`--${nom}=`));
  return brut ? brut.slice(nom.length + 3) : null;
}

async function main() {
  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db!;
  const ecoles = db.collection('schools');
  const sections = db.collection('sections');
  const eleves = db.collection('eleves');

  const filtreEcole = argument('ecole');
  const anneeForcee = argument('annee');

  const selection = filtreEcole
    ? {
        $or: [
          ...(mongoose.Types.ObjectId.isValid(filtreEcole)
            ? [{ _id: new mongoose.Types.ObjectId(filtreEcole) }]
            : []),
          { slug: filtreEcole },
        ],
      }
    : {};

  const toutes = await ecoles.find(selection).toArray();
  if (toutes.length === 0) {
    console.error('Aucune école ne correspond à la sélection.');
    await mongoose.disconnect();
    process.exit(1);
  }

  console.log(dryRun ? '— SIMULATION —' : '— APPLIQUÉ —');
  let totalArchives = 0;

  for (const ecole of toutes) {
    const active =
      anneeForcee ??
      (ecole.anneeScolaireActive as string | undefined) ??
      (
        ecole.anneesScolaires as { code: string; statut: string }[] | undefined
      )?.find((a) => a.statut === 'active')?.code;

    if (!active) {
      console.log(
        `${ecole.nom ?? ecole._id} : aucune année active configurée — ignorée.`,
      );
      continue;
    }

    const sectionsCourantes = await sections
      .find(
        { ecoleId: ecole._id, anneeScol: active, active: true },
        { projection: { _id: 1 } },
      )
      .toArray();
    const idsCourants = sectionsCourantes.map((s) => s._id);

    // `$nin` couvre d'un coup les trois cas : aucun `sectionId`, `sectionId`
    // nul, et `sectionId` pointant vers une section d'une année révolue.
    const critere = {
      ecoleId: ecole._id,
      actif: true,
      sectionId: { $nin: idsCourants },
    };

    const concernes = await eleves.countDocuments(critere);
    if (concernes === 0) {
      console.log(`${ecole.nom ?? ecole._id} (${active}) : rien à archiver.`);
      continue;
    }

    // Distinguées à l'affichage : « sans classe » peut aussi être un
    // nouvel inscrit en attente d'affectation, que l'on archiverait à tort
    // si le script était lancé en cours d'année.
    const sansClasse = await eleves.countDocuments({
      ...critere,
      $or: [{ sectionId: { $exists: false } }, { sectionId: null }],
    });

    if (!dryRun) {
      await eleves.updateMany(critere, {
        $unset: { sectionId: '' },
        $set: { actif: false },
      });
    }
    totalArchives += concernes;
    console.log(
      `${ecole.nom ?? ecole._id} (${active}) : ${concernes} élève(s) ` +
        `${dryRun ? 'seraient archivés' : 'archivés'} — ` +
        `dont ${sansClasse} sans classe et ${concernes - sansClasse} ` +
        `rattachés à une année révolue — ` +
        `${sectionsCourantes.length} section(s) courante(s).`,
    );
  }

  console.log(`\nTotal : ${totalArchives} élève(s).`);
  if (dryRun && totalArchives > 0) {
    console.log(
      'Simulation. Vérifiez la ventilation ci-dessus, puis relancez avec --appliquer.',
    );
  }

  await mongoose.disconnect();
}

main().catch((erreur) => {
  console.error('Rattrapage interrompu :', erreur);
  process.exit(1);
});
