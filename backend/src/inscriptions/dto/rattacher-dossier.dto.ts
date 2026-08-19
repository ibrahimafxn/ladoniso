import { IsString, MaxLength, MinLength } from 'class-validator';

/**
 * Rattachement d'un dossier déjà déposé au compte de la famille.
 *
 * Le couple exigé est celui de l'accusé de réception, déjà entre les mains
 * de la famille — et il interdit l'énumération des dossiers d'autrui.
 */
export class RattacherDossierDto {
  @IsString()
  @MinLength(4)
  @MaxLength(40)
  numeroDossier: string;

  /** Format libre côté DTO : le dossier stocke la date telle qu'elle a été saisie. */
  @IsString()
  @MinLength(4)
  @MaxLength(20)
  dateNaissance: string;
}
