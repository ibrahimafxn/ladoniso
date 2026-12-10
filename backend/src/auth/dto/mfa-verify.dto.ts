import { IsOptional, IsString, Matches } from 'class-validator';

export class MfaVerifyDto {
  @IsOptional()
  @IsString()
  @Matches(/^\d{6}$/)
  totp_code?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Fa-f0-9]{5}(?:-[A-Fa-f0-9]{5}){3}$/)
  recovery_code?: string;

  @IsOptional()
  @IsString()
  user_id?: string;

  @IsOptional()
  @IsString()
  refresh_token?: string;
}
