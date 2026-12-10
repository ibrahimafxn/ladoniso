/**
 * Copie une galerie de démonstration vers une autre école.
 *
 * Le script copie les objets MinIO/R2 et recrée les documents Mongo côté cible.
 * Les références section/élève sont volontairement remises à null pour ne pas
 * mélanger les périmètres multi-tenant.
 *
 * Usage:
 *   node scripts/copy-gallery-to-school.cjs --from=jin-a-school --to=hills-view-international-school
 *   node scripts/copy-gallery-to-school.cjs --from=jin-a-school --to=hills-view-international-school --fallback-from=epv-les-collinettes
 */
require('./load-env.cjs');

const path = require('node:path');
const mongoose = require('mongoose');
const Minio = require('minio');

if (process.env.NODE_ENV === 'production') {
  console.error("Refus d'exécution : NODE_ENV=production.");
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const MARKER = 'gallery-copy-to-school-2026';
const dryRun = process.argv.includes('--dry-run');

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .filter((arg) => arg.startsWith('--') && arg.includes('='))
    .map((arg) => {
      const [key, ...value] = arg.slice(2).split('=');
      return [key, value.join('=')];
    }),
);

const fromArg = args.from;
const toArg = args.to;
const fallbackFromArg = args['fallback-from'];

if (!fromArg || !toArg) {
  console.error(
    'Usage : node scripts/copy-gallery-to-school.cjs --from=<ecoleId|slug|nom> --to=<ecoleId|slug|nom> [--fallback-from=<ecoleId|slug|nom>] [--dry-run]',
  );
  process.exit(1);
}

const loose = (name, collection) =>
  mongoose.model(name, new mongoose.Schema({}, { collection, strict: false }));

const School = loose('CopyGallerySchool', 'schools');
const User = loose('CopyGalleryUser', 'users');
const GaleriePhoto = loose('CopyGalleryPhoto', 'galerie_photos');

function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} manquant.`);
  return value;
}

function createMinioClient() {
  return {
    bucket: requireEnv('MINIO_BUCKET_PHOTOS'),
    client: new Minio.Client({
      endPoint: requireEnv('MINIO_ENDPOINT'),
      port: Number(requireEnv('MINIO_PORT')),
      useSSL: process.env.MINIO_USE_SSL === 'true',
      accessKey: requireEnv('MINIO_ACCESS_KEY'),
      secretKey: requireEnv('MINIO_SECRET_KEY'),
      region: process.env.MINIO_REGION ?? 'auto',
    }),
  };
}

function slugify(value) {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function isObjectId(value) {
  return mongoose.Types.ObjectId.isValid(value);
}

async function findSchool(selector) {
  const filter = isObjectId(selector)
    ? { _id: new mongoose.Types.ObjectId(selector) }
    : {
        $or: [
          { slug: selector },
          { nom: new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') },
        ],
      };
  const school = await School.findOne(filter).lean().exec();
  if (!school) throw new Error(`École introuvable: ${selector}`);
  return school;
}

async function findStaffUser(schoolId) {
  const staff = await User.findOne({
    $or: [{ ecoleId: schoolId.toString() }, { ecoleId: schoolId }],
    roles: { $in: ['DIRECTEUR', 'ADMIN', 'ENSEIGNANT'] },
  })
    .sort({ createdAt: 1 })
    .lean()
    .exec();
  return staff?._id?.toString() ?? schoolId.toString();
}

async function findSourcePhotos(sourceSchoolId) {
  return GaleriePhoto.find({ ecoleId: sourceSchoolId })
    .sort({ createdAt: 1, _id: 1 })
    .lean()
    .exec();
}

function targetObjectPath(targetSchoolId, sourcePhoto, index) {
  const originalName =
    path.basename(sourcePhoto.minioPath || '') || `${String(index + 1).padStart(2, '0')}.png`;
  const extension = path.extname(originalName) || '.png';
  const base = path.basename(originalName, extension) || `image-${index + 1}`;
  const albumSlug = slugify(sourcePhoto.album || 'galerie');
  return `${targetSchoolId}/galerie/copied-demo/${albumSlug}/${String(index + 1).padStart(2, '0')}-${slugify(base)}${extension}`;
}

function withTimeout(promise, label, ms = 20_000) {
  let timer;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label}: timeout ${ms}ms`)), ms);
    }),
  ]);
}

