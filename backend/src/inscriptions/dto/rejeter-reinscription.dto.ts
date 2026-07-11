import { IsOptional, IsString, MaxLength } from 'class-validator';

/** Rejet d'un dossier de réinscription, avec motif facultatif. */
export class RejeterReinscriptionDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  motif?: string;
}
