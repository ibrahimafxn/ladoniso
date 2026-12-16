/** Complément du seed de classe, réservé aux profils fictifs de TPS Démo.
 * Les messages sont des données de présentation. Aucun service d'envoi n'est appelé.
 */
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { resolve } = require('node:path');
const mongoose = require('mongoose');

const demo = 'DÉMO · ';
const inscrits = [0, 2, 6];
const heureAbidjan = (date, heure) => new Date(date + 'T' + heure + ':00Z');
const calendrier = [
  [
    '2026-12-10',
    '09:00',
    '09:30',
    'ACTIVITE',
    'Les empreintes de Noël',
    'Les enfants décorent une grande étoile avec leurs empreintes. Les familles la retrouveront à l’entrée le jour de la fête.',
    'arts-plastiques',
  ],
  [
    '2026-12-16',
    '15:30',
    '16:00',
    'REUNION',
    'Préparer la fête de Noël en équipe',
    'En salle des maîtres, répartir l’accueil, le goûter et les départs. Tester la musique à faible volume et préparer le coin calme.',
    null,
    false,
  ],
  [
    '2026-12-17',
    '09:00',
    '09:20',
    'RAPPEL',
    'Demain, une touche de rouge ou de vert',
    'Un vêtement habituel suffit pour la fête. Aucun achat ni goûter à apporter. Merci de signaler tout changement de personne à la sortie.',
  ],
  [
    '2026-12-18',
    '09:00',
    '10:30',
    'ACTIVITE',
    'Fête de Noël en famille',
    'Rendez-vous sous le préau à 9 h. Au programme, comptines à gestes, décoration du sapin et goûter préparé par l’école. Un coin lecture reste ouvert aux enfants qui préfèrent le calme. Départs à 10 h 30 avec les adultes autorisés.',
    'noel-tps',
  ],
  [
    '2027-01-05',
    '08:15',
    '08:45',
    'RYTHME',
    'Retrouvailles autour des doudous',
    'Accueil en petits groupes dans la classe. Chaque enfant peut apporter son doudou étiqueté et choisir une comptine pour retrouver ses repères.',
  ],
  [
    '2027-01-14',
    '09:15',
    '09:45',
    'INTERVENANT',
    'Une histoire à deux voix',
    'Dans le coin lecture, une maman et l’enseignante racontent une histoire en français et en dioula. Les enfants imitent les animaux du récit.',
    'lecture-partagee',
  ],
  [
    '2027-01-22',
    '15:30',
    '17:00',
    'REUNION',
    'Rendez-vous des familles autour du portfolio',
    'Créneaux individuels de dix minutes sur rendez-vous. Choisissons ensemble un progrès à célébrer et un petit geste à encourager à la maison.',
  ],
  [
    '2027-02-04',
    '08:45',
    '09:30',
    'SORTIE',
    'Explorateurs du jardin',
    'Promenade au jardin pédagogique de l’école. Toucher les feuilles, sentir la menthe et arroser les semis. Prévoir un chapeau et une gourde marquée au prénom.',
    'jardin-pedagogique',
  ],
  [
    '2027-03-12',
    '08:30',
    '09:30',
    'ACTIVITE',
    'La matinée des petits champions',
    'Enfant et parent font équipe pour franchir les cerceaux et transporter des balles. Rendez-vous dans la cour en chaussures souples.',
    'parcours-cerceaux',
  ],
];

