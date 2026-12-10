import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose, { Types } from 'mongoose';
import { SchoolDocument, SchoolSchema } from '../src/schools/school.schema';
import { CampagneInscriptionDocument, CampagneInscriptionSchema } from '../src/inscriptions/campagne-inscription.schema';

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';

async function simulateYearRollover() {
  await mongoose.connect(MONGO_URI);
  console.log(`Connecté à ${MONGO_URI}`);

  const SchoolModel = mongoose.model<SchoolDocument>('School', SchoolSchema);
  const CampagneInscriptionModel = mongoose.model<CampagneInscriptionDocument>('CampagneInscription', CampagneInscriptionSchema);

  const MALI_SCHOOL_SLUG = 'ladoniso';
  const CURRENT_SCHOOL_YEAR = '2025-2026';
  const NEXT_SCHOOL_YEAR = '2026-2027';

  const maliSchool = await SchoolModel.findOne({ slug: MALI_SCHOOL_SLUG });

  if (!maliSchool) {
    console.error(`L'école avec le slug "${MALI_SCHOOL_SLUG}" n'a pas été trouvée.`);
    await mongoose.disconnect();
    return;
  }

  console.log(`École trouvée : ${maliSchool.nom} (ID: ${maliSchool._id})`);
  console.log(`Année scolaire active actuelle : ${maliSchool.anneeScolaireActive}`);

  console.log(`\n--- Début de la simulation de clôture/ouverture ---\n`);

  // 1. Clôturer la campagne d'inscription de l'année en cours
  console.log(`Clôture de la campagne ${CURRENT_SCHOOL_YEAR}...`);
  await CampagneInscriptionModel.findOneAndUpdate(
    { ecoleId: maliSchool._id, anneeScol: CURRENT_SCHOOL_YEAR },
    { $set: { ouverte: false } },
    { upsert: true }
  );
  console.log(`Campagne ${CURRENT_SCHOOL_YEAR} clôturée.`);

  // 2. Ouvrir la campagne d'inscription de la nouvelle année
  console.log(`Ouverture de la campagne ${NEXT_SCHOOL_YEAR}...`);
  await CampagneInscriptionModel.findOneAndUpdate(
    { ecoleId: maliSchool._id, anneeScol: NEXT_SCHOOL_YEAR },
    { $set: { ouverte: true } },
    { upsert: true }
  );
  console.log(`Campagne ${NEXT_SCHOOL_YEAR} ouverte.`);

  // 3. Mettre à jour l'année scolaire active de l'école
  console.log(`Mise à jour de l'année scolaire active de l'école à ${NEXT_SCHOOL_YEAR}...`);
  maliSchool.anneeScolaireActive = NEXT_SCHOOL_YEAR;
  // Assurez-vous que la nouvelle année scolaire est dans la liste
  const anneeExiste = maliSchool.anneesScolaires.some(a => a.code === NEXT_SCHOOL_YEAR);
  if (!anneeExiste) {
    maliSchool.anneesScolaires.push({
      code: NEXT_SCHOOL_YEAR,
      statut: 'active',
      dateDebut: `${parseInt(NEXT_SCHOOL_YEAR.split('-')[0])}-09-01`,
      dateFin: `${parseInt(NEXT_SCHOOL_YEAR.split('-')[1])}-07-31`,
      verrouillee: false,
      periodes: [],
    });
  }
  // Mettre à jour le statut des autres années
  maliSchool.anneesScolaires.forEach(annee => {
    if (annee.code === CURRENT_SCHOOL_YEAR) {
      annee.statut = 'cloturee';
      annee.verrouillee = true;
    } else if (annee.code === NEXT_SCHOOL_YEAR) {
      annee.statut = 'active';
      annee.verrouillee = false;
    }
  });

  await maliSchool.save();
  console.log(`Année scolaire active de l'école mise à jour à ${NEXT_SCHOOL_YEAR}.`);

  console.log(`\n--- Simulation terminée avec succès ! ---`);

  await mongoose.disconnect();
}

simulateYearRollover().catch(err => {
  console.error('Erreur lors de la simulation :', err);
  mongoose.disconnect();
  process.exit(1);
});