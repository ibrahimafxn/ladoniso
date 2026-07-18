#!/usr/bin/env node
/* eslint-disable no-console */
const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { hash } = require('bcryptjs');

const SOURCE = 'ladoniso-presentation-2026-2027';
const ANNEE_SCOL = '2026-2027';
const PERIODE_ACQUIS = '2026-S1';
const MIN_PASSWORD_LENGTH = 12;

const SECTIONS = [
  { nom: 'NIDO', niveau: 'NIDO', capacite: 12, age: 2 },
  { nom: 'NIDO+', niveau: 'NIDO+', capacite: 14, age: 3 },
  { nom: 'TPS', niveau: 'TPS', capacite: 18, age: 3 },
  { nom: 'Petite Section', niveau: 'PS', capacite: 24, age: 4 },
  { nom: 'Moyenne Section', niveau: 'MS', capacite: 24, age: 5 },
  { nom: 'Grande Section', niveau: 'GS', capacite: 24, age: 6 },
];

const PRENOMS_F = [
  'Awa',
  'Mariam',
  'Fatoumata',
  'Aminata',
  'Salimata',
  'Rokia',
  'Bintou',
  'Assitan',
  'Nana',
  'Hawa',
  'Kadidia',
  'Fanta',
];
const PRENOMS_M = [
  'Moussa',
  'Ibrahim',
  'Seydou',
  'Oumar',
  'Youssouf',
  'Adama',
  'Modibo',
  'Boubacar',
  'Lassana',
  'Ismael',
  'Hamidou',
  'Samba',
];
const NOMS = [
  'Traore',
  'Coulibaly',
  'Diarra',
  'Keita',
  'Konate',
  'Toure',
  'Cisse',
  'Sangare',
  'Dembele',
  'Diallo',
  'Maiga',
  'Sidibe',
];

const COMPETENCES = [
  ['Langage', "S'exprime clairement devant le groupe"],
  ['Langage', 'Reconnaît son prénom et quelques lettres'],
  ['Mathématiques', 'Trie et classe des objets selon un critère'],
  ['Mathématiques', 'Compte une collection adaptée à son âge'],
  ['Motricité', 'Coordonne ses gestes dans les parcours moteurs'],
  ['Autonomie', 'Respecte les routines de classe'],
  ['Découverte du monde', 'Observe et décrit son environnement proche'],
  ['Activités artistiques', 'Participe aux activités de chant et graphisme'],
];

