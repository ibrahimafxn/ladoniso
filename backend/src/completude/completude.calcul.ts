import {
  ContexteCompletude,
  DomaineCompletude,
  ITEMS_COMPLETUDE,
  ItemCompletude,
  LIBELLES_DOMAINE,
  POIDS,
} from './completude-referentiel';

export interface PointCompletude {
  code: string;
  domaine: DomaineCompletude;
  libelle: string;
  action: string;
  poids: number;
  bloquant: boolean;
  rasPossible: boolean;
  /** Ce que combler ce point ferait gagner, en points de pourcentage. */
  gain: number;
}

export interface ScoreDomaine {
  domaine: DomaineCompletude;
  libelle: string;
  /** `null` quand rien n'est applicable — « sans objet », pas « zéro ». */
  score: number | null;
  acquis: number;
  total: number;
}

export interface ResultatCompletude {
  score: number;
  /** Nombre de points bloquants encore manquants. */
  bloquants: number;
  domaines: ScoreDomaine[];
  /** Ce qui manque, du plus lourd au plus léger. */
  manquants: PointCompletude[];
  calculeLe: Date;
}

/**
 * Calcule la complétude d'un dossier élève.
 *
 * Le score est une fraction de POIDS, pas de champs : `acquis / applicable`.
 * Un point marqué « rien à signaler » compte comme acquis — c'est ce qui rend
 * le 100 % atteignable, et donc le score capable d'entraîner un comportement.
 *
 * Ce qui n'est pas applicable sort du dénominateur : un enfant de CM2 n'est
 * pas pénalisé pour des biberons qu'on ne lui demandera jamais.
 */
export function calculerCompletude(
  contexte: ContexteCompletude,
): ResultatCompletude {
  const ras = new Set((contexte.eleve.riensASignaler ?? []).map((r) => r.code));

  const items = [...ITEMS_COMPLETUDE, ...itemsDesPieces(contexte)];
  const applicables = items.filter((item) => item.applicable(contexte));

  const total = applicables.reduce((s, i) => s + POIDS[i.poids], 0);
  const acquisItems = applicables.filter(
    (item) =>
      item.renseigne(contexte) || (item.rasPossible && ras.has(item.code)),
  );
  const acquis = acquisItems.reduce((s, i) => s + POIDS[i.poids], 0);

  // Un dossier sans aucun point applicable est complet par construction : il
  // n'y a rien à réclamer. Éviter la division par zéro, et le 0 % absurde.
  const score = total === 0 ? 100 : Math.round((acquis / total) * 100);

  const acquisCodes = new Set(acquisItems.map((i) => i.code));
  const manquants = applicables
    .filter((item) => !acquisCodes.has(item.code))
    .map((item) => ({
      code: item.code,
      domaine: item.domaine,
      libelle: item.libelle,
      action: item.action,
      poids: POIDS[item.poids],
      bloquant: item.poids === 'BLOQUANT',
      rasPossible: item.rasPossible,
      // Le gain affiché est celui que la direction constatera vraiment.
      gain: total === 0 ? 0 : Math.round((POIDS[item.poids] / total) * 100),
    }))
    .sort(
      (a, b) => b.poids - a.poids || a.libelle.localeCompare(b.libelle, 'fr'),
    );

  return {
    score,
    bloquants: manquants.filter((m) => m.bloquant).length,
    domaines: scoresParDomaine(applicables, acquisCodes),
    manquants,
    calculeLe: new Date(),
  };
}

/**
 * Chaque pièce obligatoire compte pour elle-même.
 *
 * Un seul point « toutes les pièces validées » aurait donné le même score à
 * un dossier auquel il manque une pièce et à celui auquel il en manque cinq —
 * là où la direction a précisément besoin de voir la différence.
 */
function itemsDesPieces(contexte: ContexteCompletude): ItemCompletude[] {
  return (contexte.pieces ?? []).map((piece, index) => ({
    code: `PIECE_${index}`,
    domaine: 'PIECES' as const,
    poids: 'BLOQUANT' as const,
    libelle: piece.libelle,
    action: `Obtenir et valider : ${piece.libelle}`,
    rasPossible: false,
    applicable: () => true,
    renseigne: () => piece.validee,
  }));
}

function scoresParDomaine(
  applicables: ItemCompletude[],
  acquisCodes: Set<string>,
): ScoreDomaine[] {
  return (Object.keys(LIBELLES_DOMAINE) as DomaineCompletude[]).map(
    (domaine) => {
      const duDomaine = applicables.filter((i) => i.domaine === domaine);
      const total = duDomaine.reduce((s, i) => s + POIDS[i.poids], 0);
      const acquis = duDomaine
        .filter((i) => acquisCodes.has(i.code))
        .reduce((s, i) => s + POIDS[i.poids], 0);
      return {
        domaine,
        libelle: LIBELLES_DOMAINE[domaine],
        // `null` et non `0` : « sans objet » n'est pas « tout manque ».
        score: total === 0 ? null : Math.round((acquis / total) * 100),
        acquis,
        total,
      };
    },
  );
}
