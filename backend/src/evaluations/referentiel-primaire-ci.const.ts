/**
 * Référentiel synthétique des acquis structurants du primaire ivoirien.
 *
 * Sources officielles : programmes éducatifs et guides d'exécution DPFC :
 * https://dpfc-ci.net/?page_id=289
 * Documents par niveau : CP1.pdf, CP2.pdf, CE1.pdf, CE2.pdf, CM1.pdf, CM2.pdf.
 * Le bulletin reprend des acquis observables synthétisés à partir des
 * compétences, thèmes et habiletés de ces programmes. Il ne remplace pas les
 * progressions pédagogiques détaillées de la DPFC.
 */

export const NIVEAUX_PRIMAIRE = [
  'CP1',
  'CP2',
  'CE1',
  'CE2',
  'CM1',
  'CM2',
] as const;
export type NiveauPrimaire = (typeof NIVEAUX_PRIMAIRE)[number];

export interface CompetencePrimaireCi {
  code: string;
  domaine: string;
  libelle: string;
  ordre: number;
  /** Anciens libellés acceptés pour préserver les évaluations déjà saisies. */
  aliases?: string[];
}

export interface SourceReferentielPrimaire {
  organisme: 'MENA-DPFC';
  /** Version interne Doniso de la synthèse, pas un numéro de version ministériel. */
  version: 'DONISO-DPFC-PRIMAIRE-2026.1';
  niveau: NiveauPrimaire;
  url: string;
  consulteLe: '2026-07-04';
}

const BASE_URL =
  'https://dpfc-ci.net/wp-content/uploads//dpfc_fichiers/Programmes/prg_primaires';

const DOMAINES_OFFICIELS: Record<string, string> = {
  EDHC: "Éducation aux droits de l'homme et à la citoyenneté",
  AEC: "Activités d'expression et de création",
  EPS: 'Éducation physique et sportive',
};

const c = (
  niveau: NiveauPrimaire,
  domaine: string,
  index: number,
  libelle: string,
  aliases?: string[],
): CompetencePrimaireCi => ({
  code: `${niveau}-${domaine
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z]/g, '')
    .slice(0, 4)
    .toUpperCase()}-${String(index).padStart(2, '0')}`,
  domaine: DOMAINES_OFFICIELS[domaine] ?? domaine,
  libelle,
  ordre: index,
  ...(aliases?.length ? { aliases } : {}),
});

export const REFERENTIEL_PRIMAIRE_CI: Record<
  NiveauPrimaire,
  readonly CompetencePrimaireCi[]
