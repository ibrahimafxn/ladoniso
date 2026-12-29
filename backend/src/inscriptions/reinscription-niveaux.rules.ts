import { type CategorieScolarite as CategorieCommune } from '../common/niveaux-scolaires';
import { BadRequestException } from '@nestjs/common';
import type { ReinscriptionParcours } from './reinscription.schema';

import {
  categorieNiveau,
  NIVEAUX_INSCRIPTION,
  type NiveauInscription,
} from '../common/niveaux-scolaires';
export type ReinscriptionNiveau = NiveauInscription;

/**
 * Catégorie tarifaire et calendaire.
 *
 * Le `parcours` du formulaire ne distingue que deux valeurs, alors que la
 * grille tarifaire et le calendrier en séparent trois : la crèche court de
 * septembre à juin quand la maternelle et l'élémentaire courent d'octobre à
 * juin, et leurs demi-journées ne finissent pas à la même heure (12h00
 * contre 12h30). Cf. ADR-018.
 */
export type CategorieScolarite = CategorieCommune;

/** Tolérance de redoublement en crèche, où les niveaux se calculent en mois. */
export const REDOUBLEMENT_MARGE_MOIS = 12;

/**
 * Tolérance de redoublement en maternelle et élémentaire, en années de
 * naissance. Arbitrage direction du 2026-08-15 : deux ans, soit une marge
 * plus large qu'en crèche — un élève peut y avoir redoublé deux fois.
 */
export const REDOUBLEMENT_MARGE_ANNEES = 2;

const ECART_TPS = 2;

/**
 * Écart, en années, entre l'année de la rentrée et l'année de naissance
 * attendue pour chaque niveau. Rendre la règle relative à la rentrée la
 * libère de toute année codée en dur : pour la rentrée 2026, PS attend une
 * naissance en 2023 (2026 − 3), CM2 une naissance en 2016 (2026 − 10).
 *
 * NIDO et NIDO+ n'y figurent pas : ils se déterminent en mois d'âge à la
 * date de rentrée, pas en année de naissance.
 */
