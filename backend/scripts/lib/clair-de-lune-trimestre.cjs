/** Scénario fictif de TPS. Horaires locaux d'Abidjan (UTC). */
const assert = require('node:assert/strict');
const { inscrits } = require('./clair-de-lune-vie.cjs');
const demo = 'DÉMO · ';
const iso = (d) => d.toISOString().slice(0, 10);
const heure = (date, hhmm) => new Date(date + 'T' + hhmm + ':00Z');
const present = (p) => ['present', 'cantine'].includes(p.statut);

function calendrier(maintenant, fermetures) {
  // Journées complètes seulement. La fête du 18 a un horaire particulier.
  const jours = [];
  for (
    let d = new Date('2026-09-01');
    iso(d) <= '2026-12-17' && heure(iso(d), '16:30') <= maintenant;
    d.setUTCDate(d.getUTCDate() + 1)
  ) {
    const date = iso(d);
    if ([0, 6].includes(d.getUTCDay())) continue;
    if (date >= '2026-10-26' && date <= '2026-10-30') continue; // pause fictive
    if (
      fermetures.some((f) => iso(f.dateDebut) <= date && date <= iso(f.dateFin))
    )
      continue;
    jours.push(date);
  }
  return jours;
}

const menus = [
  ['Poulet à la tomate', 'Riz aux carottes', 'Papaye'],
  ['Poisson émietté', 'Purée de patate douce', 'Banane'],
  ['Bœuf mijoté', 'Couscous de légumes', 'Compote de pomme'],
  ['Poulet aux herbes', 'Igname écrasée', 'Mangue'],
  ['Lentilles aux légumes', 'Riz blanc', 'Orange'],
  ['Filet de poisson', 'Attiéké et courgette', 'Pastèque'],
  ['Émincé de poulet', 'Pâtes aux légumes', 'Ananas'],
  ['Bœuf à la tomate', 'Purée de banane plantain', 'Papaye'],
  ['Ragoût de légumes', 'Riz au potiron', 'Banane'],
  ['Poulet effiloché', 'Purée de manioc', 'Compote de poire'],
  ['Poisson à la tomate', 'Riz et haricots verts', 'Mangue'],
];
const ateliers = [
  ['Les sons de la cour', 'a imité le chant des oiseaux'],
  ['Pâte à modeler', 'a roulé des boules de plusieurs tailles'],
  ['La ronde des prénoms', 'a salué un camarade par son prénom'],
  ['Transvasement', 'a rempli un petit pot à la cuillère'],
  ['La tour de cubes', 'a construit une tour avec un camarade'],
  ['Imagier des animaux', 'a retrouvé le chat sur deux images'],
  ['Le chemin de rubans', 'a suivi le chemin en tenant une main'],
  ['La boîte à trésors', 'a choisi un objet à montrer au groupe'],
  ['Peinture à l’éponge', 'a superposé deux couleurs'],
  ['Les marionnettes', 'a repris le geste du personnage'],
  ['Tri des couleurs', 'a rapproché deux objets de même couleur'],
];
const agenda = [
  [
    '09-01',
    'RYTHME',
    'Bienvenue dans notre classe',
    'Repérer son casier et choisir une chanson avec sa famille.',
  ],
  [
    '09-10',
    'REUNION',
    'Les premiers jours en TPS',
    'Partager les rituels du matin et présenter le cahier de liaison.',
  ],
  [
    '09-18',
    'ACTIVITE',
    'Premiers repères',
    'Observer comment chacun demande un objet et rejoint le groupe.',
  ],
  [
    '09-24',
    'SORTIE',
    'Promenade au potager',
    'Chercher trois feuilles différentes et arroser les semis.',
  ],
  [
    '10-07',
    'INTERVENANT',
    'La conteuse et le tambour',
    'Reproduire un rythme puis attendre son tour.',
  ],
  [
    '10-15',
    'SORTIE',
    'Visite de la petite bibliothèque',
    'Choisir un album et raconter une page en images.',
  ],
  [
    '10-22',
    'ACTIVITE',
    'Point d’étape en petits groupes',
    'Reprendre le jeu des images et le parcours de cerceaux.',
  ],
  [
    '11-06',
    'ACTIVITE',
    'Le marché des fruits',
    'Nommer, toucher et trier des fruits en petits groupes.',
  ],
  [
    '11-19',
    'SORTIE',
    'Le jardin des senteurs',
    'Retrouver la menthe et comparer les semis de septembre.',
  ],
  [
    '11-27',
    'REUNION',
    'Café des familles',
    'Échanger des astuces pour encourager le rangement autonome.',
  ],
  [
    '12-04',
    'ACTIVITE',
    'Bilan des progrès du trimestre',
    'Observer les mêmes gestes qu’en septembre et préparer le carnet.',
  ],
  [
    '12-14',
    'ACTIVITE',
    'Répétition des comptines',
    'Choisir une chanson ou écouter depuis le coin calme.',
  ],
];
const bilans = ['2026-09-18', '2026-10-22', '2026-12-04'];
const dialogues = [
  [
    '09-02',
    0,
    'Le doudou',
    'Peut-on laisser le doudou dans le casier après l’accueil ?',
    'Oui, nous le retrouverons ensemble avant la sieste.',
  ],
  [
    '09-08',
    1,
    'Le déjeuner',
    'Est-ce que la petite cuillère de la maison est utile ?',
    'Nous avons des cuillères adaptées. Vous retrouverez le détail du repas dans le suivi du jour.',
  ],
  [
    '09-17',
    2,
    'Le jeu des images',
    'Que peut-on reprendre à la maison ce week-end ?',
    'Demain nous jouerons à montrer puis nommer un objet. Deux objets familiers suffisent.',
  ],
  [
    '09-23',
    3,
    'Sortie au potager',
    'Faut-il apporter un arrosoir demain ?',
    'Nous avons les petits arrosoirs. Pensez à une gourde marquée au prénom.',
  ],
  [
    '10-06',
    4,
    'La conteuse',
    'Notre enfant peut-il écouter sans jouer du tambour ?',
    'Bien sûr, il pourra choisir de taper doucement dans ses mains.',
  ],
  [
    '10-14',
    5,
    'Bibliothèque',
    'Les enfants pourront-ils emprunter un livre demain ?',
    'Chaque groupe choisira un album pour le coin lecture de la classe.',
  ],
  [
    '10-21',
    6,
    'Atelier de motricité',
    'Quelle tenue prévoir pour les cerceaux ?',
    'Une tenue souple et des chaussures fermées suffisent.',
  ],
  [
    '11-05',
    7,
    'Marché des fruits',
    'Devons-nous apporter des fruits vendredi ?',
    'Tout est prévu. Vous pouvez déjà chercher un fruit jaune à la maison.',
  ],
  [
    '11-18',
    0,
    'Retour au jardin',
    'Les semis ont-ils grandi depuis septembre ?',
    'Oui, demain nous les comparerons aux premières photos.',
  ],
  [
    '11-26',
    1,
    'Café des familles',
    'Puis-je montrer nos étiquettes de rangement demain ?',
    'Avec plaisir, nous allons essayer cette idée pour les cubes.',
  ],
  [
    '12-01',
    2,
    'Arrivée à midi',
    'La voiture est réparée. Nous arriverons avant le repas.',
    'Merci, une place est prévue à table. Pensez au mot pour la matinée.',
  ],
  [
    '12-02',
    4,
    'Départ après le repas',
    'Je passerai à 12 h 40 pour le rendez-vous à la mairie.',
    'C’est noté. Nous préparerons le sac après le déjeuner.',
  ],
  [
    '12-03',
    3,
    'Bilan du trimestre',
    'Comment allez-vous observer les progrès ?',
    'Nous reprendrons le même imagier et le même parcours qu’en septembre.',
  ],
  [
    '12-09',
    6,
    'Les empreintes',
    'Faut-il prévoir un tablier demain ?',
    'Nous en avons en classe. Les empreintes serviront à décorer une étoile.',
  ],
  [
    '12-15',
    5,
    'Le coin calme',
    'Notre enfant préfère écouter les chansons de loin. Est-ce possible ?',
    'Oui, le coin lecture restera ouvert pendant la fête.',
  ],
  [
    '12-16',
    7,
    'Tri des couleurs',
    'Comment continuer le jeu à la maison ?',
    'Proposez de ranger ensemble les chaussettes de même couleur dans un panier.',
  ],
];

