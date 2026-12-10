import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose, { Types } from 'mongoose';

/**
 * Seed additif SIGE Locaux & Infrastructures pour La Coccinelle Montessori.
 *
 * Usage:
 *   npm run seed:coccinelle-sige-locaux -- [ecoleId|nom] [--dry-run]
 */

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const DEFAULT_SELECTOR = 'coccinelle montessori';
const MARKER = 'coccinelle-sige-locaux-2025-2026';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const selector = args.find((arg) => !arg.startsWith('--')) ?? DEFAULT_SELECTOR;

const School = mongoose.model('CoccinelleSigeSchool', new mongoose.Schema({}, { collection: 'schools', strict: false }));
const Section = mongoose.model('CoccinelleSigeSection', new mongoose.Schema({}, { collection: 'sections', strict: false }));
const Facility = mongoose.model('CoccinelleSigeFacility', new mongoose.Schema({}, { collection: 'facilities', strict: false }));

type LeanDoc = Record<string, any> & { _id: Types.ObjectId };
type FacilitySeedDoc = Record<string, any> & { ecoleId: Types.ObjectId; nom: string };

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function schoolQueryFromSelector(value: string): Record<string, unknown> {
  if (Types.ObjectId.isValid(value)) {
    return { _id: new Types.ObjectId(value) };
  }

  return { nom: new RegExp(escapeRegex(value), 'i') };
}

async function resolveSchool(): Promise<LeanDoc> {
  const school = await School.findOne(schoolQueryFromSelector(selector)).lean<LeanDoc>().exec();
  if (!school) {
    throw new Error(`Etablissement introuvable: ${selector}`);
  }
  return school;
}

function usageFromSection(niveau: string): string {
  return ['TPS', 'PS', 'MS', 'GS'].includes(niveau) ? 'pedagogique' : 'pedagogique';
}

function capacityFromSection(section: LeanDoc): number {
  return Number(section.capacite ?? 30);
}

function classEquipments(section: LeanDoc) {
  const capacity = capacityFromSection(section);
  const isMaternelle = ['TPS', 'PS', 'MS', 'GS'].includes(String(section.niveau));
  const tableBancs = Math.max(8, Math.ceil(capacity / (isMaternelle ? 4 : 2)));

  return [
    { nom: isMaternelle ? 'Tables Montessori' : 'Table-banc', quantite: tableBancs, etat: 'bon' },
    { nom: 'Tableau', quantite: 1, etat: 'bon' },
    { nom: 'Armoire pédagogique', quantite: 1, etat: 'bon' },
    { nom: 'Ventilateur', quantite: 2, etat: 'bon' },
    ...(isMaternelle ? [{ nom: 'Tapis Montessori', quantite: 6, etat: 'bon' }] : []),
  ];
}

function classFacility(section: LeanDoc): FacilitySeedDoc {
  return {
    ecoleId: section.ecoleId,
    nom: `Salle ${section.nom}`,
    type: 'salle_classe',
    sousType: 'dur',
    usage: usageFromSection(section.niveau),
    superficie: ['TPS', 'PS', 'MS', 'GS'].includes(String(section.niveau)) ? 42 : 48,
    capacite: capacityFromSection(section),
    etat: 'bon',
    equipements: classEquipments(section).map((item) => item.nom),
    equipementsDetails: classEquipments(section),
    site: 'Site principal',
    commentaires: `Local pédagogique affecté à ${section.nom}`,
    actif: true,
    sourceDemo: MARKER,
  };
}

