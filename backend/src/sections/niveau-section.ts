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
