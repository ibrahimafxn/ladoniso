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
const SCHOOL_SLUG = 'epv-les-collinettes';
const TARGET_PARENT_EMAIL = 'parent.faf97e28@demo-doniso.ci';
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
const Eleve = mongoose.model(
  'CollinettesGalleryEleve',
  new mongoose.Schema({}, { collection: 'eleves', strict: false }),
);
const GaleriePhoto = mongoose.model(
  'CollinettesGalleryPhoto',
  new mongoose.Schema({}, { collection: 'galerie_photos', strict: false }),
);

type SchoolDoc = { _id: Types.ObjectId; nom: string; slug?: string };
type SectionDoc = { _id: Types.ObjectId; niveau?: string; nom?: string };
type UserDoc = { _id: Types.ObjectId; email?: string };
type ChildDoc = {
  _id: Types.ObjectId;
  prenom?: string;
  nom?: string;
  sectionId?: Types.ObjectId | null;
  consentementImage?: { accord?: boolean; dateRetrait?: Date | null };
};
type ExistingPhoto = { minioPath?: string };

type GalleryAsset = {
  file: string;
  album: string;
  legende: string;
  niveau: string;
  capturedAt: string;
  targetParent?: boolean;
  schoolWide?: boolean;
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
  {
    file: 'rentree-2025/01-accueil-au-portail.png',
    album: 'La rentrée 2025',
    legende:
      'Les familles arrivent et sont accueillies par l’équipe éducative.',
    niveau: 'ECOLE',
    capturedAt: '2025-09-08T07:25:00.000Z',
    schoolWide: true,
  },
  {
    file: 'rentree-2025/02-accueil-des-maternelles.png',
    album: 'La rentrée 2025',
    legende:
      'Les plus petits découvrent leur classe et déposent leurs cartables.',
    niveau: 'ECOLE',
    capturedAt: '2025-09-08T07:50:00.000Z',
    schoolWide: true,
  },
  {
    file: 'rentree-2025/03-premiere-classe-primaire.png',
    album: 'La rentrée 2025',
    legende:
      'Premiers cahiers ouverts et premières activités pour les classes primaires.',
    niveau: 'ECOLE',
    capturedAt: '2025-09-08T08:15:00.000Z',
    schoolWide: true,
  },
  {
    file: 'rentree-2025/04-rassemblement-de-rentree.png',
    album: 'La rentrée 2025',
    legende: 'Toute l’école se retrouve dans la cour pour le mot de bienvenue.',
    niveau: 'ECOLE',
    capturedAt: '2025-09-08T08:40:00.000Z',
    schoolWide: true,
  },
  {
    file: 'rentree-2025/05-accueil-des-parents.png',
    album: 'La rentrée 2025',
    legende:
      'Un temps d’échange rassurant entre les familles et les enseignants.',
    niveau: 'ECOLE',
    capturedAt: '2025-09-08T09:05:00.000Z',
    schoolWide: true,
  },
  {
    file: 'rentree-2025/06-remise-du-materiel.png',
    album: 'La rentrée 2025',
    legende:
      'Cahiers, crayons et gourdes sont remis aux élèves pour bien commencer.',
    niveau: 'ECOLE',
    capturedAt: '2025-09-08T09:25:00.000Z',
    schoolWide: true,
  },
  {
    file: 'rentree-2025/07-premiere-recreation.png',
    album: 'La rentrée 2025',
    legende:
      'La première récréation permet de retrouver les amis et d’en rencontrer de nouveaux.',
    niveau: 'ECOLE',
    capturedAt: '2025-09-08T10:10:00.000Z',
    schoolWide: true,
  },
  {
    file: 'rentree-2025/08-decouverte-du-coin-lecture.png',
    album: 'La rentrée 2025',
    legende:
      'Petits et grands découvrent le coin lecture et ses nouveaux albums.',
    niveau: 'ECOLE',
    capturedAt: '2025-09-08T10:45:00.000Z',
    schoolWide: true,
  },
  {
    file: 'rentree-2025/09-premier-dejeuner.png',
    album: 'La rentrée 2025',
    legende:
      'Un premier déjeuner convivial, accompagné par l’équipe de l’école.',
    niveau: 'ECOLE',
    capturedAt: '2025-09-08T12:15:00.000Z',
    schoolWide: true,
  },
  {
    file: 'rentree-2025/10-sortie-avec-les-familles.png',
    album: 'La rentrée 2025',
    legende:
      'Les retrouvailles avec les familles après une première journée réussie.',
    niveau: 'ECOLE',
    capturedAt: '2025-09-08T16:15:00.000Z',
    schoolWide: true,
  },
  {
    file: 'anniversaire-voa/01-accueil-gateau.png',
    album: 'Anniversaire de Voa — TPS A',
    legende:
      'Les camarades se réunissent autour du gâteau et des trois bougies.',
    niveau: 'TPS',
    capturedAt: '2026-02-04T08:45:00.000Z',
    targetParent: true,
  },
  {
    file: 'anniversaire-voa/02-souffle-bougies.png',
    album: 'Anniversaire de Voa — TPS A',
    legende:
      'Le grand moment des bougies, entourée de tous les copains de TPS.',
    niveau: 'TPS',
    capturedAt: '2026-02-04T09:00:00.000Z',
    targetParent: true,
  },
  {
    file: 'anniversaire-voa/03-ronde-anniversaire.png',
    album: 'Anniversaire de Voa — TPS A',
    legende: 'Une ronde joyeuse pour chanter et célébrer ensemble.',
    niveau: 'TPS',
    capturedAt: '2026-02-04T09:10:00.000Z',
    targetParent: true,
  },
  {
    file: 'anniversaire-voa/04-cartes-creatives.png',
    album: 'Anniversaire de Voa — TPS A',
    legende:
      'Les enfants préparent des cartes colorées avec formes et dessins.',
    niveau: 'TPS',
    capturedAt: '2026-02-04T09:25:00.000Z',
    targetParent: true,
  },
  {
    file: 'anniversaire-voa/05-gouter-partage.png',
    album: 'Anniversaire de Voa — TPS A',
    legende: 'Un goûter simple partagé avec les camarades et l’enseignante.',
    niveau: 'TPS',
    capturedAt: '2026-02-04T09:45:00.000Z',
    targetParent: true,
  },
  {
    file: 'anniversaire-voa/06-jeu-de-bulles.png',
    album: 'Anniversaire de Voa — TPS A',
    legende: 'Des bulles et beaucoup de sourires dans la cour de l’école.',
    niveau: 'TPS',
    capturedAt: '2026-02-04T10:05:00.000Z',
    targetParent: true,
  },
  {
    file: 'anniversaire-voa/07-couronne-et-cadeau.png',
    album: 'Anniversaire de Voa — TPS A',
    legende:
      'Une couronne fabriquée en classe et un petit livre offert en souvenir.',
    niveau: 'TPS',
    capturedAt: '2026-02-04T10:20:00.000Z',
    targetParent: true,
  },
  {
    file: 'anniversaire-voa/08-danse-aux-rubans.png',
    album: 'Anniversaire de Voa — TPS A',
    legende: 'Musique et rubans colorés pour une activité pleine de mouvement.',
    niveau: 'TPS',
    capturedAt: '2026-02-04T10:35:00.000Z',
    targetParent: true,
  },
  {
    file: 'anniversaire-voa/09-jeu-parachute.png',
    album: 'Anniversaire de Voa — TPS A',
    legende: 'Un jeu coopératif dans la cour pour terminer la fête en équipe.',
    niveau: 'TPS',
    capturedAt: '2026-02-04T10:50:00.000Z',
    targetParent: true,
  },
  {
    file: 'anniversaire-voa/10-photo-souvenir.png',
    album: 'Anniversaire de Voa — TPS A',
    legende:
      'La photo-souvenir de cette belle matinée avec la classe de TPS A.',
    niveau: 'TPS',
    capturedAt: '2026-02-04T11:00:00.000Z',
    targetParent: true,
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
  const [sections, staff, targetParent] = await Promise.all([
    Section.find({ ecoleId: schoolId }).lean().exec() as Promise<SectionDoc[]>,
    User.findOne({
      $or: [{ ecoleId: schoolIdString }, { ecoleId: schoolId }],
      roles: { $in: ['DIRECTEUR', 'ADMIN', 'ENSEIGNANT'] },
    })
      .sort({ createdAt: 1 })
      .lean()
      .exec() as Promise<UserDoc | null>,
    User.findOne({
      email: TARGET_PARENT_EMAIL,
      $or: [{ ecoleId: schoolIdString }, { ecoleId: schoolId }],
      roles: 'PARENT',
    })
      .lean()
      .exec() as Promise<UserDoc | null>,
  ]);

  if (!targetParent) {
    throw new Error(`Compte parent introuvable: ${TARGET_PARENT_EMAIL}.`);
  }

  const targetChild = (await Eleve.findOne({
    ecoleId: schoolId,
    parentIds: targetParent._id,
    actif: { $ne: false },
  })
    .lean()
    .exec()) as ChildDoc | null;
  if (!targetChild) {
    throw new Error(`Aucun enfant actif rattaché à ${TARGET_PARENT_EMAIL}.`);
  }
  if (
    !targetChild.consentementImage?.accord ||
    targetChild.consentementImage.dateRetrait
  ) {
    throw new Error(
      `Consentement image absent ou retiré pour ${targetChild.prenom ?? 'l enfant ciblé'}.`,
    );
  }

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
    const sectionId = asset.targetParent
      ? (targetChild.sectionId ?? null)
      : asset.schoolWide
        ? null
        : (sectionsByLevel.get(asset.niveau)?._id ?? null);
    return {
      ecoleId: schoolId,
      sectionId,
      eleveId: asset.targetParent ? targetChild._id : null,
      album: asset.album,
      minioPath: `${schoolIdString}/galerie/collinettes-ia/${asset.file}`,
      legende: asset.legende,
      uploadedBy,
      sourceDemo: MARKER,
      isSynthetic: true,
      generationMethod: 'OpenAI imagegen',
      depictsRealPerson: false,
      targetParentId: asset.targetParent ? targetParent._id : null,
      audience: asset.schoolWide
        ? 'ECOLE'
        : asset.targetParent
          ? 'PARENT'
          : 'SECTION',
      sourceAsset: asset.file,
      createdAt,
      updatedAt: createdAt,
    };
  });

  if (dryRun) {
    console.log(`[dry-run] ${school.nom}: ${documents.length} images prêtes.`);
    console.log(
      `[dry-run] ${ASSETS.filter((asset) => asset.targetParent).length} photos d anniversaire ciblent ${targetChild.prenom ?? 'l enfant'} (${TARGET_PARENT_EMAIL}).`,
    );
    console.log(
      `[dry-run] ${ASSETS.filter((asset) => asset.schoolWide).length} photos de « La rentrée 2025 » seront visibles par toute l école.`,
    );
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
    `${documents.length} images photoréalistes IA publiées dans ${new Set(documents.map((document) => document.album)).size} albums.`,
  );
  console.log(
    `${ASSETS.filter((asset) => asset.targetParent).length} photos d anniversaire rattachées à ${targetChild.prenom ?? 'l enfant'} pour ${TARGET_PARENT_EMAIL}.`,
  );
  console.log(
    `${ASSETS.filter((asset) => asset.schoolWide).length} photos de « La rentrée 2025 » publiées pour toute l école.`,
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
