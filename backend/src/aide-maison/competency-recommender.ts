import { NiveauMaitrise } from '../acquis/acquis.schema';
import { compareAcquisPeriodes } from '../acquis/acquis-periode';

/**
 * Moteur de recommandation « compétence-aware » d'Aide à la maison.
 *
 * Objectif : transformer les RÉSULTATS (notes) et les LACUNES (acquis par
 * compétence) en une liste *priorisée* de cibles pédagogiques concrètes,
 * puis associer à chaque cible des micro-activités maison réalistes.
 *
 * Tout est déterministe et pur (aucune I/O) : le moteur fonctionne hors-ligne,
 * sans appel IA externe — adapté aux déploiements à faible connectivité.
 */

/** Note synthétique par matière (forme produite par buildNotesParMatiere). */
export interface NoteMatiereLite {
  matiere: string;
  moyenne: number;
  nbNotes: number;
  notesFaibles: number;
  tendance: string; // 'hausse' | 'baisse' | 'stagnation' | 'insuffisant'
}

/** Acquis individuel (compétence) tel que stocké pour l'élève. */
export interface AcquisLite {
  competence: string;
  domaine: string | null;
  niveau: NiveauMaitrise;
  periode: string; // ex: '2025-2026-T1' ; anciennes périodes lisibles
}

/** Cible pédagogique priorisée, issue du croisement notes + lacunes + signaux. */
export interface PrioritePedagogique {
  rang: number;
  type: 'competence' | 'matiere';
  cible: string;
  domaine: string;
  score: number; // 0..100
  motif: string;
  signaux: string[];
}

export interface MicroActivite {
  titre: string;
  action: string;
  dureeMinutes: number;
  frequence: string;
  materiel: string[];
}

export interface Fiabilite {
  score: number; // 0..100
  niveau: 'faible' | 'moyenne' | 'elevee';
  message: string;
}

export interface SignauxTransverses {
  tauxAbsence?: number;
  tauxRetard?: number;
  /** Niveau de corrélation notes↔absences (buildIndiceCorrelationNotesAbsences). */
  correlationNiveau?: string;
}

const NON_ACQUIS = new Set<NiveauMaitrise>([
  NiveauMaitrise.EN_COURS,
  NiveauMaitrise.NON_EVALUE,
]);

