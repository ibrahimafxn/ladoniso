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
  @IsEnum(['cinetpay', 'paystack', 'paydunya'])
  provider?: 'cinetpay' | 'paystack' | 'paydunya';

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

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(99)
  tauxCommissionPaydunya?: number;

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

  /** PayDunya — Fournis uniquement pour changer la valeur. */
  @IsOptional()
  @IsString()
  @Length(4, 200)
  paydunyaMasterKey?: string;

  @IsOptional()
  @IsString()
  @Length(4, 200)
  paydunyaPrivateKey?: string;

  @IsOptional()
  @IsString()
  @Length(4, 200)
  paydunyaToken?: string;

  /** PayDunya sandbox/test — séparé du compte production. */
  @IsOptional()
  @IsString()
  @Length(4, 200)
  paydunyaSandboxMasterKey?: string;

  @IsOptional()
  @IsString()
  @Length(4, 200)
  paydunyaSandboxPrivateKey?: string;

  @IsOptional()
  @IsString()
  @Length(4, 200)
  paydunyaSandboxToken?: string;

  /** PayDunya production/live — compte marchand validé. */
  @IsOptional()
  @IsString()
  @Length(4, 200)
  paydunyaProductionMasterKey?: string;

  @IsOptional()
  @IsString()
  @Length(4, 200)
  paydunyaProductionPrivateKey?: string;

  @IsOptional()
  @IsString()
  @Length(4, 200)
  paydunyaProductionToken?: string;
}
