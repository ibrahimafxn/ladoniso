import {
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';

export class UpdatePaiementMobileSettingsDto {
  @IsOptional()
  @IsBoolean()
  actif?: boolean;

  @IsOptional()
  @IsEnum(['sandbox', 'production'])
  mode?: 'sandbox' | 'production';

  @IsOptional()
  @IsEnum(['cinetpay', 'paystack'])
  provider?: 'cinetpay' | 'paystack';

  @IsOptional()
  @IsBoolean()
  fraisSupportesParParents?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(99)
  tauxCommissionCinetpay?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(99)
  tauxCommissionPaystack?: number;

  /** CinetPay — Fournis uniquement pour changer la valeur — omis pour la conserver telle quelle. */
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

  /** Paystack — Fournis uniquement pour changer la valeur. */
  @IsOptional()
  @IsString()
  @Length(4, 200)
  paystackSecretKey?: string;

  @IsOptional()
  @IsString()
  @Length(4, 200)
  paystackPublicKey?: string;
}
