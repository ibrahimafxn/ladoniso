import { IsIn, IsMongoId, IsOptional } from 'class-validator';

const TOUS_NIVEAUX = [
  'NIDO',
  'NIDO_PLUS',
  'TPS',
  'PS',
  'MS',
  'GS',
  'CP',
  'CE1',
  'CE2',
  'CM1',
  'CM2',
] as const;

export class InscrireDossierDto {
  /**
   * Classe cible. Omise, la première classe active du niveau disposant
   * d'une place est retenue.
   */
  @IsOptional()
  @IsMongoId()
  sectionId?: string;

  /**
   * Niveau rectifié par la direction.
   *
   * Le dossier déduit le niveau de la date de naissance, ce qui est exact
   * pour la quasi-totalité des enfants mais faux pour un redoublant ou une
   * dérogation. La famille ne déclarant plus le niveau, c'est le seul endroit
   * où l'écart peut être tranché — par la personne qui connaît le dossier.
   */
  @IsOptional()
  @IsIn(TOUS_NIVEAUX)
  niveauDemande?: (typeof TOUS_NIVEAUX)[number];
}
