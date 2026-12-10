/**
 * Pousse un fichier image dans MinIO comme logo d'une école, puis met à jour
 * son `logoMinioPath` en base.
 *
 * Usage :
 *   npm run school:set-logo -- <selecteur> <chemin/vers/image.svg|png|jpg>
 *
 * Le sélecteur peut être :
 *   - un ObjectId (24 hex)
 *   - un fragment du nom (insensible à la casse) — défaut: "coccinelle montessori"
 *
 * Exemples :
 *   npm run school:set-logo -- "coccinelle" ../frontend/src/assets/icons/coccinelle.svg
 *   npm run school:set-logo -- 65f1ab23... ./logo.png
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import * as fs from 'fs';
import * as path from 'path';
import * as Minio from 'minio';
import mongoose, { Schema, Types } from 'mongoose';

if (process.env.NODE_ENV === 'production') {
  console.error('Refus d execution: NODE_ENV=production.');
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';

const args = process.argv.slice(2);
const selectorArg = args[0] ?? 'coccinelle montessori';
const fileArg     = args[1];

if (!fileArg) {
  console.error('Usage: npm run school:set-logo -- <selecteur> <chemin/image>');
  process.exit(1);
}

const filePath = path.resolve(fileArg);
if (!fs.existsSync(filePath)) {
  console.error(`Fichier introuvable: ${filePath}`);
  process.exit(1);
}

const ext = path.extname(filePath).slice(1).toLowerCase();
const mimeMap: Record<string, string> = {
  svg:  'image/svg+xml',
  png:  'image/png',
  jpg:  'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif:  'image/gif',
};
const mimeType = mimeMap[ext];
if (!mimeType) {
  console.error(`Extension non supportée: .${ext}`);
  process.exit(1);
}

// --- Mini schéma d'école suffisant pour ce script ---
const SchoolSchema = new Schema(
  {
    nom:            { type: String, required: true },
    logoMinioPath:  { type: String, default: null },
  },
  { collection: 'schools', strict: false, timestamps: true },
);
const SchoolModel = mongoose.model('SchoolLogoTool', SchoolSchema);

async function main() {
  console.log(`→ Connexion à Mongo …`);
  await mongoose.connect(MONGO_URI);

  console.log(`→ Recherche école « ${selectorArg} »`);
  let school: any = null;
  if (Types.ObjectId.isValid(selectorArg)) {
    school = await SchoolModel.findById(selectorArg).exec();
  }
  if (!school) {
    const escaped = selectorArg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    school = await SchoolModel.findOne({ nom: new RegExp(escaped, 'i') }).exec();
  }
  if (!school) {
    console.error(`✗ Aucune école ne correspond à « ${selectorArg} ».`);
    await mongoose.disconnect();
    process.exit(1);
  }
  console.log(`✓ École trouvée : ${school.nom} (${school._id})`);

  const buffer = fs.readFileSync(filePath);
  const objectPath = `schools/${school._id}/branding/logo.${ext}`;

  console.log(`→ Connexion à MinIO …`);
  const client = new Minio.Client({
    endPoint:  process.env.MINIO_ENDPOINT!,
    port:      parseInt(process.env.MINIO_PORT ?? '443', 10),
    useSSL:    process.env.MINIO_USE_SSL === 'true',
    accessKey: process.env.MINIO_ACCESS_KEY!,
    secretKey: process.env.MINIO_SECRET_KEY!,
    region:    process.env.MINIO_REGION ?? 'auto',
  });
  const bucket = process.env.MINIO_BUCKET_PHOTOS!;

  console.log(`→ Upload vers ${bucket}/${objectPath} (${buffer.length} octets, ${mimeType})`);
  await client.putObject(bucket, objectPath, buffer, buffer.length, {
    'Content-Type': mimeType,
  });
  console.log(`✓ Fichier déposé dans MinIO.`);

  console.log(`→ Mise à jour de logoMinioPath …`);
  await SchoolModel.findByIdAndUpdate(school._id, {
    $set: { logoMinioPath: objectPath },
  }).exec();
  console.log(`✓ logoMinioPath = ${objectPath}`);

  // URL publique si dispo (Cloudflare R2 / MINIO_PUBLIC_URL)
  const publicBase = process.env.MINIO_PUBLIC_URL;
  if (publicBase) {
    console.log(`→ URL publique : ${publicBase.replace(/\/$/, '')}/${objectPath}`);
  } else {
    const signed = await client.presignedGetObject(bucket, objectPath, 604800);
    console.log(`→ URL signée (7j) : ${signed}`);
  }

  await mongoose.disconnect();
  console.log(`\n✓ Terminé. Recharge la page de login de l'école pour voir le nouveau logo.`);
}

main().catch(async (err) => {
  console.error('✗ Échec :', err);
  try { await mongoose.disconnect(); } catch {}
  process.exit(1);
});