function programmer({ jours, ajouter, sectionId, enseignantId, id, crypto }) {
  const activites = new Map([
    ['2026-12-10', 'Les empreintes de Noël'],
    ['2026-12-16', 'Tri des couleurs'],
  ]);
  for (const [md, type, titre, description] of agenda) {
    const date = '2026-' + md;
    if (!jours.includes(date)) continue;
    if (type !== 'REUNION') activites.set(date, titre);
    const reunion = type === 'REUNION';
    ajouter('Evenement', 'agenda-' + date, {
      titre: demo + titre,
      description,
      type,
      sectionId,
      destinataires: 'section',
      creePar: enseignantId,
      visibleParents: true,
      createdAt: heure(jours[Math.max(0, jours.indexOf(date) - 3)], '07:00'),
      dateDebut: heure(date, reunion ? '15:30' : '09:00'),
      dateFin: heure(date, reunion ? '16:15' : '09:45'),
    });
  }
  for (const [md, i, objet, question, reponse] of dialogues) {
    const date = '2026-' + md;
    if (!jours.includes(date)) continue;
    const parent = id('parent' + i);
    for (const [h, expediteurId, destinataireId, texte] of [
      ['09:52', parent, enseignantId, question],
      ['10:21', enseignantId, parent, reponse],
    ]) {
      const createdAt = heure(date, h);
      const expireAt = new Date(createdAt);
      expireAt.setUTCFullYear(expireAt.getUTCFullYear() + 1);
      ajouter('Message', 'liaison-' + date + h, {
        expediteurId,
        destinataireId,
        sujet: demo + objet,
        corps: crypto.encrypt(demo + texte),
        lu: true,
        createdAt,
        expireAt,
      });
    }
  }
  return activites;
}