async function agenda({ ajouter, fichier, ecoleId, sectionId, enseignantId }) {
  for (const [
    date,
    debut,
    fin,
    type,
    titre,
    description,
    photo,
    visibleParents = true,
  ] of calendrier) {
    let coverMinioPath = null;
    if (photo) {
      const base = resolve(
        __dirname,
        '../../assets/clair-de-lune-gallery',
        photo,
      );
      const buffer =
        photo === 'noel-tps'
          ? await require('sharp')(base + '.svg')
              .webp()
              .toBuffer()
          : await readFile(base + '.webp');
      coverMinioPath = fichier(
        ecoleId + '/agenda/demo-tps-' + date + '.webp',
        buffer,
        'image/webp',
      );
    }
    ajouter('Evenement', 'agenda-' + date, {
      titre: demo + titre,
      description,
      type,
      sectionId,
      destinataires: 'section',
      dateDebut: heureAbidjan(date, debut),
      dateFin: heureAbidjan(date, fin),
      visibleParents,
      creePar: enseignantId,
      coverMinioPath,
      createdAt: heureAbidjan('2026-12-01', '10:00'),
    });
  }
}

function conversations({ ajouter, id, crypto }, direction) {
  function echange(compte, date, objet, tours) {
    for (const [heure, auteur, texte] of tours) {
      const entrant = auteur !== 'direction';
      const createdAt = heureAbidjan(date, heure);
      const expireAt = new Date(createdAt);
      expireAt.setUTCFullYear(expireAt.getUTCFullYear() + 1);
      ajouter('Message', 'message-' + date + heure, {
        expediteurId: entrant ? id(compte) : direction,
        destinataireId: entrant ? direction : id(compte),
        sujet: demo + objet,
        corps: crypto.encrypt(demo + texte),
        lu: true,
        createdAt,
        expireAt,
      });
    }
  }
  echange('parent7', '2026-12-11', 'Absence du vendredi 11 décembre', [
    [
      '07:32',
      'parent',
      'Bonjour, nous avons un rendez-vous familial hors d’Abidjan. Notre enfant sera absent toute la journée. Faut-il prévenir aussi la cantine ?',
    ],
    [
      '07:50',
      'direction',
      'Bonjour, nous prévenons la cantine. Merci de déposer votre mot pour le matin et l’après-midi dans Présences.',
    ],
    [
      '08:10',
      'parent',
      'Les deux demandes sont déposées. Merci d’avoir prévenu la cantine, à lundi !',
    ],
  ]);
  echange('enseignant', '2026-12-14', 'Un coin calme pendant la fête', [
    [
      '10:10',
      'enseignante',
      'Pendant la répétition, plusieurs petits ont préféré regarder le groupe depuis le tapis. Peut-on garder le coin lecture ouvert vendredi ?',
    ],
    [
      '10:26',
      'direction',
      'Oui, installons les coussins près de la bibliothèque, loin de l’enceinte. Les enfants pourront rejoindre les comptines à leur rythme.',
    ],
    [
      '10:38',
      'enseignante',
      'Je prépare les imagiers et les marionnettes. Je montrerai aussi ce coin aux familles à leur arrivée.',
    ],
  ]);
  echange('parent3', '2026-12-14', 'Lire ensemble en janvier', [
    [
      '15:06',
      'parent',
      'Bonjour, ma mère raconte souvent des histoires en dioula. Pourrais-je en raconter une aux enfants en janvier ?',
    ],
    [
      '15:28',
      'direction',
      'Avec plaisir. Nous vous proposons le jeudi 14 janvier à 9 h 15. L’enseignante reprendra les passages en français, avec les gestes des animaux.',
    ],
    [
      '15:42',
      'parent',
      'C’est parfait. Je viendrai avec trois marionnettes pour faire participer les enfants.',
    ],
  ]);
  echange('parent6', '2026-12-15', 'La tenue pour le goûter de Noël', [
    [
      '08:22',
      'parent',
      'Bonjour, faut-il une tenue spéciale pour vendredi ? Nous avons un petit tee-shirt vert. Peut-on apporter un gâteau ?',
    ],
    [
      '08:37',
      'direction',
      'Le tee-shirt vert ira très bien ! L’école se charge du goûter pour respecter les consignes alimentaires de chacun. Nous vous attendons sous le préau à 9 h.',
    ],
  ]);
  echange('enseignant', '2026-12-15', 'Portfolios et rendez-vous de janvier', [
    [
      '14:15',
      'direction',
      'Pour les rendez-vous du 22 janvier, pourrions-nous montrer à chaque famille deux productions réalisées à quelques semaines d’intervalle ?',
    ],
    [
      '14:44',
      'enseignante',
      'Oui. Je propose le premier tri de couleurs et l’atelier des empreintes. On verra comment les enfants choisissent et nomment les couleurs.',
    ],
    [
      '15:02',
      'direction',
      'Très bien. Réservons dix minutes par famille et terminons chaque échange par une idée de jeu à refaire à la maison.',
    ],
  ]);
  echange('enseignant', '2026-12-16', 'Répartition des rôles pour vendredi', [
    [
      '08:12',
      'enseignante',
      'L’étoile des enfants est prête. Qui accueillera les familles vendredi pendant que je lance la première comptine ?',
    ],
    [
      '08:31',
      'direction',
      'Je prendrai l’accueil sous le préau. Gardons la liste des adultes autorisés à la sortie. Nous ferons le point à 15 h 30 en salle des maîtres.',
    ],
    [
      '08:45',
      'enseignante',
      'Entendu, j’apporte le déroulé et la liste de la classe. Nous pourrons tester le volume de la musique ensemble.',
    ],
  ]);
}

