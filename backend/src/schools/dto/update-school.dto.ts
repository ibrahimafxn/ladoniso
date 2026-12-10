import {
  IsOptional,
  IsEmail,
  IsString,
  MinLength,
  MaxLength,
  IsBoolean,
  IsArray,
  ArrayNotEmpty,
  ArrayUnique,
  IsEnum,
} from 'class-validator';
import { UpdateMonEcoleDto } from './update-mon-ecole.dto';
import { CycleScolaire } from '../../sections/section.schema';

/** Réservé à la supervision ; ne jamais utiliser sur /mon-ecole. */
export class UpdateSchoolDto extends UpdateMonEcoleDto {
  @IsOptional() @IsEmail() @MaxLength(120) adminEmail?: string;
  @IsOptional() @IsBoolean() isDemo?: boolean;
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsEnum(CycleScolaire, { each: true })
  cycles?: CycleScolaire[];
  /** Crée uniquement un compte manquant ; ne réinitialise jamais un compte existant. */
  @IsOptional()
  @IsString()
  @MinLength(12)
  @MaxLength(72)
  adminPassword?: string;
  @IsOptional() @IsString() @MaxLength(80) adminNom?: string;
  @IsOptional() @IsString() @MaxLength(80) adminPrenom?: string;
}