function proposerMenu({ ajouter }, date, n) {
  const [platPrincipal, accompagnement, dessert] = menus[n % menus.length];
  const contenu = {
    platPrincipal,
    accompagnement,
    dessert,
    boisson: 'Eau',
    menuCantine: [platPrincipal, accompagnement, dessert, 'Eau'],
  };
  const createdAt = heure(date, '07:10');
  // Un menu est commun à toute l’école. Historique archivé, jamais publié aux autres familles.
  const titre = demo + 'Déjeuner TPS · ' + platPrincipal;
  ajouter('CantineMenu', 'menu-' + date, {
    date,
    titre,
    ...contenu,
    statut: 'archive',
    createdAt,
    allergenes: [
      ...(/poisson/i.test(platPrincipal) ? ['Poisson'] : []),
      ...(/Pâtes|Couscous/.test(accompagnement) ? ['Gluten'] : []),
    ],
    notes:
      demo + 'Menu fictif de TPS, sans valeur nutritionnelle de référence.',
    historique: ['create', 'archive'].map((action, i) => ({
      action,
      at: i ? heure(date, '13:10') : createdAt,
      auteurId: 'DEMO',
      resume: demo + (i ? 'Archivage du menu' : 'Préparation du menu'),
      snapshot: { titre, ...contenu, statut: i ? 'archive' : 'brouillon' },
    })),
  });
  return contenu;
}