async function justificatifs(ctx, direction, eleves) {
  const {
    db,
    ecoleId,
    sourceDemo,
    enseignantId,
    ajouter,
    fichier,
    specimen,
    id,
  } = ctx;
  const absences = await db
    .collection('presences')
    .find({
      ecoleId,
      sourceDemo,
      isSynthetic: true,
      statut: 'justifie',
      eleveId: { $in: eleves.map((e) => e._id) },
    })
    .sort({ date: 1 })
    .toArray();
  const motifs = new Map([
    [
      1,
      'Une démarche administrative a nécessité notre présence en famille toute la journée.',
    ],
    [
      3,
      'Notre enfant est resté à la maison pour se reposer. Le retour en classe est prévu demain.',
    ],
    [
      5,
      'Nous avons dû accompagner un proche hors de la ville pour la journée.',
    ],
    [
      7,
      'Un rendez-vous familial hors d’Abidjan nous a retenus toute la journée.',
    ],
  ]);
  // Deux demi-journées hors de la période d’appel initiale. Aucun appel existant remplacé.
  for (const [i, date, session, motif] of [
    [
      2,
      '2026-12-01',
      'matin',
      'Notre véhicule est tombé en panne ce matin. Nous avons pu rejoindre l’école pour le déjeuner.',
    ],
    [
      4,
      '2026-12-02',
      'apres_midi',
      'Nous avons récupéré notre enfant après le déjeuner pour un rendez-vous à la mairie.',
    ],
  ]) {
    const cle = {
      ecoleId,
      eleveId: id('eleve' + i),
      date: heureAbidjan(date, '00:00'),
      session,
    };
    assert(
      !(await db.collection('presences').findOne(cle)),
      'Appel déjà saisi',
    );
    motifs.set(i, motif);
    absences.push(
      ajouter('Presence', 'absence' + i, {
        ...cle,
        statut: 'absent',
        saisiPar: String(enseignantId),
        note: demo + 'Mot de la famille à examiner',
        createdAt: heureAbidjan(date, i === 2 ? '08:00' : '13:30'),
      }),
    );
  }
  for (const { eleveId, date, session, statut } of absences) {
    const eleve = eleves.find((e) => e._id.equals(eleveId));
    const i = eleves.indexOf(eleve);
    const accepte = statut === 'justifie';
    const iso = date.toISOString().slice(0, 10);
    const motif =
      motifs.get(i) ??
      'Un déplacement familial a empêché notre enfant de venir en classe.';
    const periode = session === 'matin' ? 'matin' : 'après-midi';
    const originalName = 'demo-absence-' + iso + '-' + session + '.pdf';
    const buffer = await specimen(
      'Mot de la famille',
      [
        eleve.prenom + ' ' + eleve.nom,
        iso.split('-').reverse().join('/') + ' · ' + periode,
        '',
        motif,
        '',
        'Responsable légal fictif · TPS Démo',
      ].join('\n'),
    );
    const objectPath = fichier(
      ecoleId + '/' + eleveId + '/absence-justifications/' + originalName,
      buffer,
      'application/pdf',
    );
    ajouter('AbsenceJustification', 'mot-' + eleveId + iso + session, {
      eleveId,
      parentId: eleve.parentIds[0],
      date,
      session,
      statut: accepte ? 'acceptee' : 'en_attente',
      note: demo + motif,
      piece: {
        objectPath,
        originalName,
        mimeType: 'application/pdf',
        size: buffer.length,
      },
      createdAt: heureAbidjan(
        iso,
        accepte ? '08:05' : session === 'matin' ? '11:45' : '14:05',
      ),
      ...(accepte && {
        decisionNote: demo + 'Mot de la famille reçu pour cette journée.',
        decidedAt: heureAbidjan(iso, '16:15'),
        decidedBy: direction,
      }),
    });
  }
}

