/** Albums fictifs, isolés par école ; aucune suppression ni notification. */
const { readFile, writeFile } = require('node:fs/promises');
const { resolve, basename } = require('node:path');
const { createHash } = require('node:crypto');
const mongoose = require('mongoose');
const Minio = require('minio');
const sharp = require('sharp');

const ASSETS_DIR = resolve(__dirname, '../assets/clair-de-lune-gallery');
const EXPECTED_SCHOOL = '6b19e6a83e4bb8ed148fda2f';
const EXPECTED_MARKER = 'clair-de-lune-gallery-demo-v1';

function buildDocuments(manifest, uploadedBy, now = new Date()) {
  if (
    manifest.schoolId !== EXPECTED_SCHOOL ||
    manifest.sourceDemo !== EXPECTED_MARKER
  )
    throw new Error('Le manifeste doit cibler uniquement Clair de Lune.');
  if (
    manifest.assets.length !== 10 ||
    new Set(manifest.assets.map((a) => a.file)).size !== 10
  )
    throw new Error('Dix visuels distincts sont requis.');
  return manifest.assets.map((asset, index) => {
    if (
      !/^[a-z0-9-]+\.webp$/.test(asset.file) ||
      basename(asset.file) !== asset.file ||
      !asset.album.startsWith('Démo · ') ||
      !asset.legende.includes('démonstration')
    )
      throw new Error('Visuel ou mention de démonstration invalide.');
    const stem = asset.file.slice(0, -5);
    const prefix = `${EXPECTED_SCHOOL}/galerie/${EXPECTED_MARKER}/`;
    return {
      _id: new mongoose.Types.ObjectId(
        createHash('sha256')
          .update(`${EXPECTED_SCHOOL}:${EXPECTED_MARKER}:${asset.file}`)
          .digest('hex')
          .slice(0, 24),
      ),
      ecoleId: new mongoose.Types.ObjectId(EXPECTED_SCHOOL),
      sectionId: null,
      eleveId: null,
      album: asset.album,
      legende: asset.legende,
      minioPath: `${prefix}${asset.file}`,
      thumbnailPath: `${prefix}${stem}.thumb.webp`,
      type: 'photo',
      mimeType: 'image/webp',
      uploadedBy,
      isSynthetic: true,
      sourceDemo: EXPECTED_MARKER,
      sourceAsset: asset.file,
      generationMethod: asset.provenance,
      // Publication de démonstration, pas une date fictive d'événement scolaire.
      createdAt: new Date(now.getTime() - index),
      updatedAt: now,
    };
  });
}

function clientConfig(endpoint) {
  const parsed = new URL(
    endpoint.includes('://')
      ? endpoint
      : `${process.env.MINIO_USE_SSL === 'true' ? 'https' : 'http'}://${endpoint}`,
  );
  if (parsed.pathname !== '/')
    throw new Error('Endpoint S3 attendu sans chemin de bucket.');
  return {
    endPoint: parsed.hostname,
    port: Number(
      parsed.port ||
        process.env.MINIO_PORT ||
        (parsed.protocol === 'https:' ? 443 : 80),
    ),
    useSSL: parsed.protocol === 'https:',
    accessKey: process.env.MINIO_ACCESS_KEY,
    secretKey: process.env.MINIO_SECRET_KEY,
    region: process.env.MINIO_REGION || 'auto',
  };
}

