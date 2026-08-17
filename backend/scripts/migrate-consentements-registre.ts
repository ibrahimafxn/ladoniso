/**
 * MIGRATION — `Eleve.consentementImage` → collection `consentements`.
 *
 * Contexte : le droit à l'image vivait en sous-document sur la fiche élève,
 * seul rescapé des sept autorisations du dossier papier. Le registre
 * (US-INS-10) devient la source de vérité ; `Eleve.consentementImage` reste
 * entretenu comme PROJECTION pour la dizaine de lectures existantes.
 *
 * ⚠️ À JOUER AVANT le déploiement du code qui contrôle la publication.
 *
 * La galerie, le journal de vie et le portfolio interrogent désormais le
 * registre AVANT de publier une photo nominative, et refusent en l'absence
 * de consentement (fail-closed). Sans cette migration, tous les élèves dont
 * la famille avait pourtant consenti se verraient refuser la publication.
 *
 * Ordre impératif :
 *   1. Sauvegarde / snapshot Atlas.
 *   2. `--dry-run`, lecture du rapport.
 *   3. Relance sans le drapeau.
 *   4. Déploiement du code applicatif.
 *
 * Idempotent : un consentement déjà présent dans le registre n'est jamais
 * écrasé — l'écraser détruirait un historique postérieur à la migration.
 */
import * as mongoose from 'mongoose';

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const dryRun = process.argv.includes('--dry-run');

interface ConsentementImageLegacy {
  accord?: boolean;
  dateSignature?: Date;
  dateRetrait?: Date | null;
  fichierSigneUrl?: string;
}

interface EleveLegacy {
  _id: mongoose.Types.ObjectId;
  ecoleId: mongoose.Types.ObjectId;
  prenom?: string;
  nom?: string;
  consentementImage?: ConsentementImageLegacy | null;
}

async function main() {
  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db!;
  const eleves = db.collection<EleveLegacy>('eleves');
  const consentements = db.collection('consentements');

  const rapport = {
    elevesExamines: 0,
    aMigrer: 0,
    migres: 0,
    dejaPresents: 0,
    sansConsentement: 0,
    ignoresSansEcole: 0,
  };

  const curseur = eleves.find({
    consentementImage: { $ne: null, $exists: true },
  });

  for await (const eleve of curseur) {
    rapport.elevesExamines += 1;
    const legacy = eleve.consentementImage;
    if (!legacy || legacy.accord === undefined || legacy.accord === null) {
      rapport.sansConsentement += 1;
      continue;
    }
    // Un élève sans école ne peut pas être cloisonné : on le laisse en
    // évidence plutôt que de lui inventer un rattachement.
    if (!eleve.ecoleId) {
      rapport.ignoresSansEcole += 1;
      console.warn(
        `[IGNORÉ] élève ${eleve._id.toString()} sans ecoleId — à traiter à la main`,
      );
      continue;
    }

    const existant = await consentements.findOne({
      ecoleId: eleve.ecoleId,
      eleveId: eleve._id,
      type: 'DROIT_IMAGE',
    });
    if (existant) {
      rapport.dejaPresents += 1;
      continue;
    }

    rapport.aMigrer += 1;
    if (dryRun) continue;

    const dateSignature = legacy.dateSignature ?? new Date();
    // L'historique est reconstitué au plus juste : l'ancien modèle ne
    // gardait qu'une date d'octroi et une date de retrait. On n'invente pas
    // d'événements intermédiaires qui n'ont jamais été enregistrés.
    const historique: Array<Record<string, unknown>> = [
      {
        action: legacy.accord ? 'ACCORD' : 'REFUS',
        le: dateSignature,
        par: 'migration',
        documentVersion: null,
        motif: 'Repris de Eleve.consentementImage',
        preuve: legacy.fichierSigneUrl ?? null,
      },
    ];
    if (legacy.dateRetrait) {
      historique.push({
        action: 'RETRAIT',
        le: legacy.dateRetrait,
        par: 'migration',
        documentVersion: null,
        motif: 'Repris de Eleve.consentementImage',
        preuve: null,
      });
    }

    await consentements.insertOne({
      ecoleId: eleve.ecoleId,
      eleveId: eleve._id,
      dossierId: null,
      type: 'DROIT_IMAGE',
      accord: legacy.accord,
      documentCode: null,
      documentVersion: null,
      signataireResponsableId: null,
      signataireNom: null,
      dateSignature,
      preuve: legacy.fichierSigneUrl ?? null,
      dateRetrait: legacy.dateRetrait ?? null,
      motifRetrait: null,
      parametres: null,
      historique,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    rapport.migres += 1;
  }

  console.log(dryRun ? '\n=== SIMULATION ===' : '\n=== MIGRATION ===');
  console.table(rapport);
  if (dryRun) {
    console.log(
      `\n${rapport.aMigrer} consentement(s) seraient créés. Relancez sans --dry-run.`,
    );
  } else {
    console.log(
      `\n${rapport.migres} consentement(s) repris. ` +
        `Les six autres types restent NON_RENSEIGNÉS : ils n'ont jamais été collectés.`,
    );
  }

  await mongoose.disconnect();
}

main().catch(async (erreur) => {
  console.error('Échec de la migration :', erreur);
  await mongoose.disconnect();
  process.exit(1);
});