function generalFacilities(ecoleId: Types.ObjectId): FacilitySeedDoc[] {
  return [
    {
      ecoleId,
      nom: 'Bureau direction',
      type: 'bureau',
      sousType: 'dur',
      usage: 'administratif',
      superficie: 24,
      capacite: 4,
      etat: 'bon',
      equipements: ['Ordinateur', 'Imprimante', 'Armoire'],
      equipementsDetails: [
        { nom: 'Ordinateur', quantite: 1, etat: 'bon' },
        { nom: 'Imprimante', quantite: 1, etat: 'bon' },
        { nom: 'Armoire', quantite: 2, etat: 'bon' },
      ],
      site: 'Site principal',
      commentaires: 'Bureau administratif principal',
      actif: true,
      sourceDemo: MARKER,
    },
    {
      ecoleId,
      nom: 'Bloc sanitaire filles',
      type: 'bloc_sanitaire',
      sousType: 'dur',
      usage: 'sanitaire',
      superficie: 20,
      capacite: null,
      etat: 'acceptable',
      equipements: ['Toilettes filles', 'Lavabos', "Point d'eau"],
      equipementsDetails: [
        { nom: 'Toilettes filles', quantite: 4, etat: 'acceptable' },
        { nom: 'Lavabos', quantite: 3, etat: 'bon' },
        { nom: "Point d'eau", quantite: 1, etat: 'bon' },
      ],
      site: 'Site principal',
      commentaires: 'Bloc sanitaire séparé pour les filles',
      actif: true,
      sourceDemo: MARKER,
    },
    {
      ecoleId,
      nom: 'Bloc sanitaire garçons',
      type: 'bloc_sanitaire',
      sousType: 'dur',
      usage: 'sanitaire',
      superficie: 20,
      capacite: null,
      etat: 'acceptable',
      equipements: ['Toilettes garçons', 'Lavabos', "Point d'eau"],
      equipementsDetails: [
        { nom: 'Toilettes garçons', quantite: 4, etat: 'acceptable' },
        { nom: 'Lavabos', quantite: 3, etat: 'bon' },
        { nom: "Point d'eau", quantite: 1, etat: 'bon' },
      ],
      site: 'Site principal',
      commentaires: 'Bloc sanitaire séparé pour les garçons',
      actif: true,
      sourceDemo: MARKER,
    },
    {
      ecoleId,
      nom: 'Cour principale et aire de jeux',
      type: 'cour',
      sousType: 'dur',
      usage: 'autre',
      superficie: 520,
      capacite: null,
      etat: 'bon',
      equipements: ['Aire de jeux', 'Clôture', 'Point d\'eau'],
      equipementsDetails: [
        { nom: 'Aire de jeux', quantite: 1, etat: 'bon' },
        { nom: 'Clôture', quantite: 1, etat: 'bon' },
        { nom: "Point d'eau", quantite: 1, etat: 'bon' },
      ],
      site: 'Site principal',
      commentaires: 'Cour clôturée avec aire de jeux',
      actif: true,
      sourceDemo: MARKER,
    },
    {
      ecoleId,
      nom: 'Bibliothèque',
      type: 'bibliotheque',
      sousType: 'dur',
      usage: 'pedagogique',
      superficie: 36,
      capacite: 30,
      etat: 'bon',
      equipements: ['Rayonnages', 'Coin lecture', 'Tables'],
      equipementsDetails: [
        { nom: 'Rayonnages', quantite: 5, etat: 'bon' },
        { nom: 'Coin lecture', quantite: 1, etat: 'bon' },
        { nom: 'Tables', quantite: 6, etat: 'bon' },
      ],
      site: 'Site principal',
      commentaires: 'Espace lecture partagé',
      actif: true,
      sourceDemo: MARKER,
    },
    {
      ecoleId,
      nom: 'Salle informatique',
      type: 'autre',
      sousType: 'dur',
      usage: 'pedagogique',
      superficie: 32,
      capacite: 24,
      etat: 'bon',
      equipements: ['Ordinateur', 'Connexion Internet', 'Électricité'],
      equipementsDetails: [
        { nom: 'Ordinateur', quantite: 12, etat: 'bon' },
        { nom: 'Connexion Internet', quantite: 1, etat: 'acceptable' },
        { nom: 'Électricité', quantite: 1, etat: 'bon' },
      ],
      site: 'Site principal',
      commentaires: 'Salle informatique mutualisée',
      actif: true,
      sourceDemo: MARKER,
    },
  ];
}

async function upsertFacility(doc: FacilitySeedDoc, write: boolean): Promise<'created' | 'existing'> {
  const existing = await Facility.findOne({ ecoleId: doc.ecoleId, nom: doc.nom, actif: true }).lean().exec();
  if (existing) return 'existing';

  if (write) {
    await Facility.create(doc);
  }
  return 'created';
}

async function seed(): Promise<void> {
  await mongoose.connect(MONGO_URI);

  const school = await resolveSchool();
  const ecoleId = school._id;
  const sections = await Section.find({ ecoleId, active: true }).sort({ niveau: 1, nom: 1 }).lean<LeanDoc[]>().exec();
  const docs = [
    ...sections.map((section) => classFacility(section)),
    ...generalFacilities(ecoleId),
  ];
  let created = 0;
  let existing = 0;

  console.log(`${dryRun ? '[dry-run] ' : ''}Etablissement: ${school.nom ?? ecoleId} (${ecoleId})`);

  for (const doc of docs) {
    const result = await upsertFacility(doc, !dryRun);
    if (result === 'created') created += 1;
    if (result === 'existing') existing += 1;
    console.log(`- ${doc.nom}: ${result === 'created' ? (dryRun ? 'creerait' : 'cree') : 'deja present'}`);
  }

  console.log('\nRecapitulatif');
  console.table({ created, existing, total: docs.length });
}

seed()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
