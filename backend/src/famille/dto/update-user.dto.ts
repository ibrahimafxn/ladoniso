import {
  IsArray,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  Matches,
  IsString,
} from 'class-validator';
import { Role } from '../../common/enums/roles.enum';

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  nom?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  prenom?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  // Le filtre par rôles attribuables (rolesNonAttribuables) reste dans le
  // service, après vérification d'autorisation — ici on garantit seulement
  // que ce sont bien des rôles connus.
  @IsOptional()
  @IsArray()
  @IsEnum(Role, { each: true })
  roles?: Role[];

  @IsOptional()
  @Matches(/^[A-Z][A-Z0-9_]{0,63}$/)
  fonctionPersonnel?: string | null;
}