function evaluer(
  { ajouter, enseignantId, sectionId, anneeScol, crypto },
  eleveId,
  i,
  date,
  etape,
) {
  const periode = anneeScol + '-T1';
  const traces = [];
  for (const [k, matiere, gestes] of [
    [
      0,
      'Langage',
      [
        'désigne une image',
        'nomme un objet avec aide',
        'nomme un objet seul',
        'nomme deux objets seuls',
      ],
    ],
    [
      1,
      'Motricité',
      [
        'observe le parcours',
        'avance en tenant une main',
        'franchit un obstacle seul',
        'enchaîne deux obstacles',
      ],
    ],
  ]) {
    const score =
      etape === 2
        ? (i + k) % 3 === 0
          ? 2
          : 3 + ((i + k) % 2)
        : 1 + ((i + k) % 2) + Number(etape === 1 && (i + k) % 3 !== 0);
    const texte = matiere + ' · ' + gestes[score - 1];
    traces.push(texte);
    if (etape === 2)
      ajouter('Acquis', 'repere-' + eleveId + k, {
        eleveId,
        periode,
        domaine: matiere,
        saisiPar: String(enseignantId),
        competence: k
          ? 'Suivre un parcours de deux obstacles'
          : 'Retrouver et nommer deux images',
        niveau: score === 4 ? 'acquis' : 'en_cours',
        commentaire: demo + texte,
        createdAt: heure(date, '13:45'),
      });
    const dateEval = heure(date, k ? '09:35' : '09:15');
    ajouter('Evaluation', 'eval-' + eleveId + date + k, {
      eleveId,
      sectionId,
      matiere,
      type: 'participation',
      note: score,
      bareme: 4,
      coefficient: 1,
      trimestre: 'T1',
      anneeScol,
      dateEval,
      createdAt: dateEval,
      saisiPar: enseignantId,
      commentaire: demo + texte + '. Repère d’observation sur quatre niveaux.',
    });
  }
  const bilan = ['Premiers repères', 'Point d’étape', 'Bilan du trimestre'][
    etape
  ];
  ajouter('Observation', 'bilan-' + eleveId + date, {
    eleveId,
    periode,
    auteurId: String(enseignantId),
    auteurNom: 'Enseignante Démo',
    cycle: 'maternelle',
    texteChiffre: crypto.encrypt(demo + bilan + '. ' + traces.join('. ') + '.'),
    createdAt: heure(date, '14:00'),
    visibleParent: true,
    valideeAt: heure(date, '15:00'),
  });
}

