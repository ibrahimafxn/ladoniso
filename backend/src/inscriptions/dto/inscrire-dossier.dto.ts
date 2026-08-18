import { IsBoolean, IsIn, IsMongoId, IsOptional } from 'class-validator';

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

  /**
   * Inscrire malgré des pièces obligatoires manquantes.
   *
   * L'inscription est refusée par défaut sur un dossier incomplet. La
   * dérogation existe parce que rien d'autre ne la remplace : le statut
   * « reportée » n'est posé qu'automatiquement, pour une pièce déjà fournie
   * l'année précédente. Un enfant dont l'acte de naissance est en cours de
   * réédition à la mairie serait sinon inscriptible nulle part.
   *
   * Elle doit donc être demandée explicitement, et elle est écrite dans
   * l'historique du dossier avec la liste de ce qui manquait.
   */
  @IsOptional()
  @IsBoolean()
  forcerDossierIncomplet?: boolean;
}
