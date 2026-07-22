/**
 * Galerie photoréaliste de démonstration — Ladonisô.
 *
 * Les personnes visibles dans les images sont fictives. Par défaut, le script
 * remplace uniquement les anciens médias de démonstration et conserve les
 * photos réellement téléversées par les utilisateurs.
 *
 * Usage :
 *   npm run seed:ladoniso-galerie
 *   npm run seed:ladoniso-galerie -- --dry-run
 *   npm run seed:ladoniso-galerie -- --replace-all
 */
import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import mongoose, { Types } from 'mongoose';
import * as Minio from 'minio';

if (process.env.NODE_ENV === 'production') {
  console.error('Refus d execution: NODE_ENV=production.');
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const SCHOOL_SELECTORS = [
  { slug: 'ladoniso' },
  { slug: 'ladoniso-bamako' },
  { nom: /ladoni\s*-?\s*s[oô]/i },
  { adminEmail: /ladoniso/i },
];
const MARKER = 'ladoniso-gallery-ai-2026';
const ASSET_DIR = resolve(__dirname, '../assets/ladoniso-gallery');
const dryRun = process.argv.includes('--dry-run');
const replaceAll = process.argv.includes('--replace-all');

const School = mongoose.model(
  'LadonisoGallerySchool',
  new mongoose.Schema({}, { collection: 'schools', strict: false }),
);
const User = mongoose.model(
  'LadonisoGalleryUser',
  new mongoose.Schema({}, { collection: 'users', strict: false }),
);
const Section = mongoose.model(
  'LadonisoGallerySection',
  new mongoose.Schema({}, { collection: 'sections', strict: false }),
);
const Eleve = mongoose.model(
  'LadonisoGalleryEleve',
  new mongoose.Schema({}, { collection: 'eleves', strict: false }),
);
const GaleriePhoto = mongoose.model(
  'LadonisoGalleryPhoto',
  new mongoose.Schema({}, { collection: 'galerie_photos', strict: false }),
);

type SchoolDoc = { _id: Types.ObjectId; nom: string; slug?: string };
type SectionDoc = { _id: Types.ObjectId; nom?: string; niveau?: string };
type UserDoc = { _id: Types.ObjectId };
type EleveDoc = {
  _id: Types.ObjectId;
  prenom?: string;
  nom?: string;
  sectionId?: Types.ObjectId;
  actif?: boolean;
};
type ExistingPhoto = { minioPath?: string };

type GalleryAsset = {
  file: string;
  album: string;
  legende: string;
  niveau: string | null;
  capturedAt: string;
  birthday?: boolean;
};

const ASSETS: GalleryAsset[] = [
  {
    file: 'accueil-matin.png',
    album: 'Accueil du matin',
    legende:
      'Accueil individualisé : chaque enfant démarre la journée en confiance.',
    niveau: 'NIDO+',
    capturedAt: '2026-10-05T08:05:00.000Z',
  },
  {
    file: 'motricite-cour.png',
    album: 'Motricité en plein air',
    legende:
      'Parcours moteur dans la cour pour développer équilibre, coordination et confiance.',
    niveau: 'TPS',
    capturedAt: '2026-10-12T09:25:00.000Z',
  },
  {
    file: 'lecture-contee.png',
    album: 'Lecture contée',
    legende:
      'Lecture en petit groupe : écoute, vocabulaire et plaisir des histoires.',
    niveau: 'MS',
    capturedAt: '2026-10-19T10:10:00.000Z',
  },
  {
    file: 'atelier-creatif.png',
    album: 'Atelier créatif',
    legende:
      'Peinture et collage pour manipuler, coopérer et exprimer sa créativité.',
    niveau: 'PS',
    capturedAt: '2026-11-06T10:40:00.000Z',
  },
  {
    file: 'anniversaire-awa-traore.png',
    album: 'Anniversaires',
    legende:
      'Anniversaire en classe : un moment de joie partagé avec les camarades.',
    niveau: 'MS',
    capturedAt: '2026-11-18T15:15:00.000Z',
    birthday: true,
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
    if (!hasPngSignature) {
      throw new Error(`${asset.file} n est pas un fichier PNG valide.`);
    }
    buffers.set(asset.file, buffer);
  }
  return buffers;
}

function schoolScope(schoolId: Types.ObjectId): Record<string, unknown>[] {
  return [{ ecoleId: schoolId }, { ecoleId: schoolId.toString() }];
}

function firstName(eleve: EleveDoc | null): string | null {
  return eleve?.prenom?.trim() || null;
}

async function findBirthdayStudent(
  schoolId: Types.ObjectId,
): Promise<EleveDoc | null> {
  const namedStudent = (await Eleve.findOne({
    $or: schoolScope(schoolId),
    prenom: /^Awa$/i,
    nom: /^Traore$/i,
  })
    .lean()
    .exec()) as EleveDoc | null;
  if (namedStudent) return namedStudent;

  return (await Eleve.findOne({
    $or: schoolScope(schoolId),
    actif: { $ne: false },
  })
    .sort({ createdAt: 1, _id: 1 })
    .lean()
    .exec()) as EleveDoc | null;
}

async function main(): Promise<void> {
  const assetBuffers = await loadAssets();
  await mongoose.connect(MONGO_URI);

  const school = (await School.findOne({ $or: SCHOOL_SELECTORS })
    .lean()
    .exec()) as SchoolDoc | null;
  if (!school) {
    throw new Error('École Ladonisô introuvable.');
  }

  const schoolId = school._id;
  const schoolIdString = schoolId.toString();
  const [sections, staff, birthdayStudent] = await Promise.all([
    Section.find({ $or: schoolScope(schoolId) }).lean().exec() as Promise<
      SectionDoc[]
    >,
    User.findOne({
      $or: schoolScope(schoolId),
      roles: { $in: ['DIRECTEUR', 'ADMIN', 'ENSEIGNANT'] },
    })
      .sort({ createdAt: 1 })
      .lean()
      .exec() as Promise<UserDoc | null>,
    findBirthdayStudent(schoolId),
  ]);

  const sectionsByLevel = new Map(
    sections
      .filter((section) => section.niveau)
      .map((section) => [section.niveau, section]),
  );
  const uploadedBy = staff?._id.toString() ?? schoolIdString;
  const objectPaths = new Set(
    ASSETS.map((asset) => `${schoolIdString}/galerie/ladoniso-ia/${asset.file}`),
  );

  const replacementFilter = replaceAll
    ? { ecoleId: schoolId }
    : {
        ecoleId: schoolId,
        $or: [
          { sourceDemo: { $exists: true } },
          { minioPath: new RegExp(`^${schoolIdString}/galerie/ladoniso-ia/`) },
          {
            $and: [
              { minioPath: new RegExp(`^${schoolIdString}/galerie/`) },
              { legende: /clich[eé]\s+\d+$/i },
            ],
          },
        ],
      };

  const existingPhotos = (await GaleriePhoto.find(replacementFilter)
    .select({ minioPath: 1 })
    .lean()
    .exec()) as ExistingPhoto[];

  const birthdayLabel = firstName(birthdayStudent) ?? 'un élève';
  const documents = ASSETS.map((asset) => {
    const createdAt = new Date(asset.capturedAt);
    const sectionId = asset.birthday
      ? (birthdayStudent?.sectionId ?? sectionsByLevel.get(asset.niveau ?? '')?._id ?? null)
      : (sectionsByLevel.get(asset.niveau ?? '')?._id ?? null);

    return {
      ecoleId: schoolId,
      sectionId,
      eleveId: asset.birthday ? (birthdayStudent?._id ?? null) : null,
      album: asset.album,
      minioPath: `${schoolIdString}/galerie/ladoniso-ia/${asset.file}`,
      legende: asset.birthday
        ? `Anniversaire de ${birthdayLabel} : un moment de joie partagé avec les camarades.`
        : asset.legende,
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
      `[dry-run] ${existingPhotos.length} ancien(s) média(s) seraient remplacés.`,
    );
    console.log(
      `[dry-run] Anniversaire rattaché à: ${
        birthdayStudent
          ? `${birthdayStudent.prenom ?? ''} ${birthdayStudent.nom ?? ''}`.trim()
          : 'aucun élève trouvé'
      }.`,
    );
    await mongoose.disconnect();
    return;
  }

  const { client, bucket } = createMinioClient();
  if (!(await client.bucketExists(bucket))) {
    await client.makeBucket(bucket, process.env.MINIO_REGION ?? 'auto');
  }

  for (const photo of existingPhotos) {
    if (!photo.minioPath || objectPaths.has(photo.minioPath)) continue;
    try {
      await client.removeObject(bucket, photo.minioPath);
    } catch (error) {
      console.warn(`Média MinIO non supprimé (${photo.minioPath}):`, error);
    }
  }

  for (const document of documents) {
    const buffer = assetBuffers.get(document.sourceAsset);
    if (!buffer) {
      throw new Error(`Asset absent de la mémoire: ${document.sourceAsset}`);
    }
    await client.putObject(bucket, document.minioPath, buffer, buffer.length, {
      'Content-Type': 'image/png',
      'X-Amz-Meta-Synthetic': 'true',
    });
  }

  await GaleriePhoto.deleteMany(replacementFilter);
  await GaleriePhoto.insertMany(documents);

  console.log(`Galerie mise à jour pour ${school.nom}.`);
  console.log(
    `${documents.length} images photoréalistes IA publiées dans ${documents.length} albums.`,
  );
  console.log(`${existingPhotos.length} ancien(s) média(s) remplacés.`);
  console.log(
    `Anniversaire rattaché à: ${
      birthdayStudent
        ? `${birthdayStudent.prenom ?? ''} ${birthdayStudent.nom ?? ''}`.trim()
        : 'aucun élève trouvé'
    }.`,
  );
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error('Seed galerie Ladonisô — échec:', error);
  try {
    await mongoose.disconnect();
  } catch {}
  process.exit(1);
});