async function activite({ compte, ajouter, id }, direction) {
  const responsable = await compte(
    'atelier',
    'RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE',
    'Mariam',
    'Animatrice (Démo)',
    {
      createdAt: heureAbidjan('2026-11-02', '09:00'),
    },
  );
  const createdBy = String(direction);
  const creneau = { jour: 'Mer', heureDebut: '15:30', heureFin: '16:00' };
  const atelier = ajouter('ActiviteExtraScolaire', 'initiation', {
    nom: demo + 'Initiation à l’islam',
    categorie: 'religion',
    description:
      'Atelier facultatif sur autorisation familiale. Une courte histoire, une comptine et un jeu autour des salutations, du partage et de la bienveillance.',
    lieu: 'Salle des contes',
    encadrant: 'Mariam (Démo)',
    responsableId: responsable._id,
    capacite: 8,
    cout: 0,
    jours: [creneau.jour],
    creneaux: [creneau],
    heureDebut: creneau.heureDebut,
    heureFin: creneau.heureFin,
    createdAt: heureAbidjan('2026-11-03', '10:00'),
    createdBy,
  });
  for (const i of inscrits) {
    const eleveId = id('eleve' + i);
    const activiteId = atelier._id;
    ajouter('InscriptionActiviteExtraScolaire', 'inscription-atelier' + i, {
      eleveId,
      activiteId,
      createdBy,
      createdAt: heureAbidjan('2026-11-16', '09:30'),
      notes: demo + 'Accord familial simulé du 13 novembre 2026.',
    });
    for (const date of ['2026-11-25', '2026-12-02', '2026-12-09']) {
      ajouter('PresenceActiviteExtraScolaire', 'atelier-' + date + i, {
        eleveId,
        activiteId,
        date: heureAbidjan(date, '00:00'),
        saisiPar: String(responsable._id),
        statut: 'present',
        createdAt: heureAbidjan(date, '15:35'),
      });
    }
  }
}

