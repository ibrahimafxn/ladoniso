import { IsBoolean, IsOptional } from 'class-validator';

/**
 * Déclarations qu'un responsable authentifié peut renseigner depuis
 * « Mon dossier » tant que l'école n'a pas rendu sa décision.
 *
 * Chaque valeur est optionnelle pour permettre une mise à jour partielle.
 * `false` est une réponse explicite et doit donc être conservé comme telle.
 */
export class MajAutorisationsFamilleDto {
  @IsOptional()
  @IsBoolean()
  vaccinationsAJour?: boolean;

  @IsOptional()
  @IsBoolean()
  autorisationDoliprane?: boolean;

  @IsOptional()
  @IsBoolean()
  droitImage?: boolean;

  @IsOptional()
  @IsBoolean()
  activitesSorties?: boolean;

  @IsOptional()
  @IsBoolean()
  retraitParPersonnesAutorisees?: boolean;

  @IsOptional()
  @IsBoolean()
  initiationIslamique?: boolean;

  @IsOptional()
  @IsBoolean()
  reglementInterieurAccepte?: boolean;
}
