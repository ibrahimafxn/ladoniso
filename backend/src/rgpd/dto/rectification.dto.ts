import { IsMongoId, IsString, IsNotEmpty, MaxLength } from 'class-validator';

/**
 * Demande de rectification (Art.16 RGPD / loi n°2013-450).
 * Le parent signale une donnée erronée et la valeur souhaitée ; la demande
 * entre dans la file de traitement avec échéance légale (< 30 j).
 */
export class RectificationDto {
  @IsMongoId()
  eleveId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  champ: string; // ex: 'prenom', 'dateNaissance', 'responsablesLegaux[0].telephone'

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  valeurSouhaitee: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  motif: string;
}
