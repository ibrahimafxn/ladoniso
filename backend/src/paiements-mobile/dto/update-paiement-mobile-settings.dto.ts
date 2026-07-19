import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  Length,
} from 'class-validator';

export class UpdatePaiementMobileSettingsDto {
  @IsOptional()
  @IsBoolean()
  actif?: boolean;

  @IsOptional()
  @IsEnum(['sandbox', 'production'])
  mode?: 'sandbox' | 'production';

  /** Fournis uniquement pour changer la valeur — omis pour la conserver telle quelle. */
  @IsOptional()
  @IsString()
  @Length(4, 200)
  cinetpayApiKey?: string;

  @IsOptional()
  @IsString()
  @Length(1, 100)
  cinetpaySiteId?: string;

  @IsOptional()
  @IsString()
  @Length(4, 200)
  cinetpaySecretKey?: string;
}