function readEnvValue(key) {
  for (const file of [
    path.resolve(__dirname, '../.env'),
    path.resolve(__dirname, '../../.env'),
  ]) {
    if (!fs.existsSync(file)) continue;
    const line = fs
      .readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .find((entry) => entry.trim().startsWith(`${key}=`));
    if (!line) continue;
    return line
      .slice(line.indexOf('=') + 1)
      .trim()
      .replace(/^['"]|['"]$/g, '');
  }
  return process.env[key] ?? null;
}

const MONGO_URI = process.env.MONGO_URI || readEnvValue('MONGO_URI');
const ENCRYPTION_KEY =
  process.env.ENCRYPTION_KEY || readEnvValue('ENCRYPTION_KEY');
const DEMO_PASSWORD =
  process.env.DEMO_SEED_PASSWORD || readEnvValue('DEMO_SEED_PASSWORD');

if (!MONGO_URI) {
  console.error('MONGO_URI manquant.');
  process.exit(1);
}
if (!DEMO_PASSWORD || DEMO_PASSWORD.length < MIN_PASSWORD_LENGTH) {
  console.error(
    `DEMO_SEED_PASSWORD manquant ou trop court (${MIN_PASSWORD_LENGTH} caractères minimum).`,
  );
  process.exit(1);
}
if (!ENCRYPTION_KEY || !/^[0-9a-fA-F]{64}$/.test(ENCRYPTION_KEY)) {
  console.error('ENCRYPTION_KEY invalide ou absente (openssl rand -hex 32).');
  process.exit(1);
}

function model(name, collection) {
  return mongoose.model(
    name,
    new mongoose.Schema({}, { collection, strict: false }),
  );
}

const School = model('LadonisoPresentationSchool', 'schools');
const Section = model('LadonisoPresentationSection', 'sections');
const User = model('LadonisoPresentationUser', 'users');
const Eleve = model('LadonisoPresentationEleve', 'eleves');
const Presence = model('LadonisoPresentationPresence', 'presences');
const Acquis = model('LadonisoPresentationAcquis', 'acquis');
const VieQuotidienne = model(
  'LadonisoPresentationVieQuotidienne',
  'vie_quotidienne',
);
const Message = model('LadonisoPresentationMessage', 'messages');
const Evenement = model('LadonisoPresentationEvenement', 'evenements');
const Frais = model('LadonisoPresentationFrais', 'frais');
const Paiement = model('LadonisoPresentationPaiement', 'paiements');
const TeacherProfile = model(
  'LadonisoPresentationTeacherProfile',
  'teacher_profiles',
);
const Facility = model('LadonisoPresentationFacility', 'facilities');

function pick(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function range(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function slug(value) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function birthDate(age) {
  const year = new Date().getFullYear() - age;
  return new Date(year, range(0, 11), range(1, 28));
}

function schoolDayIso(offset) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + offset);
  while ([0, 6].includes(date.getDay())) date.setDate(date.getDate() - 1);
  return date.toISOString().slice(0, 10);
}

function recentSchoolDays(count) {
  const days = [];
  const cursor = new Date();
  cursor.setHours(0, 0, 0, 0);
  while (days.length < count) {
    if (![0, 6].includes(cursor.getDay())) {
      days.push(cursor.toISOString().slice(0, 10));
    }
    cursor.setDate(cursor.getDate() - 1);
  }
  return days.reverse();
}

function futureDate(daysOffset, hour) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + daysOffset);
  date.setHours(hour, 0, 0, 0);
  return date;
}

function encrypt(value) {
  if (!value) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(
    'aes-256-gcm',
    Buffer.from(ENCRYPTION_KEY, 'hex'),
    iv,
    { authTagLength: 16 },
  );
  const encrypted = Buffer.concat([
    cipher.update(value, 'utf8'),
    cipher.final(),
  ]);
  return [
    iv.toString('hex'),
    cipher.getAuthTag().toString('hex'),
    encrypted.toString('hex'),
  ].join(':');
}

async function cleanPreviousDemo(ecoleId) {
  await Promise.all([
    Eleve.deleteMany({ ecoleId, sourceDemo: SOURCE }),
    Presence.deleteMany({ ecoleId, sourceDemo: SOURCE }),
    Acquis.deleteMany({ ecoleId, sourceDemo: SOURCE }),
    VieQuotidienne.deleteMany({ ecoleId, sourceDemo: SOURCE }),
    Message.deleteMany({ ecoleId, sourceDemo: SOURCE }),
    Evenement.deleteMany({ ecoleId, sourceDemo: SOURCE }),
    Frais.deleteMany({ ecoleId, sourceDemo: SOURCE }),
    Paiement.deleteMany({ ecoleId, sourceDemo: SOURCE }),
    TeacherProfile.deleteMany({ ecoleId, sourceDemo: SOURCE }),
    Facility.deleteMany({ ecoleId, sourceDemo: SOURCE }),
    User.deleteMany({
      $or: [
        { ecoleId: ecoleId.toString(), sourceDemo: SOURCE },
        { email: /@ladoniso\.demo$/i },
      ],
    }),
  ]);
}

async function ensureSections(schoolId) {
  const result = [];
  for (const def of SECTIONS) {
    const doc = await Section.findOneAndUpdate(
      { ecoleId: schoolId, anneeScol: ANNEE_SCOL, nom: def.nom },
      {
        $setOnInsert: {
          ecoleId: schoolId,
          anneeScol: ANNEE_SCOL,
          nom: def.nom,
          niveau: def.niveau,
          capacite: def.capacite,
          active: true,
          createdAt: new Date(),
        },
        $set: { updatedAt: new Date() },
      },
      { upsert: true, returnDocument: 'after' },
    ).lean();
    result.push({ ...def, _id: doc._id });
  }
  return result;
}