async function autorisations(
  { db, id, ecoleId, sourceDemo, sectionId },
  session,
  appliquer,
) {
  const scope = { ecoleId, sourceDemo, isSynthetic: true };
  const le = heureAbidjan('2026-11-13', '15:00');
  const preuve = demo + 'Choix fictif de la famille pour l’atelier facultatif';
  for (const i of inscrits) {
    const eleveId = id('eleve' + i);
    const filtre = {
      ...scope,
      eleveId,
      _id: id('consentement' + i + 'INITIATION_RELIGIEUSE'),
      type: 'INITIATION_RELIGIEUSE',
      accord: false,
      dateRetrait: null,
      historique: { $size: 0 },
      preuve: 'DÉMO · simulation',
    };
    const initial = await db
      .collection('consentements')
      .findOne(filtre, { session });
    assert(initial, 'Consentement initial différent du scénario, arrêt.');
    const enfant = {
      ...scope,
      sectionId,
      _id: eleveId,
      actif: true,
      'autorisations.initiationIslamique': false,
    };
    assert(await db.collection('eleves').findOne(enfant, { session }));
    if (!appliquer) continue;
    const par = 'Famille fictive (Démo)';
    const accord = await db.collection('consentements').updateOne(
      filtre,
      {
        $set: {
          accord: true,
          dateSignature: le,
          preuve,
          updatedAt: new Date(),
        },
        $push: {
          historique: {
            $each: [
              {
                action: 'REFUS',
                le: initial.dateSignature,
                par,
                preuve: initial.preuve,
              },
              { action: 'ACCORD', le, par, preuve },
            ],
          },
        },
      },
      { session },
    );
    assert.equal(accord.modifiedCount, 1);
    const profil = await db.collection('eleves').updateOne(
      enfant,
      {
        $set: {
          'autorisations.initiationIslamique': true,
          updatedAt: new Date(),
        },
      },
      { session },
    );
    assert.equal(profil.modifiedCount, 1);
  }
}

async function acteurs(ctx, session) {
  const { db, ecoleId, sourceDemo, sectionId, id, enseignantId } = ctx;
  await ctx.verifier(session);
  const school = await db
    .collection('schools')
    .findOne({ _id: ecoleId }, { session, projection: { adminEmail: 1 } });
  assert(school.adminEmail);
  const direction = await db.collection('users').findOne(
    {
      ecoleId: String(ecoleId),
      email: school.adminEmail,
      roles: { $in: ['ADMIN', 'DIRECTEUR'] },
    },
    { session, projection: { _id: 1 } },
  );
  assert(direction, 'Compte de direction introuvable');
  const scope = { sourceDemo, isSynthetic: true, ecoleId };
  assert(
    await db
      .collection('sections')
      .findOne(
        { ...scope, _id: sectionId, active: true, enseignantId },
        { session },
      ),
  );
  const eleves = await db
    .collection('eleves')
    .find(
      { ...scope, sectionId, actif: true },
      {
        session,
        projection: { parentIds: 1, nom: 1, prenom: 1 },
      },
    )
    .toArray();
  assert.equal(eleves.length, 8);
  const comptes = await db
    .collection('users')
    .find(
      { ...scope, ecoleId: String(ecoleId) },
      {
        session,
        projection: { roles: 1, email: 1 },
      },
    )
    .toArray();
  const compte = (cle, role) =>
    assert(
      comptes.some(
        (u) =>
          u._id.equals(id(cle)) &&
          u.roles.includes(role) &&
          u.email === cle + '.cdl26@example.invalid',
      ),
    );
  compte('enseignant', 'ENSEIGNANT');
  const enfants = eleves.map((_, i) => {
    const enfant = eleves.find((e) => e._id.equals(id('eleve' + i)));
    assert(
      enfant?.parentIds.length === 1 &&
        enfant.parentIds[0].equals(id('parent' + i)),
    );
    compte('parent' + i, 'PARENT');
    return enfant;
  });
  return { direction: direction._id, enfants };
}

