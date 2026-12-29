import { IsIn } from 'class-validator';
import { Role } from '../../common/enums/roles.enum';
import { SCHOOL_MFA_ROLES } from '../../auth/school-mfa-policy';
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
  Matches,
} from 'class-validator';
import { UpdateMonEcoleDto } from './update-mon-ecole.dto';
import { CycleScolaire } from '../../sections/section.schema';
import { ML_CYCLES } from '../education-profile-ml';

/** Réservé à la supervision ; ne jamais utiliser sur /mon-ecole. */
export class UpdateSchoolDto extends UpdateMonEcoleDto {
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(80)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  slug?: string;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(SCHOOL_MFA_ROLES, { each: true })
  mfaRequiredRoles?: Role[];

  @IsOptional() @IsEmail() @MaxLength(120) adminEmail?: string;
  @IsOptional() @IsBoolean() isDemo?: boolean;
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsIn([...Object.values(CycleScolaire), ...ML_CYCLES], { each: true })
  cycles?: string[];
  @IsOptional() @IsBoolean() cpEnDeuxAns?: boolean;
  /** Crée uniquement un compte manquant ; ne réinitialise jamais un compte existant. */
  @IsOptional()
  @IsString()
  @MinLength(12)
  @MaxLength(72)
  adminPassword?: string;
  @IsOptional() @IsString() @MaxLength(80) adminNom?: string;
  @IsOptional() @IsString() @MaxLength(80) adminPrenom?: string;
}
