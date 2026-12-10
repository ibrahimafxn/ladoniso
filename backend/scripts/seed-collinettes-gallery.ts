/**
 * Galerie photoréaliste de démonstration — EPV Les Collinettes.
 *
 * Les personnes visibles dans les images sont fictives. Le script remplace
 * uniquement les anciens médias de démonstration et conserve les photos
 * réellement téléversées par les utilisateurs.
 *
 * Usage :
 *   npm run seed:collinettes-galerie
 *   npm run seed:collinettes-galerie -- --dry-run
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import mongoose, { Types } from 'mongoose';
import * as Minio from 'minio';

if (process.env.NODE_ENV === 'production') {
  console.error('Refus d execution: NODE_ENV=production.');
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const SCHOOL_SLUG = 'epv-les-collinettes';
const MARKER = 'collinettes-gallery-ai-2026';
const ASSET_DIR = resolve(__dirname, '../assets/collinettes-gallery');
const dryRun = process.argv.includes('--dry-run');

const School = mongoose.model(
  'CollinettesGallerySchool',
  new mongoose.Schema({}, { collection: 'schools', strict: false }),
);
const User = mongoose.model(
  'CollinettesGalleryUser',
  new mongoose.Schema({}, { collection: 'users', strict: false }),
);
const Section = mongoose.model(
  'CollinettesGallerySection',
  new mongoose.Schema({}, { collection: 'sections', strict: false }),
);
const GaleriePhoto = mongoose.model(
  'CollinettesGalleryPhoto',
  new mongoose.Schema({}, { collection: 'galerie_photos', strict: false }),
);

type SchoolDoc = { _id: Types.ObjectId; nom: string; slug?: string };
type SectionDoc = { _id: Types.ObjectId; niveau?: string; nom?: string };
type UserDoc = { _id: Types.ObjectId };
type ExistingPhoto = { minioPath?: string };

type GalleryAsset = {
  file: string;
  album: string;
  legende: string;
  niveau: string;
  capturedAt: string;
};

const ASSETS: GalleryAsset[] = [
  {
    file: 'lecture-partagee.png',
    album: 'Lecture et découverte',
    legende: 'Lecture partagée et découverte d’un album en petit groupe.',
    niveau: 'CE1',
    capturedAt: '2026-04-14T09:15:00.000Z',
  },
  {
    file: 'atelier-arts-plastiques.png',
    album: 'Ateliers créatifs',
    legende:
      'Peinture et collage : les élèves développent leur créativité ensemble.',
    niveau: 'GS',
    capturedAt: '2026-05-07T10:30:00.000Z',
  },
  {
    file: 'relais-sportif.png',
    album: 'Sport et motricité',
    legende:
      'Relais sportif dans la cour, autour de l’entraide et du plaisir de bouger.',
    niveau: 'CM2',
    capturedAt: '2026-05-22T08:45:00.000Z',
  },
  {
    file: 'jardin-pedagogique.png',
    album: 'Jardin pédagogique',
    legende:
      'Plantation et arrosage au jardin pour apprendre à prendre soin du vivant.',
    niveau: 'CP1',
    capturedAt: '2026-06-11T15:20:00.000Z',
  },
];

function createMinioClient(): { client: Minio.Client; bucket: string } {
  const endpoint = process.env.MINIO_ENDPOINT;
  const port = process.env.MINIO_PORT;
  const accessKey = process.env.MINIO_ACCESS_KEY;
  const secretKey = process.env.MINIO_SECRET_KEY;
  const bucket = process.env.MINIO_BUCKET_PHOTOS;

  if (!endpoint || !port || !accessKey || !secretKey || !bucket) {
    throw new Error(
      'Variables MinIO manquantes: MINIO_ENDPOINT, MINIO_PORT, MINIO_ACCESS_KEY, MINIO_SECRET_KEY et MINIO_BUCKET_PHOTOS sont requises.',
    );
  }

  return {
    client: new Minio.Client({
      endPoint: endpoint,
      port: Number(port),
      useSSL: process.env.MINIO_USE_SSL === 'true',
      accessKey,
      secretKey,
      region: process.env.MINIO_REGION ?? 'auto',
    }),
    bucket,
  };
}

async function loadAssets(): Promise<Map<string, Buffer>> {
  const buffers = new Map<string, Buffer>();
  for (const asset of ASSETS) {
    const buffer = await readFile(resolve(ASSET_DIR, asset.file));
    const hasPngSignature = buffer
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    if (!hasPngSignature)
      throw new Error(`${asset.file} n est pas un fichier PNG valide.`);
    buffers.set(asset.file, buffer);
  }
  return buffers;
}

async function main(): Promise<void> {
  const assetBuffers = await loadAssets();
  await mongoose.connect(MONGO_URI);

  const school = (await School.findOne({
    $or: [{ slug: SCHOOL_SLUG }, { nom: /^EPV Les Collinettes$/i }],
  })
    .lean()
    .exec()) as SchoolDoc | null;
  if (!school) {
    throw new Error(
      'EPV Les Collinettes introuvable. Lancez d abord le seed de l ecole.',
    );
  }

  const schoolId = school._id;
  const schoolIdString = schoolId.toString();
  const [sections, staff] = await Promise.all([
    Section.find({ ecoleId: schoolId }).lean().exec() as Promise<SectionDoc[]>,
    User.findOne({
      $or: [{ ecoleId: schoolIdString }, { ecoleId: schoolId }],
      roles: { $in: ['DIRECTEUR', 'ADMIN', 'ENSEIGNANT'] },
    })
      .sort({ createdAt: 1 })
      .lean()
      .exec() as Promise<UserDoc | null>,
  ]);

  const sectionsByLevel = new Map(
    sections
      .filter((section) => section.niveau)
      .map((section) => [section.niveau, section]),
  );
  const uploadedBy = staff?._id.toString() ?? schoolIdString;
  const objectPaths = new Set(
    ASSETS.map(
      (asset) => `${schoolIdString}/galerie/collinettes-ia/${asset.file}`,
    ),
  );

  const fakeMediaFilter = {
    ecoleId: schoolId,
    $or: [
      { sourceDemo: { $exists: true } },
      {
        $and: [
          { minioPath: new RegExp(`^${schoolIdString}/galerie/`) },
          { legende: /clich[eé]\s+\d+$/i },
        ],
      },
    ],
  };
  const existingFakePhotos = (await GaleriePhoto.find(fakeMediaFilter)
    .select({ minioPath: 1 })
    .lean()
    .exec()) as ExistingPhoto[];

  const documents = ASSETS.map((asset) => {
    const createdAt = new Date(asset.capturedAt);
    return {
      ecoleId: schoolId,
      sectionId: sectionsByLevel.get(asset.niveau)?._id ?? null,
      eleveId: null,
      album: asset.album,
      minioPath: `${schoolIdString}/galerie/collinettes-ia/${asset.file}`,
      legende: asset.legende,
      uploadedBy,
      sourceDemo: MARKER,
      isSynthetic: true,
      generationMethod: 'OpenAI imagegen',
      sourceAsset: asset.file,
      createdAt,
      updatedAt: createdAt,
    };
  });

  if (dryRun) {
    console.log(`[dry-run] ${school.nom}: ${documents.length} images prêtes.`);
    console.log(
      `[dry-run] ${existingFakePhotos.length} ancien(s) média(s) de démonstration seraient remplacés.`,
    );
    await mongoose.disconnect();
    return;
  }

  const { client, bucket } = createMinioClient();
  if (!(await client.bucketExists(bucket))) {
    await client.makeBucket(bucket, process.env.MINIO_REGION ?? 'auto');
  }

  for (const photo of existingFakePhotos) {
    if (!photo.minioPath || objectPaths.has(photo.minioPath)) continue;
    try {
      await client.removeObject(bucket, photo.minioPath);
    } catch (error) {
      console.warn(`Média MinIO non supprimé (${photo.minioPath}):`, error);
    }
  }

  for (const document of documents) {
    const buffer = assetBuffers.get(document.sourceAsset);
    if (!buffer)
      throw new Error(`Asset absent de la mémoire: ${document.sourceAsset}`);
    await client.putObject(bucket, document.minioPath, buffer, buffer.length, {
      'Content-Type': 'image/png',
      'X-Amz-Meta-Synthetic': 'true',
    });
  }

  await GaleriePhoto.deleteMany(fakeMediaFilter);
  await GaleriePhoto.insertMany(documents);

  console.log(`Galerie mise à jour pour ${school.nom}.`);
  console.log(
    `${documents.length} images photoréalistes IA publiées dans ${documents.length} albums.`,
  );
  console.log(
    `${existingFakePhotos.length} ancien(s) média(s) de démonstration remplacés.`,
  );
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error('Seed galerie EPV Les Collinettes — échec:', error);
  try {
    await mongoose.disconnect();
  } catch {}
  process.exit(1);
});
