import { enregistrerCampagne } from '../src/inscriptions/configuration-campagne';
import { estAnneeScolaire } from '../src/common/validators/annee-scolaire.validator';
/**
 * Ouvre (ou ferme) la campagne d'inscription d'une école.
 *
 * Équivalent en ligne de commande du bouton « Enregistrer la campagne » de
 * l'écran Dossiers : même modèle Mongoose, même upsert `(ecoleId, anneeScol)`
 * que `DossiersService.definirCampagne`. Il existe parce que le portail
 * public est MORT tant qu'aucune campagne n'existe — et qu'une école neuve
 * n'en a aucune, sans que rien ne le signale.
 *
 * ⚠️ Ouvrir une campagne rend le formulaire d'inscription PUBLIC : les
 * familles peuvent déposer un dossier dès la seconde qui suit.
 *
 * Usage :
 *   npx ts-node scripts/ouvrir-campagne.ts <slug> <anneeScol> [--fermer] [--dry-run]
 *
 * Exemple :
 *   npx ts-node scripts/ouvrir-campagne.ts ladoniso 2026-2027 --dry-run
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose from 'mongoose';
import {
  CampagneInscription,
  CampagneInscriptionSchema,
  CampagneInscriptionDocument,
} from '../src/inscriptions/campagne-inscription.schema';

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';

const [slug, anneeScol] = process.argv
  .slice(2)
  .filter((a) => !a.startsWith('--'));
const dryRun = process.argv.includes('--dry-run');
const fermer = process.argv.includes('--fermer');

if (!slug || !estAnneeScolaire(anneeScol)) {
  console.error(
    'Usage : ouvrir-campagne.ts <slug> <AAAA-AAAA> [--fermer] [--dry-run]',
  );
  process.exit(1);
}

const SchoolSchema = new mongoose.Schema(
  {},
  { collection: 'schools', strict: false },
);

async function main() {
  await mongoose.connect(MONGO_URI, { autoCreate: false, autoIndex: false });
  const db = mongoose.connection;
  console.log(`base   : ${db.name}`);
  console.log(`mode   : ${dryRun ? 'DRY-RUN (aucune écriture)' : 'ÉCRITURE'}`);

  const School = mongoose.model('OuvrirCampagneSchool', SchoolSchema);
  const school = (await School.findOne({ slug: slug.toLowerCase() })
    .lean()
    .exec()) as { _id: mongoose.Types.ObjectId; nom?: string } | null;
  if (!school) {
    console.error(`⛔ École introuvable pour le slug « ${slug} ».`);
    process.exit(1);
  }
  console.log(`école  : ${school.nom ?? '—'} (${school._id.toString()})`);

  const Campagne = mongoose.model<CampagneInscriptionDocument>(
    CampagneInscription.name,
    CampagneInscriptionSchema,
  );

  const avant = await Campagne.findOne({
    ecoleId: school._id,
    anneeScol,
  })
    .lean()
    .exec();
  console.log(
    `avant  : ${avant ? JSON.stringify({ ouverte: avant.ouverte, typesDemandeOuverts: avant.typesDemandeOuverts, niveauxOuverts: avant.niveauxOuverts }) : 'aucune campagne'}`,
  );

  // Un changement de statut ne réinitialise ni les niveaux ni les types de demande.
  const patch = {
    ouverte: !fermer,
    ...(!avant ? { typesDemandeOuverts: ['INSCRIPTION' as const] } : {}),
  };
  if (!fermer) {
    const autres = await Campagne.find({
      ecoleId: school._id,
      anneeScol: { $ne: anneeScol },
      ouverte: true,
    }).distinct('anneeScol');
    if (autres.length)
      console.log('Campagnes qui seront mises en préparation', autres);
  }
  console.log(`patch  : ${JSON.stringify(patch)}`);

  if (dryRun) {
    console.log('✋ Dry-run : rien n’a été écrit.');
    await mongoose.disconnect();
    return;
  }

  const apres = await enregistrerCampagne(
    Campagne,
    school._id,
    anneeScol,
    patch,
  );

  console.log(
    `après  : ${JSON.stringify({ _id: apres?._id?.toString(), anneeScol: apres?.anneeScol, ouverte: apres?.ouverte, typesDemandeOuverts: apres?.typesDemandeOuverts, niveauxOuverts: apres?.niveauxOuverts })}`,
  );
  console.log(
    fermer
      ? 'Campagne fermée pour cette année.'
      : 'Campagne activée sous réserve de ses dates d’ouverture.',
  );
  await mongoose.disconnect();
}

main().catch((e: unknown) => {
  console.error('ERREUR', e instanceof Error ? e.message : String(e));
  process.exit(1);
});