/** Retire les accents et normalise pour la recherche de catalogue. */
function normaliser(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim();
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Extrait les lacunes (compétences non acquises), dédupliquées par compétence
 * en conservant la période la plus récente.
 */
export function extraireLacunes(acquis: AcquisLite[]): AcquisLite[] {
  const parCompetence = new Map<string, AcquisLite>();
  for (const item of acquis) {
    const existing = parCompetence.get(item.competence);
    if (
      !existing ||
      compareAcquisPeriodes(item.periode, existing.periode) > 0
    ) {
      parCompetence.set(item.competence, item);
    }
  }
  return [...parCompetence.values()].filter((item) =>
    NON_ACQUIS.has(item.niveau),
  );
}

/** Score d'urgence d'une lacune : en_cours (amorcé) > non_evalue. */
function scoreLacune(
  niveau: NiveauMaitrise,
  concentrationDomaine: number,
): number {
  const base = niveau === NiveauMaitrise.EN_COURS ? 60 : 48;
  const concentration = clamp((concentrationDomaine - 1) * 6, 0, 20);
  return clamp(base + concentration, 0, 95);
}

/** Score d'une matière fragile (notes). */
function scoreMatiere(note: NoteMatiereLite): number {
  let score = note.moyenne < 10 ? 55 : 45;
  score += clamp(note.notesFaibles * 8, 0, 24);
  if (note.tendance === 'baisse') score += 14;
  if (note.moyenne < 8) score += 10;
  return clamp(score, 0, 95);
}

/**
 * Construit la liste priorisée de cibles pédagogiques en croisant :
 *  - les lacunes par compétence (acquis en cours / non évalués) ;
 *  - les matières fragiles (moyenne < 10 ou ≥ 2 notes faibles) ;
 *  - les signaux transverses (tendance en baisse, corrélation assiduité).
 */
export function buildPrioritesPedagogiques(
  notes: NoteMatiereLite[],
  acquis: AcquisLite[],
  signaux: SignauxTransverses = {},
  limite = 5,
): PrioritePedagogique[] {
  const lacunes = extraireLacunes(acquis);

  // Concentration de lacunes par domaine (un domaine très lacunaire prime).
  const concentration = new Map<string, number>();
  for (const lacune of lacunes) {
    const domaine = lacune.domaine ?? 'Compétences';
    concentration.set(domaine, (concentration.get(domaine) ?? 0) + 1);
  }

  const matieresFragiles = notes.filter(
    (note) => note.moyenne < 10 || note.notesFaibles >= 2,
  );
  const matieresFragilesNorm = new Set(
    matieresFragiles.map((m) => normaliser(m.matiere)),
  );

  const assiduiteDegradee =
    (signaux.tauxAbsence ?? 0) >= 10 || (signaux.tauxRetard ?? 0) >= 10;

  const prioritesCompetences: Omit<PrioritePedagogique, 'rang'>[] = lacunes.map(
    (lacune) => {
      const domaine = lacune.domaine ?? 'Compétences';
      const signauxCible: string[] = [
        lacune.niveau === NiveauMaitrise.EN_COURS
          ? 'acquis_en_cours'
          : 'non_evalue',
      ];
      let score = scoreLacune(lacune.niveau, concentration.get(domaine) ?? 1);
      if ((concentration.get(domaine) ?? 0) >= 3) {
        signauxCible.push('concentration_domaine');
      }
      // Renfort croisé : la compétence appartient à une matière déjà fragile.
      if (matieresFragilesNorm.has(normaliser(domaine))) {
        score = clamp(score + 8, 0, 97);
        signauxCible.push('confirme_par_notes');
      }
      if (assiduiteDegradee) {
        signauxCible.push('correle_assiduite');
      }
      return {
        type: 'competence' as const,
        cible: lacune.competence,
        domaine,
        score,
        motif: `Compétence « ${lacune.competence} » ${
          lacune.niveau === NiveauMaitrise.EN_COURS
            ? 'en cours d’acquisition'
            : 'non encore évaluée'
        } dans ${domaine}.`,
        signaux: signauxCible,
      };
    },
  );

  const prioritesMatieres: Omit<PrioritePedagogique, 'rang'>[] =
    matieresFragiles.map((note) => {
      const signauxCible: string[] = ['note_faible'];
      if (note.tendance === 'baisse') signauxCible.push('tendance_baisse');
      if (note.moyenne < 8) signauxCible.push('moyenne_critique');
      if (assiduiteDegradee) signauxCible.push('correle_assiduite');
      return {
        type: 'matiere' as const,
        cible: note.matiere,
        domaine: note.matiere,
        score: scoreMatiere(note),
        motif: `Moyenne ${note.moyenne}/20 en ${note.matiere}${
          note.notesFaibles > 0
            ? ` avec ${note.notesFaibles} note(s) faible(s)`
            : ''
        }${note.tendance === 'baisse' ? ', tendance en baisse' : ''}.`,
        signaux: signauxCible,
      };
    });

  return [...prioritesCompetences, ...prioritesMatieres]
    .sort((a, b) => b.score - a.score)
    .slice(0, limite)
    .map((priorite, index) => ({ rang: index + 1, ...priorite }));
}

/**
 * Catalogue curaté de micro-activités maison par domaine pédagogique.
 * Court, réalisable au téléphone, sans matériel coûteux.
 */
const CATALOGUE: Record<string, MicroActivite[]> = {
  langage: [
    {
      titre: 'Lecture partagée',
      action:
        'Lire à voix haute un texte très court, puis demander à l’enfant de le raconter avec ses propres mots.',
      dureeMinutes: 12,
      frequence: '4 fois par semaine',
      materiel: ['un livre ou une image', 'un endroit calme'],
    },
    {
      titre: 'Chasse aux sons',
      action:
        'Choisir un son (ex. « ch ») et chercher ensemble 5 mots qui le contiennent à la maison.',
      dureeMinutes: 8,
      frequence: '3 fois par semaine',
      materiel: ['aucun'],
    },
  ],
  mathematiques: [
    {
      titre: 'Compter le quotidien',
      action:
        'Compter ensemble des objets réels (couverts, fruits) puis demander « combien si j’en ajoute un ? ».',
      dureeMinutes: 10,
      frequence: '4 fois par semaine',
      materiel: ['objets de la maison'],
    },
    {
      titre: 'Petits problèmes oraux',
      action:
        'Poser une situation simple (« tu as 3 billes, on t’en donne 2 ») et laisser l’enfant trouver, puis expliquer.',
      dureeMinutes: 10,
      frequence: '3 fois par semaine',
      materiel: ['cailloux ou jetons'],
    },
  ],
  motricite: [
    {
      titre: 'Tracés guidés',
      action:
        'Faire repasser des lignes et des boucles avec le doigt puis avec un crayon, sans forcer la vitesse.',
      dureeMinutes: 10,
      frequence: '3 fois par semaine',
      materiel: ['feuille', 'crayon'],
    },
  ],
  sciences: [
    {
      titre: 'Observer et décrire',
      action:
        'Observer un objet du quotidien et demander à l’enfant de décrire ce qu’il voit, puis de poser une question.',
      dureeMinutes: 10,
      frequence: '2 fois par semaine',
      materiel: ['un objet du quotidien'],
    },
  ],
};

const CATALOGUE_DEFAUT: MicroActivite[] = [
  {
    titre: 'Reprise guidée',
    action:
      'Reprendre un exercice récent : refaire un exemple ensemble, puis laisser l’enfant en faire un seul seul.',
    dureeMinutes: 12,
    frequence: '4 fois par semaine',
    materiel: ['cahier', 'ancien exercice'],
  },
];

/** Associe un domaine/matière à des micro-activités du catalogue. */
export function microActivitesPour(domaineOuMatiere: string): MicroActivite[] {
  const key = normaliser(domaineOuMatiere);
  if (
    key.includes('langage') ||
    key.includes('lecture') ||
    key.includes('francais')
  ) {
    return CATALOGUE.langage;
  }
  if (
    key.includes('math') ||
    key.includes('nombre') ||
    key.includes('numerat') ||
    key.includes('calcul')
  ) {
    return CATALOGUE.mathematiques;
  }
  if (
    key.includes('motric') ||
    key.includes('graphisme') ||
    key.includes('ecriture')
  ) {
    return CATALOGUE.motricite;
  }
  if (
    key.includes('science') ||
    key.includes('decouverte') ||
    key.includes('monde')
  ) {
    return CATALOGUE.sciences;
  }
  return CATALOGUE_DEFAUT;
}

/** Top compétences à travailler en priorité (libellés concrets des lacunes). */
export function competencesPrioritaires(
  acquis: AcquisLite[],
  limite = 4,
): Array<{ competence: string; domaine: string; niveau: NiveauMaitrise }> {
  return extraireLacunes(acquis)
    .sort((a, b) => {
      // en_cours avant non_evalue (plus actionnable), puis période récente.
      const rank = (n: NiveauMaitrise) =>
        n === NiveauMaitrise.EN_COURS ? 0 : 1;
      if (rank(a.niveau) !== rank(b.niveau))
        return rank(a.niveau) - rank(b.niveau);
      return compareAcquisPeriodes(b.periode, a.periode);
    })
    .slice(0, limite)
    .map((item) => ({
      competence: item.competence,
      domaine: item.domaine ?? 'Compétences',
      niveau: item.niveau,
    }));
}

/**
 * Indice de fiabilité du profil : plus on a d'évaluations, de périodes et
 * d'acquis renseignés, plus le conseil est étayé. Sert de garde-fou et
 * alimente la jauge de confiance affichée à l'utilisateur.
 */
export function computeFiabilite(
  nbEvaluations: number,
  nbPeriodes: number,
  nbAcquis: number,
): Fiabilite {
  const score = clamp(
    Math.min(40, nbEvaluations * 5) +
      Math.min(30, nbPeriodes * 10) +
      Math.min(30, nbAcquis * 3),
    0,
    100,
  );
  if (score < 40) {
    return {
      score,
      niveau: 'faible',
      message:
        'Peu de données disponibles : les conseils restent généraux et une revue enseignant est recommandée.',
    };
  }
  if (score < 70) {
    return {
      score,
      niveau: 'moyenne',
      message:
        'Données partielles : les priorités sont indicatives et gagneront en précision avec plus d’évaluations.',
    };
  }
  return {
    score,
    niveau: 'elevee',
    message:
      'Données suffisantes : les priorités s’appuient sur plusieurs périodes et compétences.',
  };
}
