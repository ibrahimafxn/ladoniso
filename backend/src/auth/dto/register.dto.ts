import {
  IsEmail,
  IsString,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  Matches,
} from 'class-validator';
import { Role } from '../../common/enums/roles.enum';
import { IsStrongPassword } from '../../common/validators/strong-password.validator';

export class RegisterDto {
  @IsEmail()
  email: string;

  @IsString()
  @IsStrongPassword()
  password: string;

  @IsArray()
  @IsEnum(Role, { each: true })
  roles: Role[];

  @IsString()
  @IsNotEmpty()
  ecoleId: string;

  @IsOptional()
  @IsString()
  nom?: string;

  @IsOptional()
  @IsString()
  prenom?: string;

  @IsOptional()
  @Matches(/^[A-Z][A-Z0-9_]{0,63}$/)
  fonctionPersonnel?: string | null;
}
