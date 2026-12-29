import { NIVEAUX, cpEnDeuxAns, niveauxCampagne } from '../../shared/utils/niveaux-inscription';
import type { InscriptionNiveau } from '../../core/services/inscriptions-publiques-api.service';

/**
 * Règles d'âge, côté navigateur.
 *
 * Le niveau est CHOISI par la famille, plus déduit : ce fichier ne sert donc
 * plus à contraindre la saisie, mais à la conseiller. Il calcule le niveau
 * que suggère la date de naissance, afin de prévenir le parent quand son
 * choix s'en écarte — sans jamais bloquer l'envoi, car un redoublement ou une
 * dérogation contredisent légitimement l'âge.
 *
 * Miroir de `backend/src/inscriptions/reinscription-niveaux.rules.ts` pour
 * les seuils, mais le serveur, lui, n'impose plus rien : c'est la direction
 * qui rectifie le niveau à l'instruction.
 */

const NIVEAUX_CRECHE: InscriptionNiveau[] = ['NIDO', 'NIDO_PLUS', 'TPS'];
const NIVEAUX_PETITE_ENFANCE: InscriptionNiveau[] = ['NIDO', 'NIDO_PLUS', 'TPS', 'PS', 'MS', 'GS'];

/**
 * La crèche propose des formules adaptées (journée sans cantine bébé).
 */
export function estNiveauCreche(niveau: string | null | undefined): boolean {
  return NIVEAUX_CRECHE.includes(niveau as InscriptionNiveau);
}

/**
 * Crèche et maternelle (petite enfance) permettent d'indiquer les habitudes de vie
 * (biberons, alimentation, couches, toilettes).
 */
export function estNiveauPetiteEnfance(niveau: string | null | undefined): boolean {
  return NIVEAUX_PETITE_ENFANCE.includes(niveau as InscriptionNiveau);
}

const ECART_TPS = 2;

/**
 * Écart, en années, entre l'année de la rentrée et l'année de naissance
 * attendue. Relatif à la rentrée, donc valable quelle que soit la campagne :
 * à la rentrée 2026, PS attend 2023 (2026 − 3).
 *
 * NIDO et NIDO+ n'y figurent pas : ils se déterminent en mois d'âge.
 */
const ECART_ANNEE_NAISSANCE: Partial<Record<InscriptionNiveau, number>> = {
  TPS: ECART_TPS,
  PS: 3,
  MS: 4,
  GS: 5,
  CP: 6,
  CE1: 7,
  CE2: 8,
  CM1: 9,
  CM2: 10,
  '6e': 11,
  '5e': 12,
  '4e': 13,
  '3e': 14,
  '2nde': 15,
  '1ere': 16,
  Tle: 17,
};

function ecartNiveau(niveau: InscriptionNiveau, deuxAns: boolean) {
  if (niveau === 'CP1') return 6;
  if (niveau === 'CP2') return 7;
  const ecart = ECART_ANNEE_NAISSANCE[niveau];
  return ecart !== undefined && ecart >= 7 && deuxAns ? ecart + 1 : ecart;
}

/** Année de la rentrée à partir du code d'année scolaire (« 2026-2027 » → 2026). */
export function anneeRentree(anneeScol: string): number | null {
  const annee = Number.parseInt(anneeScol.slice(0, 4), 10);
  return Number.isNaN(annee) ? null : annee;
}

/** Date de référence du calcul d'âge : 1er septembre de l'année de rentrée. */
export function dateReference(anneeScol: string): Date | null {
  const rentree = anneeRentree(anneeScol);
  return rentree === null ? null : new Date(`${rentree}-09-01T00:00:00.000Z`);
}

export function parseDate(dateValue: string): Date | null {
  if (!dateValue) return null;
  const parsed = new Date(`${dateValue}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function ageMonthsFromDate(dateValue: string, anneeScol: string): number | null {
  const parsed = parseDate(dateValue);
  const reference = dateReference(anneeScol);
  if (!parsed || !reference) return null;
  let months =
    (reference.getUTCFullYear() - parsed.getUTCFullYear()) * 12 +
    (reference.getUTCMonth() - parsed.getUTCMonth());
  if (reference.getUTCDate() < parsed.getUTCDate()) months -= 1;
  return months;
}

export function birthYear(dateValue: string): number | null {
  return parseDate(dateValue)?.getUTCFullYear() ?? null;
}

/** Année de naissance attendue pour un niveau, à une rentrée donnée. */
export function anneeNaissanceAttendue(
  niveau: InscriptionNiveau,
  anneeScol: string,
  ouverts: readonly string[] = [],
  deuxAns = cpEnDeuxAns(ouverts),
): number | null {
  const ecart = ecartNiveau(niveau, deuxAns);
  const rentree = anneeRentree(anneeScol);
  if (ecart === undefined || rentree === null) return null;
  return rentree - ecart;
}

/**
 * Libellé d'un niveau, enrichi de l'âge ou de l'année de naissance attendus.
 *
 * C'est ce qui rend le choix praticable : « CP » seul ne dit rien à un parent
 * qui hésite, « CP (né en 2020) » tranche. Les repères sont dérivés de la
 * campagne, donc jamais à corriger à la rentrée suivante.
 */
export function libelleNiveau(niveau: InscriptionNiveau, anneeScol: string, ouverts: readonly string[] = [], deuxAns = cpEnDeuxAns(ouverts)): string {
  const base = NIVEAUX.find(n => n.code === niveau)?.libelle ?? niveau;
  if (niveau === 'NIDO') return `${base} (2 à 18 mois)`;
  if (niveau === 'NIDO_PLUS') return `${base} (18 à 24 mois)`;
  const annee = anneeNaissanceAttendue(niveau, anneeScol, ouverts, deuxAns);
  return annee === null ? base : `${base} (né(e) en ${annee})`;
}

/**
 * Niveau que suggère la date de naissance, tous niveaux confondus.
 *
 * Les mois d'âge tranchent NIDO et NIDO+ ; l'année de naissance tranche le
 * reste. Rend `null` quand l'enfant est hors de toute cohorte — trop jeune,
 * trop âgé : on ne suggère alors rien, on ne refuse pas pour autant.
 */
export function niveauDepuisDateNaissance(
  dateValue: string,
  anneeScol: string,
  ouverts: readonly string[] = [],
  deuxAns = cpEnDeuxAns(ouverts),
): InscriptionNiveau | null {
  if (!dateValue || !anneeScol) return null;

  const ageMonths = ageMonthsFromDate(dateValue, anneeScol);
  if (ageMonths === null) return null;
  const disponibles = niveauxCampagne(ouverts, deuxAns);
  const propose = (code: InscriptionNiveau) => disponibles.includes(code);
  if (ageMonths >= 2 && ageMonths < 18) return propose('NIDO') ? 'NIDO' : null;
  if (ageMonths >= 18 && ageMonths < 24) return propose('NIDO_PLUS') ? 'NIDO_PLUS' : null;
  const annee = birthYear(dateValue);
  if (annee === null) return null;
  const candidats = NIVEAUX.filter(({code}) =>
    propose(code) &&
    anneeNaissanceAttendue(code, anneeScol, ouverts, deuxAns) === annee);
  return candidats.length === 1 ? candidats[0].code : null;
}