// Un seul calendrier alimente les appels, les repas, les observations et les sorties.
function trimestre(ctx) {
  const { jours, ajouter, id, sectionId, enseignantId, anciens } = ctx;
  const activites = programmer(ctx);
  const saisiPar = String(enseignantId);
  const activiteId = id('rythme');
  const creneau = { jour: 'Jeu', heureDebut: '15:30', heureFin: '16:00' };
  ajouter('ActiviteExtraScolaire', 'rythme', {
    nom: demo + 'Éveil musical et percussions',
    categorie: 'art',
    description: 'Reproduire un rythme simple et écouter le groupe.',
    lieu: 'Préau',
    encadrant: 'Aminata (Démo)',
    capacite: 5,
    jours: ['Jeu'],
    creneaux: [creneau],
    heureDebut: creneau.heureDebut,
    heureFin: creneau.heureFin,
    createdBy: 'DEMO',
    createdAt: heure('2026-09-08', '10:00'),
  });
  const musiciens = [0, 1, 3, 5, 7];
  for (const i of [...musiciens, 4]) {
    ajouter('InscriptionActiviteExtraScolaire', 'musique-' + i, {
      eleveId: id('eleve' + i),
      activiteId,
      statut: i === 4 ? 'liste_attente' : 'inscrit',
      createdBy: 'DEMO',
      createdAt: heure('2026-09-11', i === 4 ? '15:00' : '10:00'),
    });
  }
  for (const [n, date] of jours.entries()) {
    const jour = heure(date, '00:00').getUTCDay();
    const menu = proposerMenu(ctx, date, n);
    for (let i = 0; i < 8; i++) {
      const eleveId = id('eleve' + i);
      const cle = eleveId + '-' + date;
      const appel = (session) => {
        const precedent = anciens.appels.get(cle + session);
        if (precedent) return precedent;
        const absent =
          date < '2026-12-01' &&
          !anciens.seances.has(cle) &&
          !activites.has(date) &&
          (n * 7 + i * 13) % 31 === 0;
        return ajouter('Presence', 'appel-' + cle + session, {
          eleveId,
          date: heure(date, '00:00'),
          session,
          saisiPar,
          statut: absent ? 'absent' : 'present',
          enRetard:
            !absent && session === 'matin' && (n * 11 + i * 7) % 29 === 4,
          note: absent ? demo + 'Absence sans justificatif' : null,
          createdAt: heure(date, session === 'matin' ? '08:25' : '13:30'),
        });
      };
      const matin = appel('matin'),
        apres = appel('apres_midi');
      const am = present(matin),
        pm = present(apres);
      const repas =
        anciens.repas.get(cle) ??
        ajouter('CantineRepas', 'dejeuner-' + cle, {
          eleveId,
          sectionId,
          date,
          saisiParId: saisiPar,
          createdAt: heure(date, '12:25'),
          etat:
            !am && !pm
              ? 'absent'
              : (n + i * 5) % 41 === 2
                ? 'non_mange'
                : (n + i) % 6 === 1
                  ? 'partiel'
                  : 'mange',
          notes:
            demo +
            menu.platPrincipal +
            ' et ' +
            menu.accompagnement.toLowerCase(),
        });
      assert.equal(
        repas.etat === 'absent',
        !am && !pm,
        'Repas incompatible avec les appels ' + date,
      );
      const musique =
        jour === 4 && date >= '2026-09-17' && musiciens.includes(i);
      const initiation =
        jour === 3 && date >= '2026-11-25' && inscrits.includes(i);
      if (musique || initiation) {
        const precedent = anciens.seances.get(cle);
        if (precedent)
          assert(
            initiation &&
              precedent.activiteId.equals(id('initiation')) &&
              pm &&
              precedent.statut === 'present',
          );
        else
          ajouter('PresenceActiviteExtraScolaire', 'seance-' + cle, {
            eleveId,
            activiteId: musique ? activiteId : id('initiation'),
            date: heure(date, '00:00'),
            saisiPar: musique ? 'DEMO' : String(id('atelier')),
            statut: pm ? 'present' : 'absent',
            createdAt: heure(date, '15:35'),
          });
      }
      if (!am && !pm) continue;
      const minutes = (v) => String(v).padStart(2, '0');
      const heureArrivee = !am
        ? '11:45'
        : matin.enRetard
          ? '08:1' + i
          : '07:' + minutes(30 + ((n + 3 * i) % 29));
      const heureDepart = !pm
        ? '12:40'
        : musique || initiation
          ? '16:0' + i
          : '15:' + minutes(10 + ((n + 5 * i) % 19));
      const arrivee = heure(date, heureArrivee),
        depart = heure(date, heureDepart);
      ajouter('Pointage', 'portail-' + cle, {
        eleveId,
        sectionId,
        date,
        heureArrivee,
        heureDepart,
        arriveeSaisieLe: arrivee,
        arriveeRecueLe: arrivee,
        departSaisieLe: depart,
        departRecueLe: depart,
        createdAt: arrivee,
      });
      const [atelier, observation] = ateliers[(n + i * 3) % ateliers.length];
      const activite = activites.get(date);
      ajouter('VieQuotidienne', 'suivi-' + cle, {
        eleveId,
        date,
        auteurId: saisiPar,
        ...menu,
        createdAt: heure(date, pm ? '15:00' : '12:35'),
        repas: {
          non_mange: 'rien',
          partiel: 'peu',
          mange: (n + i) % 3 ? 'bien' : 'tout',
        }[repas.etat],
        sieste: pm
          ? ['normale', 'courte', 'normale', 'longue', 'aucune'][(n + i) % 5]
          : null,
        humeur:
          (n + 2 * i) % 9 === 0
            ? 'fatigue'
            : (n + i) % 5
              ? 'heureux'
              : 'neutre',
        activites: am
          ? [...new Set([activite, atelier].filter(Boolean))]
          : ['Lecture au calme'],
        commentaire:
          demo +
          (!am
            ? 'Arrivée avant le déjeuner.'
            : !pm
              ? 'Départ familial après le déjeuner.'
              : 'Aujourd’hui, votre enfant ' + observation + '.'),
      });
      const etape = bilans.indexOf(date);
      if (am && etape >= 0) evaluer(ctx, eleveId, i, date, etape);
    }
  }
}
module.exports = { calendrier, trimestre, iso, heure, present, bilans };
