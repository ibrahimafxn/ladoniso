import { IsString, MaxLength, MinLength } from 'class-validator';

export class ConfirmerSuppressionDossierDto {
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  password: string;
}