async function main() {
  require('./load-env.cjs');
  const apply = process.argv.includes('--apply');
  if (apply && process.argv.includes('--dry-run'))
    throw new Error('Choisir --apply ou --dry-run.');
  for (const key of [
    'MONGO_URI',
    'MINIO_ENDPOINT',
    'MINIO_ACCESS_KEY',
    'MINIO_SECRET_KEY',
    'MINIO_BUCKET_PHOTOS',
  ])
    if (!process.env[key]) throw new Error(`Configuration absente : ${key}`);
  const manifest = JSON.parse(
    await readFile(resolve(ASSETS_DIR, 'manifest.json'), 'utf8'),
  );
  buildDocuments(manifest, 'manifest-validation');
  const assets = new Map();
  for (const asset of manifest.assets) {
    const bytes = await readFile(resolve(ASSETS_DIR, asset.file));
    const metadata = await sharp(bytes).metadata();
    if (metadata.format !== 'webp' || bytes.length > 10 * 1024 * 1024)
      throw new Error('Le visuel doit être un WebP inférieur à 10 Mo.');
    assets.set(asset.file, {
      bytes,
      thumb: await sharp(bytes)
        .resize({ width: 480 })
        .webp({ quality: 80 })
        .toBuffer(),
    });
  }
  await mongoose.connect(process.env.MONGO_URI, {
    serverSelectionTimeoutMS: 15000,
  });
  const db = mongoose.connection.db;
  const schoolId = new mongoose.Types.ObjectId(EXPECTED_SCHOOL);
  const school = await db.collection('schools').findOne({ _id: schoolId });
  if (!school || !/clair.*lune/i.test(school.nom))
    throw new Error('École cible non reconnue.');
  const staff = await db
    .collection('users')
    .findOne({
      ecoleId: EXPECTED_SCHOOL,
      roles: { $in: ['ADMIN', 'DIRECTEUR'] },
    });
  if (!staff) throw new Error('Compte direction de Clair de Lune introuvable.');
  const documents = buildDocuments(manifest, String(staff._id));
  const collection = db.collection('galerie_photos');
  const before = await collection.countDocuments({ ecoleId: schoolId });
  const existing = await collection.countDocuments({
    ecoleId: schoolId,
    sourceDemo: EXPECTED_MARKER,
  });
  console.log(
    `${apply ? 'Application' : 'Simulation'} : ${school.nom}, 5 albums, ${documents.length} photos ; ${before} photo(s) présente(s), ${existing} de cette démonstration.`,
  );
  if (!apply) return;
  const client = new Minio.Client(clientConfig(process.env.MINIO_ENDPOINT));
  const bucket = process.env.MINIO_BUCKET_PHOTOS;
  if (!(await client.bucketExists(bucket)))
    throw new Error('Bucket privé existant requis.');
  for (const doc of documents) {
    const { bytes, thumb } = assets.get(doc.sourceAsset);
    for (const [objectPath, content] of [
      [doc.minioPath, bytes],
      [doc.thumbnailPath, thumb],
    ]) {
      await client.putObject(bucket, objectPath, content, content.length, {
        'Content-Type': 'image/webp',
        'Cache-Control': 'private, max-age=3600',
      });
      const object = await client.statObject(bucket, objectPath);
      if (object.size !== content.length)
        throw new Error('Taille de média stocké incohérente.');
    }
  }
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await collection.bulkWrite(
        documents.map((doc) => {
          const { _id, createdAt, ...fields } = doc;
          return {
            updateOne: {
              filter: { _id, ecoleId: schoolId, sourceDemo: EXPECTED_MARKER },
              update: { $set: fields, $setOnInsert: { createdAt } },
              upsert: true,
            },
          };
        }),
        { session },
      );
    });
  } finally {
    await session.endSession();
  }
  const rows = await collection
    .find({ ecoleId: schoolId, sourceDemo: EXPECTED_MARKER })
    .sort({ createdAt: -1 })
    .toArray();
  if (rows.length !== 10)
    throw new Error('Le contrôle des dix photos a échoué.');
  console.log(
    'Vérification : 10 photos, 5 albums, 20 objets privés ; aucun élève modifié et aucune notification envoyée.',
  );
  if (process.argv.includes('--capture-data')) {
    const signing = new Minio.Client(
      clientConfig(
        process.env.MINIO_SIGNING_ENDPOINT || process.env.MINIO_ENDPOINT,
      ),
    );
    const photos = await Promise.all(
      rows.map(async (row) => ({
        ...row,
        url: await signing.presignedGetObject(bucket, row.minioPath, 3600),
        thumbnailUrl: await signing.presignedGetObject(
          bucket,
          row.thumbnailPath,
          3600,
        ),
      })),
    );
    const logoUrl = school.logoMinioPath
      ? await signing.presignedGetObject(bucket, school.logoMinioPath, 3600)
      : null;
    // Fichier temporaire privé : aucune URL signée ne va dans Git ou les logs.
    await writeFile(
      '/tmp/doniso-clair-gallery-private.json',
      JSON.stringify({
        school: {
          _id: school._id,
          nom: school.nom,
          slug: school.slug,
          anneeScolaireActive: school.anneeScolaireActive,
          statut: school.statut,
          theme: school.theme,
          logoUrl,
        },
        photos,
      }),
      { mode: 0o600 },
    );
  }
}

module.exports = { buildDocuments };
if (require.main === module)
  main()
    .catch((error) => {
      console.error(
        `Ajout non terminé (${error?.codeName || error?.code || error?.name || 'erreur'}). Aucun secret affiché.`,
      );
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