function serverSideCopyObject(client, bucket, sourcePath, targetPath) {
  return new Promise((resolve, reject) => {
    const conditions = new Minio.CopyConditions();
    client.copyObject(
      bucket,
      targetPath,
      `/${bucket}/${sourcePath}`,
      conditions,
      (error, data) => (error ? reject(error) : resolve(data)),
    );
  });
}

async function copyObject(client, bucket, sourcePath, targetPath) {
  await withTimeout(
    serverSideCopyObject(client, bucket, sourcePath, targetPath),
    `Copie ${sourcePath}`,
  );
}

async function main() {
  await mongoose.connect(MONGO_URI);

  const requestedSource = await findSchool(fromArg);
  const targetSchool = await findSchool(toArg);
  if (requestedSource._id.toString() === targetSchool._id.toString()) {
    throw new Error('La source et la cible doivent être deux écoles différentes.');
  }

  let sourceSchool = requestedSource;
  let sourcePhotos = await findSourcePhotos(requestedSource._id);
  let fallbackUsed = false;

  if (sourcePhotos.length === 0 && fallbackFromArg) {
    sourceSchool = await findSchool(fallbackFromArg);
    sourcePhotos = await findSourcePhotos(sourceSchool._id);
    fallbackUsed = true;
  }

  if (sourcePhotos.length === 0) {
    throw new Error(
      `Aucune photo de galerie trouvée pour ${requestedSource.nom}.` +
        (fallbackFromArg ? ` Le fallback ${fallbackFromArg} est vide aussi.` : ''),
    );
  }

  const uploadedBy = await findStaffUser(targetSchool._id);
  const existingCopiedPhotos = await GaleriePhoto.find({
    ecoleId: targetSchool._id,
    sourceDemo: MARKER,
  })
    .select({ minioPath: 1 })
    .lean()
    .exec();

  const documents = sourcePhotos.map((photo, index) => {
    const createdAt = new Date(Date.now() - (sourcePhotos.length - index) * 60_000);
    return {
      ecoleId: targetSchool._id,
      sectionId: null,
      eleveId: null,
      album: photo.album || 'Galerie',
      minioPath: targetObjectPath(targetSchool._id.toString(), photo, index),
      legende: photo.legende || null,
      uploadedBy,
      sourceDemo: MARKER,
      requestedSourceSchoolId: requestedSource._id,
      copiedFromSchoolId: sourceSchool._id,
      copiedFromPhotoId: photo._id,
      copiedFromPath: photo.minioPath,
      fallbackSourceUsed: fallbackUsed,
      createdAt,
      updatedAt: createdAt,
    };
  });

  console.log(`Source demandée : ${requestedSource.nom} (${requestedSource._id})`);
  if (fallbackUsed) {
    console.log(`Fallback utilisé : ${sourceSchool.nom} (${sourceSchool._id})`);
  }
  console.log(`Cible : ${targetSchool.nom} (${targetSchool._id})`);
  console.log(`Photos à copier : ${documents.length}`);

  if (dryRun) {
    console.log(`[dry-run] ${existingCopiedPhotos.length} ancienne(s) copie(s) seraient remplacées.`);
    await mongoose.disconnect();
    return;
  }

  const { client, bucket } = createMinioClient();
  if (!(await client.bucketExists(bucket))) {
    await client.makeBucket(bucket, process.env.MINIO_REGION ?? 'auto');
  }

  for (const photo of existingCopiedPhotos) {
    if (!photo.minioPath) continue;
    try {
      await client.removeObject(bucket, photo.minioPath);
    } catch (error) {
      console.warn(`Objet cible non supprimé (${photo.minioPath}) : ${error.message}`);
    }
  }

  for (const [index, document] of documents.entries()) {
    console.log(
      `Copie ${index + 1}/${documents.length}: ${document.copiedFromPath} -> ${document.minioPath}`,
    );
    await copyObject(client, bucket, document.copiedFromPath, document.minioPath);
  }

  await GaleriePhoto.deleteMany({ ecoleId: targetSchool._id, sourceDemo: MARKER });
  await GaleriePhoto.insertMany(documents);

  console.log(`${documents.length} photo(s) copiée(s) dans la galerie HILLS.`);
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error('Copie galerie — échec :', error.message);
  try {
    await mongoose.disconnect();
  } catch {}
  process.exit(1);
});
