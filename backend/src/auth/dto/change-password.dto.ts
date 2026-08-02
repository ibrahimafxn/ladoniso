import { IsOptional, IsString, MinLength } from 'class-validator';
import { IsStrongPassword } from '../../common/validators/strong-password.validator';

export class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  currentPassword: string;

  @IsString()
  @IsStrongPassword()
  newPassword: string;

  @IsOptional()
  @IsString()
  refresh_token?: string;
}
