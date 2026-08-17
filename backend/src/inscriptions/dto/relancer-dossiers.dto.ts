import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsMongoId,
} from 'class-validator';

/**
 * Relance groupée. Le plafond n'est pas décoratif : une relance porte à
 * terme un envoi SMS payant, et une requête sans borne transformerait une
 * faute de frappe en facture.
 */
export class RelancerDossiersDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(500)
  @IsMongoId({ each: true })
  dossierIds: string[];
}
