import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsMongoId,
  ValidateNested,
} from 'class-validator';

export class AffectationDto {
  @IsMongoId()
  eleveId: string;

  @IsMongoId()
  sectionId: string;
}

/**
 * Affectation de plusieurs élèves à leur classe, en une fois.
 *
 * Les rentrées se préparent par cohortes de cent à deux cents enfants :
 * affecter un par un depuis la fiche est irréaliste, et c'est ce qui laissait
 * des écoles entières avec des élèves actifs sans classe — donc invisibles au
 * pointage, à l'appel et aux bulletins.
 */
export class AffecterEnLotDto {
  @IsArray()
  @ArrayNotEmpty()
  /*
   * Plafond volontaire : au-delà, la requête devient un import déguisé, sans
   * la validation ni la reprise sur erreur qu'un import mérite. L'écran
   * découpe en plusieurs envois.
   */
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => AffectationDto)
  affectations: AffectationDto[];
}
