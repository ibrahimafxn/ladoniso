/**
 * Seed additif et idempotent — contenus utiles EPV Les Collinettes.
 *
 * Remplit la messagerie, les notifications, l'agenda et quelques liens
 * parents/enseignants pour rendre l'espace direction/enseignant/parent
 * immédiatement démontrable.
 *
 * Usage :
 *   cd backend && npm run seed:collinettes-demo-content
 *
 * Prérequis :
 *   - l'école EPV Les Collinettes existe (npm run seed:collinettes)
 *   - ENCRYPTION_KEY est défini (64 caractères hexadécimaux)
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import * as crypto from 'crypto';
import mongoose, { Types } from 'mongoose';
import { hash } from 'bcryptjs';
import { requireSeedPassword } from './lib/seed-credentials';

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const ECOLE_ID = new Types.ObjectId('6a484582a1ff489a698f1e1b');
const ANNEE_SCOL = '2025-2026';
// SEC-FIX : mot de passe lu depuis l'environnement (jamais versionné).
const DEMO_PASSWORD = requireSeedPassword('DEMO_SEED_PASSWORD');
const SOURCE_DEMO = 'collinettes-demo-content-2025-2026';
const TTL_AN = 365 * 24 * 3600 * 1000;
const TTL_90J = 90 * 24 * 3600 * 1000;

if (process.env.NODE_ENV === 'production') {
  console.error('Refus d’exécution : NODE_ENV=production.');
  process.exit(1);
}

type LooseDoc = Record<string, unknown> & { _id: Types.ObjectId };
type UserDoc = LooseDoc & {
  email: string;
  roles: string[];
  nom?: string | null;
  prenom?: string | null;
  telephone?: string | null;
};
type SectionDoc = LooseDoc & {
  nom: string;
  niveau: string;
  enseignantId?: Types.ObjectId | null;
};
type EleveDoc = LooseDoc & {
  prenom: string;
  nom: string;
  sectionId?: Types.ObjectId | null;
  parentIds?: Types.ObjectId[];
};

const looseSchema = new mongoose.Schema(
  {},
  { strict: false, timestamps: false },
);

const School = mongoose.model(
  'CollinettesDemoContentSchool',
  looseSchema,
  'schools',
);
const User = mongoose.model('CollinettesDemoContentUser', looseSchema, 'users');
const Section = mongoose.model(
  'CollinettesDemoContentSection',
  looseSchema,
  'sections',
);
const Eleve = mongoose.model(
  'CollinettesDemoContentEleve',
  looseSchema,
  'eleves',
);
const Message = mongoose.model(
  'CollinettesDemoContentMessage',
  looseSchema,
  'messages',
);
const Notification = mongoose.model(
  'CollinettesDemoContentNotification',
  looseSchema,
  'notifications',
);
const Evenement = mongoose.model(
  'CollinettesDemoContentEvenement',
  looseSchema,
  'evenements',
);
const SmsLog = mongoose.model(
  'CollinettesDemoContentSmsLog',
  looseSchema,
  'sms_logs',
);

function stableObjectId(seed: string): Types.ObjectId {
  return new Types.ObjectId(
    crypto.createHash('sha1').update(seed).digest('hex').slice(0, 24),
  );
}

function encrypt(value: string): string {
  const rawKey = process.env.ENCRYPTION_KEY;
  if (!rawKey || !/^[0-9a-fA-F]{64}$/.test(rawKey)) {
    throw new Error(
      'ENCRYPTION_KEY invalide ou absente : impossible de créer les messages chiffrés.',
    );
  }

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(
    'aes-256-gcm',
    Buffer.from(rawKey, 'hex'),
    iv,
    { authTagLength: 16 },
  );
  const encrypted = Buffer.concat([
    cipher.update(value, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    iv.toString('hex'),
    tag.toString('hex'),
    encrypted.toString('hex'),
  ].join(':');
}

function daysFromNow(days: number, hour = 8, minute = 0): Date {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + days);
  date.setHours(hour, minute, 0, 0);
  return date;
}

function daysAgo(days: number, hour = 8, minute = 0): Date {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - days);
  date.setHours(hour, minute, 0, 0);
  return date;
}

async function ensureUser(input: {
  email: string;
  roles: string[];
  nom: string;
  prenom: string;
  telephone?: string;
}): Promise<UserDoc> {
  const passwordHash = await hash(DEMO_PASSWORD, 10);
  await User.updateOne(
    { email: input.email, ecoleId: ECOLE_ID.toString() },
    {
      $set: {
        email: input.email,
        passwordHash,
        roles: input.roles,
        ecoleId: ECOLE_ID.toString(),
        nom: input.nom,
        prenom: input.prenom,
        telephone: input.telephone ?? null,
        smsOptIn: true,
        isDemo: true,
        sourceDemo: SOURCE_DEMO,
      },
    },
    { upsert: true },
  );

  const user = await User.findOne({ email: input.email, ecoleId: ECOLE_ID.toString() })
    .lean<UserDoc>()
    .exec();
  if (!user) {
    throw new Error(`Compte introuvable après upsert : ${input.email}`);
  }
  return user;
}

async function ensureMinimumStudents(
  sections: SectionDoc[],
  parentIds: Types.ObjectId[],
): Promise<EleveDoc[]> {
  const existing = await Eleve.find({ ecoleId: ECOLE_ID, actif: true })
    .sort({ sectionId: 1, nom: 1, prenom: 1 })
    .limit(6)
    .lean<EleveDoc[]>()
    .exec();

  if (existing.length > 0) {
    return existing;
  }

  const fallbackSection = sections[0];
  if (!fallbackSection) {
    throw new Error('Aucune classe active trouvée pour rattacher les élèves.');
  }

  const now = new Date();
  const demoStudents = [
    {
      _id: stableObjectId(`${SOURCE_DEMO}:eleve:aya`),
      prenom: 'Aya',
      nom: 'Kouadio',
      genre: 'Fille',
      dateNaissance: new Date('2017-04-12'),
      parentIds: [parentIds[0]],
    },
    {
      _id: stableObjectId(`${SOURCE_DEMO}:eleve:noah`),
      prenom: 'Noah',
      nom: 'Traoré',
      genre: 'Garçon',
      dateNaissance: new Date('2016-11-03'),
      parentIds: [parentIds[1] ?? parentIds[0]],
    },
  ].map((student) => ({
    ...student,
    ecoleId: ECOLE_ID,
    sectionId: fallbackSection._id,
    actif: true,
    inscritCantine: true,
    nationalite: 'CI',
    responsablesLegaux: [],
    personnesAutorisees: [],
    sante: null,
    vulnerabilite: null,
    consentementImage: {
      accord: true,
      dateSignature: now,
      dateRetrait: null,
    },
    sourceDemo: SOURCE_DEMO,
    createdAt: now,
    updatedAt: now,
  }));

  await Eleve.insertMany(demoStudents);
  return Eleve.find({ _id: { $in: demoStudents.map((s) => s._id) } })
    .lean<EleveDoc[]>()
    .exec();
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);

  const school = await School.findById(ECOLE_ID).lean<LooseDoc | null>().exec();
  if (!school) {
    throw new Error(
      'École EPV Les Collinettes introuvable. Lancez d’abord npm run seed:collinettes.',
    );
  }

  const director = await User.findOne({
    ecoleId: ECOLE_ID.toString(),
    roles: { $in: ['DIRECTEUR', 'ADMIN'] },
  })
    .sort({ roles: 1, email: 1 })
    .lean<UserDoc>()
    .exec();
  if (!director) {
    throw new Error(
      'Compte direction introuvable. Lancez d’abord npm run seed:collinettes.',
    );
  }

  const [enseignanteCp, enseignanteMaternelle, parentAya, parentNoah] =
    await Promise.all([
      ensureUser({
        email: 'enseignant.cp@epvlescollinettes.ci',
        roles: ['ENSEIGNANT'],
        prenom: 'Mariam',
        nom: 'Koné',
        telephone: '+2250701020304',
      }),
      ensureUser({
        email: 'enseignant.maternelle@epvlescollinettes.ci',
        roles: ['ENSEIGNANT', 'ATSEM'],
        prenom: 'Clarisse',
        nom: 'Amon',
        telephone: '+2250705060708',
      }),
      ensureUser({
        email: 'parent.aya@epvlescollinettes.ci',
        roles: ['PARENT'],
        prenom: 'Nadia',
        nom: 'Kouadio',
        telephone: '+2250102030405',
      }),
      ensureUser({
        email: 'parent.noah@epvlescollinettes.ci',
        roles: ['PARENT'],
        prenom: 'Serge',
        nom: 'Traoré',
        telephone: '+2250504030201',
      }),
    ]);

  const sections = await Section.find({
    ecoleId: ECOLE_ID,
    active: { $ne: false },
  })
    .sort({ niveau: 1, nom: 1 })
    .lean<SectionDoc[]>()
    .exec();
  if (sections.length === 0) {
    throw new Error('Aucune classe active trouvée pour EPV Les Collinettes.');
  }

  const primarySection =
    sections.find((s) => ['CP1', 'CP2', 'CE1', 'CE2'].includes(s.niveau)) ??
    sections[0];
  const maternelleSection =
    sections.find((s) => ['TPS', 'PS', 'MS', 'GS'].includes(s.niveau)) ??
    sections[1] ??
    sections[0];

  await Section.updateOne(
    { _id: primarySection._id },
    { $set: { enseignantId: enseignanteCp._id } },
  );
  await Section.updateOne(
    { _id: maternelleSection._id },
    { $set: { enseignantId: enseignanteMaternelle._id } },
  );

  const students = await ensureMinimumStudents(sections, [
    parentAya._id,
    parentNoah._id,
  ]);

  const studentLinks = students.slice(0, 4).map((student, index) => ({
    student,
    parent: index % 2 === 0 ? parentAya : parentNoah,
  }));

  for (const { student, parent } of studentLinks) {
    await Eleve.updateOne(
      { _id: student._id, ecoleId: ECOLE_ID },
      {
        $addToSet: { parentIds: parent._id },
        $set: { sourceDemoLink: SOURCE_DEMO },
      },
    );
  }

  await Promise.all([
    Message.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: SOURCE_DEMO }),
    Notification.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: SOURCE_DEMO }),
    Evenement.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: SOURCE_DEMO }),
    SmsLog.deleteMany({ ecoleId: ECOLE_ID, sourceDemo: SOURCE_DEMO }),
  ]);

  const now = new Date();
  const expireMessagesAt = new Date(now.getTime() + TTL_AN);
  const expireNotificationsAt = new Date(now.getTime() + TTL_90J);

  const messageSeeds = [
    {
      key: 'direction-to-teachers-rentree',
      expediteurId: director._id,
      destinataireId: enseignanteCp._id,
      sujet: 'Organisation de la semaine',
      corps:
        'Bonjour, merci de vérifier les présences avant 8h30 et de signaler rapidement les absences non justifiées.',
      lu: false,
      createdAt: daysAgo(0, 7, 45),
    },
    {
      key: 'teacher-to-director-health',
      expediteurId: enseignanteCp._id,
      destinataireId: director._id,
      sujet: 'Point santé classe',
      corps:
        'Deux fiches santé doivent être revues avec les familles. Les informations sont à jour dans la page Santé classe.',
      lu: false,
      createdAt: daysAgo(0, 9, 10),
    },
    {
      key: 'parent-to-teacher-homework',
      expediteurId: parentAya._id,
      destinataireId: enseignanteCp._id,
      sujet: 'Devoir de lecture',
      corps:
        'Bonjour madame, pouvez-vous confirmer la page à relire ce soir ? Aya a noté page 18 dans son cahier.',
      lu: true,
      createdAt: daysAgo(1, 18, 35),
    },
    {
      key: 'teacher-to-parent-response',
      expediteurId: enseignanteCp._id,
      destinataireId: parentAya._id,
      sujet: 'Re: Devoir de lecture',
      corps:
        'Bonsoir, oui il faut relire la page 18 et préparer les syllabes encadrées. Merci.',
      lu: false,
      createdAt: daysAgo(1, 19, 5),
    },
    {
      key: 'direction-to-parent-reminder',
      expediteurId: director._id,
      destinataireId: parentNoah._id,
      sujet: 'Réunion parents-directrice',
      corps:
        'Nous vous rappelons la réunion d’information prévue vendredi à 16h30 dans la cour de l’école.',
      lu: false,
      createdAt: daysAgo(2, 12, 20),
    },
    {
      key: 'maternelle-to-director-material',
      expediteurId: enseignanteMaternelle._id,
      destinataireId: director._id,
      sujet: 'Matériel pédagogique',
      corps:
        'La classe maternelle aura besoin de feuilles cartonnées et de colle pour l’atelier de jeudi.',
      lu: true,
      createdAt: daysAgo(3, 10, 15),
    },
  ];

  const insertedMessages = await Message.insertMany(
    messageSeeds.map((message) => ({
      _id: stableObjectId(`${SOURCE_DEMO}:message:${message.key}`),
      ecoleId: ECOLE_ID,
      expediteurId: message.expediteurId,
      destinataireId: message.destinataireId,
      sujet: message.sujet,
      corps: encrypt(message.corps),
      type: 'texte',
      audioMinioPath: null,
      audioMimeType: null,
      audioDurationSeconds: null,
      audioSizeBytes: null,
      lu: message.lu,
      expireAt: expireMessagesAt,
      sourceDemo: SOURCE_DEMO,
      createdAt: message.createdAt,
    })),
  );

  const notifications = [
    {
      destinataireId: director._id,
      type: 'NOUVEAU_MESSAGE',
      priorite: 'IMPORTANTE',
      titre: 'Message enseignant',
      corps: 'Point santé classe à vérifier.',
      ressourceId: insertedMessages[1]._id,
      dedupeKey: `${SOURCE_DEMO}:notif:direction-message`,
      lue: false,
    },
    {
      destinataireId: parentAya._id,
      type: 'NOUVEAU_MESSAGE',
      priorite: 'NORMALE',
      titre: 'Réponse de l’enseignante',
      corps: 'Le devoir de lecture a été confirmé.',
      ressourceId: insertedMessages[3]._id,
      dedupeKey: `${SOURCE_DEMO}:notif:parent-response`,
      lue: false,
    },
    {
      destinataireId: parentNoah._id,
      type: 'EVENEMENT_AJOUTE',
      priorite: 'IMPORTANTE',
      titre: 'Réunion parents',
      corps: 'Réunion d’information vendredi à 16h30.',
      ressourceId: null,
      dedupeKey: `${SOURCE_DEMO}:notif:parent-meeting`,
      lue: false,
    },
    {
      destinataireId: enseignanteCp._id,
      type: 'PRESENCE_ENREGISTREE',
      priorite: 'NORMALE',
      titre: 'Présences du matin',
      corps: 'La feuille de présence du jour est prête à contrôler.',
      ressourceId: null,
      dedupeKey: `${SOURCE_DEMO}:notif:teacher-attendance`,
      lue: true,
    },
  ];

  await Notification.insertMany(
    notifications.map((notification) => ({
      _id: stableObjectId(`${notification.dedupeKey}:id`),
      ecoleId: ECOLE_ID,
      ...notification,
      expireAt: expireNotificationsAt,
      sourceDemo: SOURCE_DEMO,
      createdAt: now,
    })),
  );

  await Evenement.insertMany([
    {
      _id: stableObjectId(`${SOURCE_DEMO}:event:parents-meeting`),
      ecoleId: ECOLE_ID,
      titre: 'Réunion parents-directrice',
      description:
        'Présentation des priorités pédagogiques, sécurité des sorties et fonctionnement de la messagerie école-famille.',
      dateDebut: daysFromNow(4, 16, 30),
      dateFin: daysFromNow(4, 18, 0),
      type: 'REUNION',
      destinataires: 'familles',
      sectionId: null,
      coverMinioPath: null,
      creePar: director._id,
      visibleParents: true,
      sourceDemo: SOURCE_DEMO,
      createdAt: now,
      updatedAt: now,
    },
    {
      _id: stableObjectId(`${SOURCE_DEMO}:event:reading-workshop`),
      ecoleId: ECOLE_ID,
      titre: 'Atelier lecture et expression orale',
      description:
        'Séance de lecture guidée avec restitution orale pour renforcer la confiance des élèves.',
      dateDebut: daysFromNow(2, 9, 0),
      dateFin: daysFromNow(2, 10, 30),
      type: 'ACTIVITE',
      destinataires: 'section',
      sectionId: primarySection._id,
      coverMinioPath: null,
      creePar: enseignanteCp._id,
      visibleParents: true,
      sourceDemo: SOURCE_DEMO,
      createdAt: now,
      updatedAt: now,
    },
    {
      _id: stableObjectId(`${SOURCE_DEMO}:event:health-reminder`),
      ecoleId: ECOLE_ID,
      titre: 'Mise à jour des fiches santé',
      description:
        'Rappel aux familles : vérifier allergies, traitements et personnes autorisées au retrait.',
      dateDebut: daysFromNow(1, 8, 0),
      dateFin: daysFromNow(1, 8, 30),
      type: 'RAPPEL',
      destinataires: 'familles',
      sectionId: null,
      coverMinioPath: null,
      creePar: director._id,
      visibleParents: true,
      sourceDemo: SOURCE_DEMO,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  await SmsLog.insertMany([
    {
      _id: stableObjectId(`${SOURCE_DEMO}:sms:meeting:${parentNoah._id}`),
      ecoleId: ECOLE_ID,
      destinataireId: parentNoah._id,
      telephone: parentNoah.telephone ?? '+2250504030201',
      message: 'EPV Les Collinettes : rappel réunion parents vendredi à 16h30.',
      trigger: 'AGENDA_J1',
      status: 'delivered',
      providerMessageId: 'demo-collinettes-agenda-001',
      errorMessage: null,
      expireAt: expireNotificationsAt,
      sourceDemo: SOURCE_DEMO,
      sentAt: daysAgo(0, 8, 5),
    },
    {
      _id: stableObjectId(`${SOURCE_DEMO}:sms:message:${parentAya._id}`),
      ecoleId: ECOLE_ID,
      destinataireId: parentAya._id,
      telephone: parentAya.telephone ?? '+2250102030405',
      message:
        'EPV Les Collinettes : vous avez reçu une réponse de l’enseignante.',
      trigger: 'MESSAGE',
      status: 'sent',
      providerMessageId: 'demo-collinettes-message-001',
      errorMessage: null,
      expireAt: expireNotificationsAt,
      sourceDemo: SOURCE_DEMO,
      sentAt: daysAgo(1, 19, 6),
    },
  ]);

  console.log('✅ Contenus démo EPV Les Collinettes insérés.');
  console.log(
    '   Comptes démo : 4 (mot de passe défini via DEMO_SEED_PASSWORD)',
  );
  console.log(`   Classes liées aux enseignants : 2`);
  console.log(`   Élèves liés aux parents : ${studentLinks.length}`);
  console.log(`   Messages : ${insertedMessages.length}`);
  console.log(`   Notifications : ${notifications.length}`);
  console.log('   Agenda : 3 événements');
  console.log('   SMS logs : 2 traces');

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(
    'Seed contenus Collinettes — échec :',
    error instanceof Error ? error.message : error,
  );
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});