async function bilan(ctx, direction) {
  const { db, ecoleId, id, sourceDemo, sectionId, crypto, stockage } = ctx;
  const scope = { ecoleId, sourceDemo, isSynthetic: true };
  const lire = (nom, filtre = {}) =>
    db
      .collection(nom)
      .find({ ...scope, lotDemo: { $exists: false }, ...filtre })
      .toArray();
  const evenements = await lire('evenements', {
    sectionId,
    destinataires: 'section',
  });
  assert.equal(evenements.length, calendrier.length);
  const messages = await lire('messages');
  const recus = messages.filter((m) =>
    direction.equals(m.destinataireId),
  ).length;
  const envoyes = messages.filter((m) =>
    direction.equals(m.expediteurId),
  ).length;
  assert.equal(recus + envoyes, 17);
  for (const m of messages) {
    assert(
      m.lu &&
        m.sujet.startsWith(demo) &&
        crypto.decrypt(m.corps).startsWith(demo),
    );
  }
  const demandes = await lire('absence_justifications');
  assert.equal(demandes.length, 10);
  const appels = await lire('presences');
  for (const d of demandes) {
    const p = appels.find(
      (a) =>
        a.eleveId.equals(d.eleveId) &&
        +a.date === +d.date &&
        a.session === d.session,
    );
    assert.equal(p?.statut, d.statut === 'acceptee' ? 'justifie' : 'absent');
  }
  const activiteId = id('initiation');
  const inscriptions = await lire('inscriptions_activites_extra_scolaires', {
    activiteId,
    statut: 'inscrit',
  });
  assert.equal(inscriptions.length, inscrits.length);
  const seances = await lire('presences_activites_extra_scolaires', {
    activiteId,
  });
  const accords = await lire('consentements', {
    type: 'INITIATION_RELIGIEUSE',
    accord: true,
    dateRetrait: null,
  });
  const eleves = await lire('eleves', {
    sectionId,
    'autorisations.initiationIslamique': true,
  });
  for (const i of inscrits) {
    const correspond = (ligne) => ligne.eleveId.equals(id('eleve' + i));
    assert(
      inscriptions.some(correspond) &&
        accords.some(correspond) &&
        eleves.some((e) => e._id.equals(id('eleve' + i))),
    );
    assert.equal(seances.filter(correspond).length, 3);
  }
  const fichiers = [
    ...demandes.map((d) => d.piece.objectPath),
    ...evenements.map((e) => e.coverMinioPath).filter(Boolean),
  ];
  await Promise.all(
    fichiers.map(async (path) =>
      assert(await stockage.objectExists(path), 'Fichier manquant'),
    ),
  );
  console.log({
    evenements: evenements.length,
    recus,
    envoyes,
    fichiers: fichiers.length,
    demandesEnAttente: demandes.filter((d) => d.statut === 'en_attente').length,
    demandesAcceptees: demandes.filter((d) => d.statut === 'acceptee').length,
    inscrits: inscriptions.length,
    presencesAtelier: seances.length,
  });
}

async function enrichir(ctx) {
  const {
    db,
    ecoleId,
    sourceDemo,
    id,
    documents,
    series,
    apply,
    transfererFichiers,
  } = ctx;
  const { direction, enfants } = await acteurs(ctx);
  if (
    await db.collection('activites_extra_scolaires').findOne({
      ecoleId,
      sourceDemo,
      isSynthetic: true,
      _id: id('initiation'),
    })
  ) {
    console.log('Scénario déjà installé. Vérification sans écriture.');
    return bilan(ctx, direction);
  }
  await autorisations(ctx, undefined, false);
  await agenda(ctx);
  conversations(ctx, direction);
  await justificatifs(ctx, direction, enfants);
  await activite(ctx, direction);
  for (const doc of documents) await doc.validate();
  assert.equal(series.get('absence_justifications').length, 10);
  assert.equal(series.get('messages').length, 17);
  console.log(Object.fromEntries([...series].map(([k, v]) => [k, v.length])));
  if (!apply) return console.log('Simulation terminée sans écriture.');
  await transfererFichiers();
  await mongoose.connection.transaction(async (session) => {
    const actuel = await acteurs(ctx, session);
    assert(actuel.direction.equals(direction));
    await autorisations(ctx, session, true);
    for (const [collection, lignes] of series) {
      await db.collection(collection).insertMany(lignes, { session });
    }
  });
  await bilan(ctx, direction);
}

module.exports = { enrichir, acteurs, inscrits };
