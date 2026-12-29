import {
  IsBoolean,
  ValidateIf,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { SCHOOL_MANAGEMENT_TYPES } from '../school.schema';

/** Champs identiques lors de l’enrôlement et de la mise à jour de la fiche. */
export class IdentiteAdministrativeDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  planningActif?: boolean;

  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  pointageActif?: boolean;

  @IsOptional()
  @IsEnum(SCHOOL_MANAGEMENT_TYPES)
  typeGestion?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  codeEtablissementMinisteriel?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  codeStatmen?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  numeroAgrement?: string;
}