> = {
  CP1: [
    c(
      'CP1',
      'Français',
      1,
      'Participe à un échange oral simple en utilisant des mots et des phrases compréhensibles',
    ),
    c(
      'CP1',
      'Français',
      2,
      'Discrimine des sons, des syllabes et des mots usuels',
    ),
    c(
      'CP1',
      'Français',
      3,
      'Lit et comprend des syllabes, des mots et une phrase simple',
      ['Lit des syllabes et des mots fréquents'],
    ),
    c(
      'CP1',
      'Français',
      4,
      'Copie et produit lisiblement des lettres et des mots simples',
    ),
    c(
      'CP1',
      'Mathématiques',
      5,
      "Se repère et localise des objets dans l'espace proche",
    ),
    c(
      'CP1',
      'Mathématiques',
      6,
      'Lit, écrit, décompose et compare les nombres de 0 à 20',
      [
        "Compte, compare et écrit les nombres jusqu'à 20",
        'Lit, écrit, compte et décompose les nombres de 0 à 20',
      ],
    ),
    c('CP1', 'Mathématiques', 7, 'Compare et range les nombres de 0 à 20'),
    c(
      'CP1',
      'Mathématiques',
      8,
      'Résout une addition simple dans une situation concrète',
      ['Résout des additions simples avec support'],
    ),
    c(
      'CP1',
      'EDHC',
      9,
      'Reconnaît les symboles de la Côte d’Ivoire et respecte les règles de vie',
    ),
    c(
      'CP1',
      'AEC',
      10,
      'Réalise une production plastique, musicale ou corporelle simple',
      ["Réalise une production à partir d'une consigne"],
    ),
    c(
      'CP1',
      'EPS',
      11,
      'Enchaîne des actions motrices simples en respectant les règles',
      ['Coordonne course, saut et lancer dans un parcours'],
    ),
  ],
  CP2: [
    c(
      'CP2',
      'Français',
      1,
      'Prend part à un échange oral compréhensible et répond à des questions simples',
    ),
    c('CP2', 'Français', 2, 'Lit et comprend un texte court avec fluidité', [
      'Lit un court texte avec fluidité',
    ]),
    c(
      'CP2',
      'Français',
      3,
      'Comprend un texte court et répond à des questions de compréhension',
      ['Répond à des questions sur un texte court'],
    ),
    c(
      'CP2',
      'Français',
      4,
      'Produit une phrase simple, correcte et compréhensible',
    ),
    c(
      'CP2',
      'Mathématiques',
      5,
      'Lit, écrit, décompose et compare les nombres de 0 à 100',
      [
        "Maîtrise les nombres jusqu'à 50",
        'Lit, écrit et décompose les nombres de 0 à 100',
      ],
    ),
    c('CP2', 'Mathématiques', 6, 'Compare et range les nombres de 0 à 100'),
    c(
      'CP2',
      'Mathématiques',
      7,
      'Effectue une addition et une soustraction simple avec ou sans retenue',
      ['Pose et résout des additions avec retenue simple'],
    ),
    c(
      'CP2',
      'Mathématiques',
      8,
      'Résout une situation problème simple dans un contexte concret',
    ),
    c(
      'CP2',
      'EDHC',
      9,
      'Respecte les symboles de la République et les règles du groupe',
    ),
    c(
      'CP2',
      'AEC',
      10,
      'Compose et apprécie une œuvre plastique, musicale ou corporelle',
      ['Compose une image simple avec plusieurs éléments'],
    ),
    c(
      'CP2',
      'EPS',
      11,
      'Réalise une activité physique en respectant les règles de sécurité',
      ['Maintient son effort et respecte les règles du jeu'],
    ),
  ],
  CE1: [
    c(
      'CE1',
      'Français',
      1,
      'Communique oralement pour informer, décrire ou raconter de manière claire',
    ),
    c(
      'CE1',
      'Français',
      2,
      'Lit un texte et en extrait les informations essentielles',
      ["Lit un paragraphe et en dégage l'idée principale"],
    ),
    c(
      'CE1',
      'Français',
      3,
      'Rédige plusieurs phrases cohérentes et liées à une consigne',
      ['Rédige quelques phrases cohérentes'],
    ),
    c(
      'CE1',
      'Français',
      4,
      'Applique les règles de grammaire, de conjugaison et d’orthographe du niveau',
      ['Orthographie correctement les mots fréquents'],
    ),
    c(
      'CE1',
      'Mathématiques',
      5,
      'Lit, écrit, décompose et compare les nombres de 0 à 1 000',
    ),
    c(
      'CE1',
      'Mathématiques',
      6,
      'Effectue des additions, soustractions, multiplications et divisions simples',
    ),
    c(
      'CE1',
      'Mathématiques',
      7,
      'Résout un problème numérique simple en choisissant l’opération pertinente',
      ['Résout un problème simple en plusieurs étapes'],
    ),
    c(
      'CE1',
      'Mathématiques',
      8,
      'Utilise les figures géométriques et les mesures usuelles',
    ),
    c(
      'CE1',
      'Histoire-Géographie',
      9,
      'Utilise des repères naturels et représente un espace proche',
      ['Situe sa commune et son pays sur une carte simple'],
    ),
    c(
      'CE1',
      'Sciences et Technologie',
      10,
      'Observe un milieu de vie et classe ses éléments',
      ['Explique un phénomène simple observé en classe'],
    ),
    c(
      'CE1',
      'EDHC',
      11,
      'Applique les règles de citoyenneté, de santé et de protection du milieu',
    ),
    c('CE1', 'AEC', 12, 'Réalise et apprécie une production artistique'),
    c(
      'CE1',
      'EPS',
      13,
      'Réalise une activité athlétique ou collective en sécurité',
      ['Enchaîne des actions motrices dans un relais'],
    ),
  ],
  CE2: [
    c(
      'CE2',
      'Français',
      1,
      'Communique oralement pour informer, décrire et raconter de manière structurée',
    ),
    c(
      'CE2',
      'Français',
      2,
      'Lit avec aisance et comprend un texte narratif ou informatif',
      ['Lit avec aisance un texte narratif'],
    ),
    c(
      'CE2',
      'Français',
      3,
      'Produit un texte court organisé, ponctué et adapté à la consigne',
      ['Produits un texte court avec ponctuation'],
    ),
    c(
      'CE2',
      'Français',
      4,
      'Mobilise la grammaire, la conjugaison et l’orthographe du niveau',
    ),
    c(
      'CE2',
      'Mathématiques',
      5,
      'Lit, écrit et compare les nombres de 0 à 1 000 000',
    ),
    c(
      'CE2',
      'Mathématiques',
      6,
      'Effectue les quatre opérations sur les nombres entiers',
    ),
    c(
      'CE2',
      'Mathématiques',
      7,
      'Mobilise les tables de multiplication de 3 à 9',
    ),
    c(
      'CE2',
      'Mathématiques',
      8,
      'Résout un problème et justifie les opérations choisies',
      ['Résout des problèmes à données utiles et inutiles'],
    ),
    c(
      'CE2',
      'Mathématiques',
      9,
      'Utilise les figures géométriques et les mesures usuelles',
    ),
    c(
      'CE2',
      'Histoire-Géographie',
      10,
      'Utilise un plan, une carte et des repères historiques',
      ["Lit un plan simple et se repère dans l'espace"],
    ),
    c(
      'CE2',
      'Sciences et Technologie',
      11,
      'Conduit une observation et présente ses résultats',
      ["Présente un petit compte rendu d'observation"],
    ),
    c(
      'CE2',
      'EDHC',
      12,
      'Participe à la vie collective avec autonomie et responsabilité',
    ),
    c(
      'CE2',
      'AEC',
      13,
      'Réalise, présente et apprécie une production artistique',
    ),
    c(
      'CE2',
      'EPS',
      14,
      'Adapte ses gestes à une activité physique individuelle ou collective',
    ),
  ],
  CM1: [
    c(
      'CM1',
      'Français',
      1,
      'Présente oralement une information ou un point de vue de manière structurée',
    ),
    c(
      'CM1',
      'Français',
      2,
      'Comprend un texte long et en restitue les idées essentielles',
      ['Comprend un texte plus long et en fait un résumé'],
    ),
    c(
      'CM1',
      'Français',
      3,
      'Rédige un paragraphe structuré, cohérent et adapté à la consigne',
      ['Rédige un paragraphe structuré'],
    ),
    c(
      'CM1',
      'Français',
      4,
      'Maîtrise la grammaire, la conjugaison et l’orthographe du niveau',
    ),
    c(
      'CM1',
      'Mathématiques',
      5,
      'Lit, écrit et ordonne les nombres entiers jusqu’au milliard',
    ),
    c(
      'CM1',
      'Mathématiques',
      6,
      'Effectue les quatre opérations sur les nombres entiers',
    ),
    c(
      'CM1',
      'Mathématiques',
      7,
      'Utilise les fractions simples dans une situation concrète',
      ['Utilise les fractions simples dans des situations concrètes'],
    ),
    c(
      'CM1',
      'Mathématiques',
      8,
      'Résout un problème à plusieurs étapes et explique sa démarche',
      ['Résout des problèmes multi-étapes'],
    ),
    c(
      'CM1',
      'Mathématiques',
      9,
      'Mobilise la géométrie et les mesures dans une situation pratique',
    ),
    c(
      'CM1',
      'Histoire-Géographie',
      10,
      'Utilise les outils de l’histoire et de la géographie',
    ),
    c(
      'CM1',
      'Histoire-Géographie',
      11,
      'Décrit des sociétés traditionnelles et des espaces ivoiriens',
    ),
    c(
      'CM1',
      'Sciences et Technologie',
      12,
      'Formule une hypothèse et exploite une observation',
      ["Formule une hypothèse et l'argumente"],
    ),
    c(
      'CM1',
      'EDHC',
      13,
      'Assume une responsabilité et protège la santé et l’environnement',
    ),
    c(
      'CM1',
      'AEC',
      14,
      'Conçoit et présente une production artistique aboutie',
    ),
    c(
      'CM1',
      'EPS',
      15,
      'Gère son effort et coopère dans une activité sportive',
      ['Tient un effort sur la durée et coopère en équipe'],
    ),
  ],
  CM2: [
    c(
      'CM2',
      'Français',
      1,
      'Conduit une présentation orale structurée et adaptée à la consigne',
    ),
    c(
      'CM2',
      'Français',
      2,
      'Lit et comprend un texte narratif, documentaire ou argumentatif',
      ['Lit et comprend un texte documentaire'],
    ),
    c(
      'CM2',
      'Français',
      3,
      'Rédige un texte clair, organisé et conforme à la consigne',
      ['Rédige un texte clair et organisé'],
    ),
    c(
      'CM2',
      'Français',
      4,
      'Justifie une réponse à partir d’éléments explicites du texte',
      ["Produit une réponse argumentée à partir d'un texte"],
    ),
    c(
      'CM2',
      'Français',
      5,
      'Maîtrise la grammaire, la conjugaison et l’orthographe du niveau',
    ),
    c(
      'CM2',
      'Mathématiques',
      6,
      'Mobilise les nombres entiers, décimaux et fractions usuelles',
      ['Maîtrise les opérations et les fractions usuelles'],
    ),
    c(
      'CM2',
      'Mathématiques',
      7,
      'Effectue des opérations et contrôle la vraisemblance du résultat',
    ),
    c(
      'CM2',
      'Mathématiques',
      8,
      'Résout un problème complexe et justifie sa démarche',
      ['Résout des problèmes complexes et justifie sa démarche'],
    ),
    c(
      'CM2',
      'Mathématiques',
      9,
      'Utilise proportionnalité, mesures et conversions usuelles',
      ['Utilise les mesures et les conversions simples'],
    ),
    c(
      'CM2',
      'Mathématiques',
      10,
      'Mobilise les propriétés des figures et solides usuels',
    ),
    c(
      'CM2',
      'Histoire-Géographie',
      11,
      'Situe les grandes étapes de l’histoire contemporaine ivoirienne',
    ),
    c(
      'CM2',
      'Histoire-Géographie',
      12,
      'Explique la population et les activités économiques de la Côte d’Ivoire',
    ),
    c(
      'CM2',
      'Sciences et Technologie',
      13,
      'Conduit une expérience et interprète les résultats',
      ['Explique une expérience et interprète les résultats'],
    ),
    c(
      'CM2',
      'Sciences et Technologie',
      14,
      'Mobilise des connaissances sur le vivant, la santé et l’environnement',
    ),
    c(
      'CM2',
      'EDHC',
      15,
      'Agit avec autonomie, responsabilité et respect du vivre-ensemble',
    ),
    c(
      'CM2',
      'AEC',
      16,
      'Présente et commente une production artistique personnelle',
    ),
    c(
      'CM2',
      'EPS',
      17,
      'Coordonne ses efforts dans une activité sportive collective',
    ),
  ],
};

export function isNiveauPrimaire(niveau: string): niveau is NiveauPrimaire {
  return (NIVEAUX_PRIMAIRE as readonly string[]).includes(niveau);
}

export function sourceReferentielPrimaire(
  niveau: NiveauPrimaire,
): SourceReferentielPrimaire {
  return {
    organisme: 'MENA-DPFC',
    version: 'DONISO-DPFC-PRIMAIRE-2026.1',
    niveau,
    url: `${BASE_URL}/${niveau}.pdf`,
    consulteLe: '2026-07-04',
  };
}
