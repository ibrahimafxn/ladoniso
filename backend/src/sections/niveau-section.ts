import { BadRequestException } from '@nestjs/common';
import { NiveauSection } from './section.schema';

/** « NIDO_PLUS » est la seule valeur qui diverge (métier : « NIDO+ »). */
export function niveauVersSection(niveauDemande: string): NiveauSection {
  const niveau = (
    niveauDemande === 'NIDO_PLUS' ? 'NIDO+' : niveauDemande
  ) as NiveauSection;
  if (!Object.values(NiveauSection).includes(niveau)) {
    throw new BadRequestException(`Niveau inconnu : ${niveauDemande}`);
  }
  return niveau;
}

export function verifierSerie(niveau: NiveauSection, serie?: string | null) {
  if (serie && ![NiveauSection.PREMIERE, NiveauSection.TERMINALE].includes(niveau))
    throw new BadRequestException('Série réservée à la première/terminale');
}