const ECART_ANNEE_NAISSANCE: Partial<Record<ReinscriptionNiveau, number>> = {
  TPS: ECART_TPS,
  PS: 3,
  MS: 4,
  GS: 5,
  CP: 6,
  CP1: 6,
  CP2: 7,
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

/** Catégorie tarifaire du niveau demandé. */
export function categorieDuNiveau(
  niveau: ReinscriptionNiveau,
): CategorieScolarite {
  if (!NIVEAUX_INSCRIPTION.includes(niveau))
    throw new BadRequestException(`Niveau inconnu : ${niveau}`);
  return categorieNiveau(niveau);
}

/**
 * Année de la rentrée à partir du code d'année scolaire (« 2026-2027 » → 2026).
 */
export function anneeRentree(anneeScol: string): number {
  const annee = Number.parseInt(anneeScol.slice(0, 4), 10);
  if (Number.isNaN(annee)) {
    throw new BadRequestException(`Année scolaire invalide : ${anneeScol}`);
  }
  return annee;
}

/**
 * Date de référence du calcul d'âge : le 1er septembre de l'année de la
 * rentrée. Auparavant figée au 1er septembre 2026.
 */
export function dateReference(anneeScol: string): Date {
  return new Date(`${anneeRentree(anneeScol)}-09-01T00:00:00.000Z`);
}

export function parseIsoDate(dateValue: string): Date {
  const parsed = new Date(`${dateValue}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException('Date de naissance invalide');
  }
  return parsed;
}

export function ageInMonths(from: Date, to: Date): number {
  let months =
    (to.getUTCFullYear() - from.getUTCFullYear()) * 12 +
    (to.getUTCMonth() - from.getUTCMonth());
  if (to.getUTCDate() < from.getUTCDate()) months -= 1;
  return months;
}

export function crecheNiveauxAutorises(
  dateValue: string,
  anneeScol: string,
): ReinscriptionNiveau[] {
  return crecheNiveauxAutorisesAvecRedoublement(dateValue, anneeScol, false);
}

export function crecheNiveauxAutorisesAvecRedoublement(
  dateValue: string,
  anneeScol: string,
  redoublant = false,
): ReinscriptionNiveau[] {
  const birthDate = parseIsoDate(dateValue);
  const months = ageInMonths(birthDate, dateReference(anneeScol));
  const marge = redoublant ? REDOUBLEMENT_MARGE_MOIS : 0;

  if (months >= 2 && months < 18 + marge) return ['NIDO'];
  if (months >= 18 && months < 24 + marge) return ['NIDO_PLUS'];

  const anneeTps = anneeNaissanceTps(anneeScol);
  if (birthDate.getUTCFullYear() === anneeTps) return ['TPS'];
  // Un redoublant est plus âgé d'un an que la cohorte du niveau.
  if (redoublant && birthDate.getUTCFullYear() === anneeTps - 1) return ['TPS'];
  return [];
}

/** Année de naissance attendue en TPS, à une rentrée donnée. */
export function anneeNaissanceTps(anneeScol: string): number {
  return anneeRentree(anneeScol) - ECART_TPS;
}

/** Année de naissance attendue pour un niveau, à une rentrée donnée. */
export function anneeNaissanceAttendue(
  niveau: ReinscriptionNiveau,
  anneeScol: string,
  cpEnDeuxAns = false,
): number | null {
  const ecart = ECART_ANNEE_NAISSANCE[niveau];
  if (ecart === undefined) return null;
  const decalage = cpEnDeuxAns && ecart >= 7 && niveau !== 'CP2' ? 1 : 0;
  return anneeRentree(anneeScol) - ecart - decalage;
}

/**
 * Cohérence niveau ↔ année de naissance pour la maternelle et
 * l'élémentaire. Cette règle n'existait jusqu'ici que côté navigateur : la
 * route de dépôt étant publique et non authentifiée, un appel direct
 * inscrivait un enfant né en 2016 en Petite Section.
 *
 * Un redoublant est plus âgé que la cohorte de son niveau : deux années de
 * naissance antérieures sont acceptées (arbitrage direction 2026-08-15,
 * plus large que la marge crèche, qui reste à 12 mois).
 */
export function assertMaternelleElementaireCoherence(dto: {
  niveauDemande: ReinscriptionNiveau;
  anneeScol: string;
  enfant: { dateNaissance: string };
  redoublant?: boolean;
  cpEnDeuxAns?: boolean;
}): void {
  const attendue = anneeNaissanceAttendue(dto.niveauDemande, dto.anneeScol, dto.cpEnDeuxAns);
  if (attendue === null) return;

  const anneeNaissance = parseIsoDate(
    dto.enfant.dateNaissance,
  ).getUTCFullYear();
  const plusAncienneAcceptee = dto.redoublant
    ? attendue - REDOUBLEMENT_MARGE_ANNEES
    : attendue;
  if (anneeNaissance > attendue || anneeNaissance < plusAncienneAcceptee) {
    throw new BadRequestException(
      dto.redoublant
        ? `Pour le niveau ${dto.niveauDemande} en redoublement, la date de naissance doit correspondre à une naissance entre ${plusAncienneAcceptee} et ${attendue}.`
        : `Pour le niveau ${dto.niveauDemande}, la date de naissance doit correspondre à une naissance en ${attendue}.`,
    );
  }
}

/**
 * Cohérence du niveau demandé avec la date de naissance, pour les deux
 * parcours. La crèche raisonne en mois d'âge (NIDO, NIDO+) ; la maternelle
 * et l'élémentaire raisonnent en année de naissance.
 */
export function assertNiveauCoherence(dto: {
  parcours: ReinscriptionParcours;
  niveauDemande: ReinscriptionNiveau;
  anneeScol: string;
  enfant: { dateNaissance: string };
  redoublant?: boolean;
  cpEnDeuxAns?: boolean;
}): void {
  if (dto.parcours === 'creche') {
    assertCrecheCoherence(dto);
    return;
  }
  assertMaternelleElementaireCoherence(dto);
}

export function assertCrecheCoherence(dto: {
  parcours: ReinscriptionParcours;
  niveauDemande: ReinscriptionNiveau;
  anneeScol: string;
  enfant: { dateNaissance: string };
  redoublant?: boolean;
}) {
  if (dto.parcours !== 'creche') return;

  const allowed = crecheNiveauxAutorisesAvecRedoublement(
    dto.enfant.dateNaissance,
    dto.anneeScol,
    dto.redoublant === true,
  );
  const marge = dto.redoublant ? REDOUBLEMENT_MARGE_MOIS : 0;
  const anneeTps = anneeNaissanceTps(dto.anneeScol);
  const rentree = anneeRentree(dto.anneeScol);
  if (!allowed.includes(dto.niveauDemande)) {
    throw new BadRequestException(
      dto.niveauDemande === 'NIDO'
        ? `Pour le niveau NIDO, la date de naissance doit correspondre à un enfant âgé de 2 à ${18 + marge} mois au 1er septembre ${rentree}.`
        : dto.niveauDemande === 'NIDO_PLUS'
          ? `Pour le niveau NIDO+, la date de naissance doit correspondre à un enfant âgé de 18 à ${24 + marge} mois au 1er septembre ${rentree}.`
          : dto.redoublant
            ? `Pour le niveau TPS en redoublement, la date de naissance doit être une naissance en ${anneeTps - 1} ou ${anneeTps}.`
            : `Pour le niveau TPS, la date de naissance doit être une naissance en ${anneeTps}.`,
    );
  }
}
