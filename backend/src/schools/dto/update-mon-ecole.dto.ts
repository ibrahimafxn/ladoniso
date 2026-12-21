import {
  ArrayNotEmpty,
  ArrayUnique,
  Allow,
  IsEnum,
  IsMongoId,
  IsEmail,
  IsArray,
  IsBoolean,
  ValidateIf,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Matches,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { EstTelephoneAfriqueOuest } from '../../common/validators/telephone-afrique-ouest.validator';
import { SCHOOL_THEME_PRESETS } from '../school.schema';
import type { SchoolThemePreset } from '../school.schema';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export class SchoolThemeDto {
  @IsOptional()
  @IsEnum(SCHOOL_THEME_PRESETS)
  preset?: SchoolThemePreset;

  @IsOptional() @Matches(HEX_COLOR_RE) primary?: string;
  @IsOptional() @Matches(HEX_COLOR_RE) primaryDark?: string;
  @IsOptional() @Matches(HEX_COLOR_RE) primaryLight?: string;
  @IsOptional() @Matches(HEX_COLOR_RE) secondary?: string;
  @IsOptional() @Matches(HEX_COLOR_RE) accent?: string;
  @IsOptional() @Matches(HEX_COLOR_RE) accentDark?: string;
  @IsOptional() @Matches(HEX_COLOR_RE) accentLight?: string;
  @IsOptional() @Matches(HEX_COLOR_RE) background?: string;
  @IsOptional() @Matches(HEX_COLOR_RE) surface?: string;
  @IsOptional() @Matches(HEX_COLOR_RE) surfaceAlt?: string;
  @IsOptional() @Matches(HEX_COLOR_RE) text?: string;
  @IsOptional() @Matches(HEX_COLOR_RE) textMuted?: string;
  @IsOptional() @Matches(HEX_COLOR_RE) border?: string;
  @IsOptional() @Matches(HEX_COLOR_RE) navBackground?: string;
  @IsOptional() @Matches(HEX_COLOR_RE) navBackgroundStrong?: string;
  @IsOptional() @Matches(HEX_COLOR_RE) navText?: string;
  @IsOptional() @Matches(HEX_COLOR_RE) navActiveText?: string;
  @IsOptional() @Matches(HEX_COLOR_RE) success?: string;
  @IsOptional() @Matches(HEX_COLOR_RE) warning?: string;
  @IsOptional() @Matches(HEX_COLOR_RE) danger?: string;
}

import type {
  RegimeEtablissement,
  TypeEtablissement,
  ZoneImplantation,
} from '../school.schema';

/**
 * Champs modifiables par le DIRECTEUR sur sa propre école.
 *
 * Volontairement restreint : le directeur ne peut PAS toucher à
 * `adminEmail`, `statut`, `trialEndsAt`, `setupToken`, `adminCompteActif`
 * — ces champs relèvent de l'administration SaaS DONISO. Il ne peut
 * pas non plus changer `pays` (fixé à CI).
 */
export class UpdateMonEcoleDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  planningActif?: boolean;
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  pointageActif?: boolean;

  @IsOptional()
  @IsString()
  @Length(1, 200)
  nom?: string;

  @IsOptional()
  @IsString()
  @Length(1, 120)
  ville?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  telephone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  adresse?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(120)
  emailEtablissement?: string;

  @IsOptional()
  @IsString()
  @MaxLength(180)
  siteWeb?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number | null;

  @IsOptional()
  @IsEnum(['non_renseignee', 'a_verifier', 'a_valider', 'validee'])
  statutGeolocalisation?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  sourceGeolocalisation?: string;

  @IsOptional()
  @IsEnum([
    'prescolaire',
    'maternelle',
    'maternelle_primaire',
    'primaire',
    'college',
    'lycee',
    'mixte',
  ])
  typeEtablissement?: TypeEtablissement;

  @IsOptional()
  @IsEnum([
    'prive_laic',
    'prive_catholique',
    'prive_protestant',
    'prive_musulman',
    'public',
    'communautaire',
  ])
  typeGestion?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  codeEtablissementMinisteriel?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  codeStatmen?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  numeroAgrement?: string;

  @IsOptional()
  @IsISO8601()
  dateOuverture?: string;

  @IsOptional()
  @IsEnum(['externat', 'demi_pension', 'internat', 'mixte'])
  regime?: RegimeEtablissement | null;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  codeIepp?: string;
  @IsOptional() @IsMongoId() ieppId?: string | null;
  @IsOptional() @IsMongoId() drenaId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  regionDrena?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  departement?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  sousPrefecture?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  commune?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  quartier?: string;

  @IsOptional()
  @IsEnum(['urbaine', 'periurbaine', 'rurale'])
  zoneImplantation?: ZoneImplantation | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  directeurNom?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  directeurTelephone?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(120)
  directeurEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  @EstTelephoneAfriqueOuest()
  whatsappNumero?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  logoMinioPath?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  loginMarketingMinioPath?: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => SchoolThemeDto)
  theme?: SchoolThemeDto | null;

  @IsOptional()
  @Allow()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsEnum(SCHOOL_THEME_PRESETS, { each: true })
  allowedThemePresets?: SchoolThemePreset[];
}