async function main() {
  await mongoose.connect(MONGO_URI);

  const school = await School.findOne({
    $or: [
      { slug: 'ladoniso' },
      { slug: 'ladoniso-bamako' },
      { nom: /ladoni\s*-?\s*s[oô]/i },
      { adminEmail: /ladoniso/i },
    ],
  }).lean();
  if (!school) throw new Error('École Ladonisô introuvable.');

  const ecoleId = school._id;
  const passwordHash = await hash(DEMO_PASSWORD, 10);

  await cleanPreviousDemo(ecoleId);
  const sections = await ensureSections(ecoleId);

  const teacherDocs = sections.map((section, index) => {
    const teacherId = new mongoose.Types.ObjectId();
    return {
      _id: teacherId,
      email: `ens.${String(index + 1).padStart(2, '0')}.${slug(section.nom)}@ladoniso.demo`,
      passwordHash,
      roles: ['ENSEIGNANT'],
      ecoleId: ecoleId.toString(),
      prenom: pick(PRENOMS_F),
      nom: pick(NOMS),
      telephone: `+223 7${range(0, 9)} ${range(10, 99)} ${range(10, 99)} ${range(10, 99)}`,
      mfaSecret: null,
      smsOptIn: true,
      sourceDemo: SOURCE,
      demoOrder: index + 1,
    };
  });
  await User.insertMany(teacherDocs);

  for (const [index, section] of sections.entries()) {
    await Section.updateOne(
      { _id: section._id },
      {
        $set: {
          enseignantId: teacherDocs[index]._id,
          capacite: section.capacite,
          active: true,
          updatedAt: new Date(),
        },
      },
    );
  }

  await TeacherProfile.insertMany(
    teacherDocs.map((teacher, index) => ({
      ecoleId,
      enseignantId: teacher._id,
      statutEmploi: 'CDI',
      diplomes: [
        {
          niveau: 'licence',
          institution: 'IFM Bamako',
          anneeObtention: range(2014, 2023),
          intitule: 'Éducation préscolaire',
        },
      ],
      specialisation: sections[index].niveau,
      anneeExperience: range(3, 14),
      dateEmbauche: new Date(range(2018, 2025), range(0, 8), range(1, 28)),
      diplomePrincipal: 'licence',
      sourceDemo: SOURCE,
    })),
  );

  await Facility.insertMany([
    ...sections.map((section) => ({
      ecoleId,
      nom: `Salle ${section.nom}`,
      type: 'salle_classe',
      superficie: range(34, 54),
      capacite: section.capacite,
      etat: 'bon',
      equipements: ['tapis éducatif', 'coins ateliers', 'matériel sensoriel'],
      actif: true,
      sourceDemo: SOURCE,
    })),
    {
      ecoleId,
      nom: 'Infirmerie et espace PAI',
      type: 'infirmerie',
      superficie: 18,
      capacite: 2,
      etat: 'bon',
      equipements: ['armoire sécurisée', 'trousse urgence', 'registre santé'],
      actif: true,
      sourceDemo: SOURCE,
    },
    {
      ecoleId,
      nom: 'Aire de motricité',
      type: 'aire_jeu',
      superficie: 90,
      capacite: 30,
      etat: 'bon',
      equipements: ['plots', 'cerceaux', 'modules mousse'],
      actif: true,
      sourceDemo: SOURCE,
    },
  ]);

  const eleves = [];
  const parentDocs = [];
  const eleveDocs = [];

  for (const [sectionIndex, section] of sections.entries()) {
    const teacher = teacherDocs[sectionIndex];
    const effectif = section.nom === 'NIDO' ? 8 : section.nom === 'NIDO+' ? 10 : 12;

    for (let i = 0; i < effectif; i++) {
      const eleveId = new mongoose.Types.ObjectId();
      const parentId = new mongoose.Types.ObjectId();
      const isGirl = Math.random() < 0.5;
      const prenom = pick(isGirl ? PRENOMS_F : PRENOMS_M);
      const nom = pick(NOMS);
      const parentPrenom = pick([...PRENOMS_F, ...PRENOMS_M]);
      const hasPai = i === 0 || Math.random() < 0.18;
      const email = `parent.${String(sectionIndex + 1).padStart(2, '0')}.${slug(section.nom)}.${String(i + 1).padStart(2, '0')}@ladoniso.demo`;

      parentDocs.push({
        _id: parentId,
        email,
        passwordHash,
        roles: ['PARENT'],
        ecoleId: ecoleId.toString(),
        prenom: parentPrenom,
        nom,
        telephone: `+223 7${range(0, 9)} ${range(10, 99)} ${range(10, 99)} ${range(10, 99)}`,
        mfaSecret: null,
        smsOptIn: true,
        sourceDemo: SOURCE,
      });

      const sante = hasPai
        ? {
            allergies: encrypt(
              pick([
                'Arachide - éviter tout aliment contenant des traces.',
                'Poussière et pollen.',
                null,
              ]),
            ),
            pathologies: encrypt(
              pick(['Asthme intermittent.', 'Allergie alimentaire surveillée.', null]),
            ),
            traitements: encrypt(
              pick([
                'Ventoline selon protocole PAI.',
                'Antihistaminique disponible au bureau.',
                'Surveillance adulte et appel parent si symptômes.',
              ]),
            ),
            medecinContact: encrypt('Dr Coulibaly, Bamako, +223 76 00 00 00'),
            updatedAt: new Date(),
          }
        : null;

      eleveDocs.push({
        _id: eleveId,
        ecoleId,
        sectionId: section._id,
        parentIds: [parentId],
        prenom,
        nom,
        dateNaissance: birthDate(section.age),
        genre: isGirl ? 'Fille' : 'Garçon',
        actif: true,
        inscritCantine: Math.random() < 0.45,
        nationalite: pick(['ML', 'ML', 'ML', 'CI', 'SN', 'BF']),
        responsablesLegaux: [
          {
            type: Math.random() < 0.55 ? 'mere' : 'pere',
            prenom: parentPrenom,
            nom,
            telephone: `+223 7${range(0, 9)} ${range(10, 99)} ${range(10, 99)} ${range(10, 99)}`,
            email,
            adresse: 'Bamako',
            situationFamiliale: null,
            autoriteParentale: true,
          },
        ],
        consentementImage: {
          accord: Math.random() < 0.82,
          dateSignature: new Date(),
          dateRetrait: null,
        },
        sante,
        vulnerabilite: {
          situationHandicap: false,
          typeHandicap: null,
          amenagementRequis: hasPai,
          orphelin: Math.random() < 0.05 ? 'partiel' : 'non',
          deplaceInterne: false,
          enfantRefugie: false,
          risqueDecrochage: Math.random() < 0.08 ? 'surveille' : 'aucun',
          priseEnChargeSociale: Math.random() < 0.1,
          observations: hasPai ? 'Suivi PAI à présenter en démonstration.' : null,
          miseAJour: new Date(),
        },
        sourceDemo: SOURCE,
      });

      eleves.push({
        _id: eleveId,
        sectionId: section._id,
        sectionNom: section.nom,
        niveau: section.niveau,
        age: section.age,
        parentId,
        teacherId: teacher._id,
        prenom,
        nom,
      });
    }
  }

  await User.insertMany(parentDocs);
  await Eleve.insertMany(eleveDocs);

  const days = recentSchoolDays(5);
  const presenceDocs = [];
  const vqDocs = [];
  for (const eleve of eleves) {
    for (const day of days) {
      const statut =
        Math.random() < 0.88 ? 'present' : Math.random() < 0.5 ? 'absent' : 'justifie';
      for (const session of ['matin', 'apres_midi']) {
        presenceDocs.push({
          ecoleId,
          eleveId: eleve._id,
          sectionId: eleve.sectionId,
          date: new Date(`${day}T00:00:00.000Z`),
          session,
          statut,
          note:
            statut === 'present'
              ? null
              : statut === 'justifie'
                ? 'Justificatif parent reçu.'
                : 'Absence à confirmer auprès du parent.',
          saisiPar: eleve.teacherId.toString(),
          sourceDemo: SOURCE,
        });
      }

      vqDocs.push({
        ecoleId,
        eleveId: eleve._id,
        date: day,
        repas: pick(['bien', 'tout', 'peu']),
        menuCantine: ['riz au gras', 'légumes', 'fruit'],
        platPrincipal: 'Riz au gras',
        accompagnement: 'Légumes',
        dessert: 'Fruit',
        boisson: 'Eau',
        sieste: pick(['courte', 'normale', 'longue']),
        humeur: pick(['heureux', 'neutre', 'excite', 'fatigue']),
        activites: pick([
          ['langage', 'motricité', 'chant'],
          ['graphisme', 'tri de formes', 'lecture image'],
          ['atelier sensoriel', 'comptines', 'jeux libres'],
        ]),
        commentaire: pick([
          `${eleve.prenom} a bien participé aux ateliers.`,
          `${eleve.prenom} progresse dans l'autonomie.`,
          `${eleve.prenom} a apprécié l'activité de motricité.`,
        ]),
        medicamentAdministre: false,
        noteMedicament: null,
        auteurId: eleve.teacherId.toString(),
        sourceDemo: SOURCE,
      });
    }
  }
  await Presence.insertMany(presenceDocs);
  await VieQuotidienne.insertMany(vqDocs);

  const acquisDocs = [];
  for (const eleve of eleves) {
    for (const [domaine, competence] of COMPETENCES) {
      acquisDocs.push({
        ecoleId,
        eleveId: eleve._id,
        competence,
        domaine,
        niveau: pick(['acquis', 'en_cours', 'non_evalue']),
        commentaire: pick([
          'Observation positive, à consolider.',
          'Progrès visible cette semaine.',
          'À accompagner en petit groupe.',
        ]),
        saisiPar: eleve.teacherId.toString(),
        periode: PERIODE_ACQUIS,
        sourceDemo: SOURCE,
      });
    }
  }
  await Acquis.insertMany(acquisDocs);

  const fraisDocs = [];
  const paiementDocs = [];
  for (const eleve of eleves) {
    const inscriptionId = new mongoose.Types.ObjectId();
    const mensualiteId = new mongoose.Types.ObjectId();
    fraisDocs.push(
      {
        _id: inscriptionId,
        ecoleId,
        eleveId: eleve._id,
        libelle: `Inscription ${ANNEE_SCOL}`,
        type: 'INSCRIPTION',
        montantDu: 75000,
        montantPaye: 75000,
        statut: 'SOLDE',
        anneeScol: ANNEE_SCOL,
        dateEcheance: new Date('2026-09-15'),
        sourceDemo: SOURCE,
      },
      {
        _id: mensualiteId,
        ecoleId,
        eleveId: eleve._id,
        libelle: 'Mensualité octobre',
        type: 'MENSUALITE',
        montantDu: 45000,
        montantPaye: Math.random() < 0.7 ? 45000 : 20000,
        statut: Math.random() < 0.7 ? 'SOLDE' : 'PARTIEL',
        anneeScol: ANNEE_SCOL,
        dateEcheance: new Date('2026-10-05'),
        sourceDemo: SOURCE,
      },
    );
    paiementDocs.push({
      ecoleId,
      fraisId: inscriptionId,
      eleveId: eleve._id,
      montant: 75000,
      modePaiement: 'ESPECES',
      reference: `LDN-${eleve._id.toString().slice(-6)}`,
      numeroRecu: `LDN-2026-${String(paiementDocs.length + 1).padStart(5, '0')}`,
      datePaiement: new Date('2026-09-01'),
      saisiPar: eleve.teacherId.toString(),
      sourceDemo: SOURCE,
    });
  }
  await Frais.insertMany(fraisDocs);
  await Paiement.insertMany(paiementDocs);

  const messageDocs = [];
  const expireAt = new Date(Date.now() + 365 * 24 * 3600 * 1000);
  for (const eleve of eleves.slice(0, 24)) {
    messageDocs.push(
      {
        ecoleId,
        expediteurId: eleve.teacherId,
        destinataireId: eleve.parentId,
        sujet: `Point quotidien - ${eleve.prenom}`,
        corps: encrypt(
          `Bonjour, ${eleve.prenom} a bien participé aujourd'hui. Vous pouvez consulter son suivi quotidien dans Doniso.`,
        ),
        lu: Math.random() < 0.5,
        expireAt,
        createdAt: new Date(Date.now() - range(1, 8) * 24 * 3600 * 1000),
        sourceDemo: SOURCE,
      },
      {
        ecoleId,
        expediteurId: eleve.parentId,
        destinataireId: eleve.teacherId,
        sujet: `Merci pour le suivi de ${eleve.prenom}`,
        corps: encrypt(
          `Bonjour, merci pour le retour. Nous avons bien vu les informations dans l'application.`,
        ),
        lu: true,
        expireAt,
        createdAt: new Date(Date.now() - range(1, 7) * 24 * 3600 * 1000),
        sourceDemo: SOURCE,
      },
    );
  }
  await Message.insertMany(messageDocs);

  const eventDocs = [
    {
      titre: 'Réunion de rentrée avec les familles',
      description: 'Présentation de Doniso, des classes et du suivi quotidien.',
      type: 'REUNION',
      destinataires: 'familles',
      days: 3,
      sectionId: null,
    },
    {
      titre: 'Atelier motricité et autonomie',
      description: 'Parcours moteur, autonomie et socialisation par ateliers.',
      type: 'ACTIVITE',
      destinataires: 'ecole',
      days: 7,
      sectionId: null,
    },
    {
      titre: 'Point santé et PAI',
      description: 'Vérification des protocoles santé et contacts urgence.',
      type: 'RAPPEL',
      destinataires: 'familles',
      days: 10,
      sectionId: null,
    },
    {
      titre: 'Sortie découverte',
      description: 'Activité de découverte encadrée pour les grandes sections.',
      type: 'SORTIE',
      destinataires: 'section',
      days: 14,
      sectionId: sections.at(-1)._id,
    },
  ].map((event) => ({
    ecoleId,
    titre: event.titre,
    description: event.description,
    dateDebut: futureDate(event.days, 9),
    dateFin: futureDate(event.days, 11),
    type: event.type,
    destinataires: event.destinataires,
    sectionId: event.sectionId,
    coverMinioPath: null,
    creePar: teacherDocs[0]._id,
    visibleParents: true,
    sourceDemo: SOURCE,
  }));
  await Evenement.insertMany(eventDocs);

  await School.updateOne(
    { _id: ecoleId },
    {
      $set: {
        slug: 'ladoniso',
        pays: 'ML',
        ville: school.ville || 'Bamako',
        typeEtablissement: 'prescolaire',
        anneeScolaireActive: ANNEE_SCOL,
        updatedAt: new Date(),
      },
    },
  );

  console.log(`Présentation Ladonisô prête (${school.nom}, ${ecoleId}).`);
  console.log(`Classes: ${sections.length}`);
  console.log(`Enseignants: ${teacherDocs.length}`);
  console.log(`Élèves: ${eleves.length}`);
  console.log(`Parents: ${parentDocs.length}`);
  console.log(`Présences: ${presenceDocs.length}`);
  console.log(`Vie quotidienne: ${vqDocs.length}`);
  console.log(`Acquis: ${acquisDocs.length}`);
  console.log(`Frais: ${fraisDocs.length}`);
  console.log(`Messages: ${messageDocs.length}`);
  console.log(`Événements: ${eventDocs.length}`);
  console.log('Mot de passe demo: valeur fournie par DEMO_SEED_PASSWORD.');
}

main()
  .catch((err) => {
    console.error(err.message || err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
