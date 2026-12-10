/**
 * Ajoute des coordonnées GPS fictives mais plausibles aux écoles existantes.
 *
 * Usage :
 *   npm run school:geolocate-demo -- --dry-run
 *   npm run school:geolocate-demo
 *   npm run school:geolocate-demo -- --force
 *
 * Par défaut, seules les écoles sans couple latitude/longitude sont modifiées.
 * Les points restent explicitement "a_verifier" : ce ne sont pas des relevés
 * terrain et ils ne doivent jamais être présentés comme validés.
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose from 'mongoose';
import { DRENA_OFFICIELLES } from './data/drena-officielles';

if (process.env.NODE_ENV === 'production') {
  console.error('Refus d’exécution : NODE_ENV=production.');
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const args = new Set(process.argv.slice(2));
const DRY_RUN = args.has('--dry-run');
const FORCE = args.has('--force');

interface Centre {
  lat: number;
  lng: number;
}

const DRENA_COORDS: Record<string, Centre> = {
  ...Object.fromEntries(DRENA_OFFICIELLES.map((drena) => [
    drena.nom,
    { lat: drena.latitude, lng: drena.longitude },
  ])),
  // Compatibilité avec les écoles créées avant la séparation Bouaké 1 / 2.
  'Bouaké': { lat: 7.6905, lng: -5.0300 },
};

const VILLE_COORDS: Record<string, Centre> = {
  abidjan:       { lat: 5.3484, lng: -4.0305 },
  anyama:        { lat: 5.4946, lng: -4.0518 },
  bouake:        { lat: 7.6905, lng: -5.0300 },
  korhogo:       { lat: 9.4580, lng: -5.6296 },
  'san-pedro':   { lat: 4.7485, lng: -6.6363 },
  yamoussoukro:  { lat: 6.8276, lng: -5.2893 },
  daloa:         { lat: 6.8774, lng: -6.4502 },
  gagnoa:        { lat: 6.1319, lng: -5.9506 },
  man:           { lat: 7.4125, lng: -7.5538 },
  bondoukou:     { lat: 8.0402, lng: -2.8000 },
  danane:        { lat: 7.2596, lng: -8.1540 },
  abengourou:    { lat: 6.7297, lng: -3.4964 },
  aboissa:       { lat: 5.4678, lng: -3.2071 },
  aboisso:       { lat: 5.4678, lng: -3.2071 },
  divo:          { lat: 5.8374, lng: -5.3572 },
  odienne:       { lat: 9.5051, lng: -7.5643 },
  agboville:     { lat: 5.9280, lng: -4.2132 },
  dimbokro:      { lat: 6.6468, lng: -4.7052 },
  adzope:        { lat: 6.1069, lng: -3.8619 },
  soubre:        { lat: 5.7856, lng: -6.6083 },
  boundiali:     { lat: 9.5217, lng: -6.4865 },
  ferkessedougou:{ lat: 9.5928, lng: -5.1945 },
  seguela:       { lat: 7.9611, lng: -6.6731 },
  touba:         { lat: 8.2848, lng: -7.6819 },
  bouna:         { lat: 9.2693, lng: -3.0012 },
};

const FALLBACK_CI: Centre = { lat: 7.5400, lng: -5.5471 };

interface DemoSchool {
  _id: mongoose.Types.ObjectId;
  nom?: string | null;
  ville?: string | null;
  regionDrena?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

const School = mongoose.model<DemoSchool>(
  'GeolocateDemoSchool',
  new mongoose.Schema({}, { collection: 'schools', strict: false }),
);

function normalize(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function pseudoRandom(seed: string): () => number {
  let state = 2166136261;
  for (const char of seed) {
    state ^= char.charCodeAt(0);
    state = Math.imul(state, 16777619);
  }
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function estimate(school: {
  _id: mongoose.Types.ObjectId;
  ville?: string | null;
  regionDrena?: string | null;
}): {
  latitude: number;
  longitude: number;
  sourceGeolocalisation: string;
} {
  const city = VILLE_COORDS[normalize(school.ville)];
  const drena = school.regionDrena ? DRENA_COORDS[school.regionDrena] : undefined;
  const centre = city ?? drena ?? FALLBACK_CI;
  const source = city ? 'demo_estimee_ville' : drena ? 'demo_estimee_drena' : 'demo_estimee_ci';
  const random = pseudoRandom(school._id.toString());
  const radius = city ? 0.025 : drena ? 0.055 : 0.35;

  return {
    latitude: Number((centre.lat + (random() - 0.5) * radius).toFixed(6)),
    longitude: Number((centre.lng + (random() - 0.5) * radius).toFixed(6)),
    sourceGeolocalisation: source,
  };
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);

  const filter = FORCE
    ? {}
    : { $or: [
        { latitude: { $exists: false } },
        { latitude: null },
        { longitude: { $exists: false } },
        { longitude: null },
      ] };

  const schools = await School.find(filter)
    .select('_id nom ville regionDrena latitude longitude')
    .sort({ nom: 1 })
    .lean()
    .exec();

  console.log(`${DRY_RUN ? 'Simulation' : 'Génération'} GPS : ${schools.length} école(s) ciblée(s).`);

  if (schools.length === 0) {
    await mongoose.disconnect();
    return;
  }

  const operations = schools.map((school) => {
    const coords = estimate(school);
    console.log(`- ${school.nom ?? school._id.toString()} | ${coords.latitude}, ${coords.longitude} | ${coords.sourceGeolocalisation}`);
    return {
      updateOne: {
        filter: { _id: school._id },
        update: { $set: {
          ...coords,
          statutGeolocalisation: 'a_verifier',
        } },
      },
    };
  });

  if (!DRY_RUN) {
    const result = await School.bulkWrite(operations);
    console.log(`Mise à jour terminée : ${result.modifiedCount} école(s) modifiée(s).`);
  }

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error('Génération GPS échouée :', error instanceof Error ? error.message : error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});
