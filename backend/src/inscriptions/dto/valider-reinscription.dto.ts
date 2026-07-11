import { IsMongoId, IsOptional } from 'class-validator';

/**
 * Options de validation d'un dossier de réinscription.
 * Les deux champs sont optionnels : par défaut le backend résout lui-même
 * l'élève (correspondance sur le nom du dossier) et la classe (section
 * active du niveau demandé pour l'année du dossier). L'admin ne les fournit
 * que pour lever une ambiguïté (homonymes, plusieurs classes du même niveau).
 */
export class ValiderReinscriptionDto {
  /** Élève cible explicite — doit appartenir à l'école du dossier. */
  @IsOptional()
  @IsMongoId()
  eleveId?: string;

  /** Section cible explicite — doit appartenir à l'école et à l'année du dossier. */
  @IsOptional()
  @IsMongoId()
  sectionId?: string;
}
