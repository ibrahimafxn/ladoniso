import { SCHOOL_LOGOS, type SchoolLogo } from '../school-logos';
import { IdentiteAdministrativeDto } from './identite-administrative.dto';
import { SCHOOL_TYPES } from '../school.schema';
import { IsIn } from 'class-validator';
import { Role } from '../../common/enums/roles.enum';
import { SCHOOL_MFA_ROLES } from '../../auth/school-mfa-policy';
import {
  IsUUID,
  IsBoolean,
  IsInt,
  IsMongoId,
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  Allow,
  IsEmail,
  IsEnum,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsString,
  Matches,
  MaxLength,
  Max,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { SCHOOL_THEME_PRESETS } from '../school.schema';
import type { SchoolThemePreset, TypeEtablissement } from '../school.schema';
import {
  CycleScolaire,
  NiveauSection,
  SerieLycee,
} from '../../sections/section.schema';
import { SchoolThemeDto } from './update-mon-ecole.dto';
import { ML_CYCLES } from '../education-profile-ml';

export class InitialClassDto {
  @IsString() @IsNotEmpty() @MaxLength(80) nom: string;
  @IsEnum(NiveauSection) niveau: NiveauSection;
  @IsOptional() @IsEnum(SerieLycee) serie?: SerieLycee;
  @IsInt() @Min(1) @Max(80) capacite: number;
}

/**
 * Fiche signalétique d'un établissement conforme au format STATMEN / MENA-CI.
 * Utilisée par le SUPER_ADMIN (concepteur DONISO) pour enrôler une école
 * directement sans flow d'auto-inscription par email.
 */
export class CreateSchoolDto extends IdentiteAdministrativeDto {
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(SCHOOL_MFA_ROLES, { each: true })
  mfaRequiredRoles?: Role[];

  // ── Identité ──────────────────────────────────────────────────────────────
  @IsString()
  @IsNotEmpty({ message: "Le nom de l'établissement est obligatoire." })
  @MaxLength(160)
  nom: string;

  @IsString()
  @IsNotEmpty({ message: 'La ville est obligatoire.' })
  @MaxLength(80)
  ville: string;

  @IsString()
  @IsOptional()
  @Matches(/^[a-zA-Z]{2}$/, { message: 'Utilisez le code pays à deux lettres.' })
  pays?: string;

  @IsEnum(SCHOOL_TYPES, {
    message: "Type d'établissement invalide.",
  })
  typeEtablissement: TypeEtablissement;

  // ── Administrateur initial ────────────────────────────────────────────────
  @IsEmail({}, { message: 'Email administrateur invalide.' })
  adminEmail: string;

  // ── Coordonnées ───────────────────────────────────────────────────────────
  @IsString()
  @IsOptional()
  @Matches(/^[+0-9 .()-]{6,20}$/, { message: 'Numéro de téléphone invalide.' })
  telephone?: string;

  @IsString()
  @IsOptional()
  @Matches(/^[+0-9 .()-]{6,24}$/, {
    message: 'Numéro WhatsApp invalide.',
  })
  whatsappNumero?: string;

  @IsString()
  @IsOptional()
  @MaxLength(255)
  adresse?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;

  // ── Référentiel administratif MENA-CI ─────────────────────────────────────
  /** Code IEPP de rattachement (ex : IEPP-ABJ-01-A). */
  @IsString()
  @IsOptional()
  @MinLength(4)
  @MaxLength(40)
  codeIepp?: string;

  /** Région DRENA de rattachement (ex : "Abidjan 1", "Bouaké"…). */
  @IsString()
  @IsOptional()
  @MaxLength(60)
  regionDrena?: string;

  /**
   * Référence vers un IEPP du référentiel territorial. Si fourni, le
   * couple (codeIepp, regionDrena) est dérivé du référentiel — ce qui
   * garantit la cohérence hiérarchique IEPP ⊂ DRENA. Prioritaire sur
   * les champs codeIepp/regionDrena saisis librement.
   */
  @IsMongoId()
  @IsOptional()
  ieppId?: string;

  @IsOptional() @IsMongoId() drenaId?: string;
  @IsOptional() @IsUUID() creationKey?: string;
  @IsOptional() @IsBoolean() isDemo?: boolean;
  @IsOptional() @IsBoolean() reporterInvitation?: boolean;
  @IsOptional() @IsIn(SCHOOL_LOGOS) logoCatalogue?: SchoolLogo;
  @IsOptional() @Matches(/^\d{4}-\d{4}$/) anneeScolaire?: string;
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsIn([...Object.values(CycleScolaire), ...ML_CYCLES], { each: true })
  cycles?: string[];
  @IsOptional() @IsBoolean() cpEnDeuxAns?: boolean;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => InitialClassDto)
  initialClasses?: InitialClassDto[];
  @IsOptional() @IsInt() @Min(1) @Max(90) trialDays?: number;

  // ── Compte de connexion ADMIN (facultatif) ────────────────────────────────
  /**
   * Si fourni, un compte utilisateur de rôle ADMIN est créé en même temps
   * que l'école, rattaché à celle-ci (email = adminEmail). Sinon la direction
   * reçoit une invitation après validation de la transaction.
   */
  @IsString()
  @IsOptional()
  @MinLength(12, {
    message:
      'Le mot de passe administrateur doit faire au moins 12 caractères.',
  })
  @MaxLength(72)
  adminPassword?: string;

  @IsString()
  @IsOptional()
  @MaxLength(80)
  adminNom?: string;

  @IsString()
  @IsOptional()
  @MaxLength(80)
  adminPrenom?: string;

  // ── Identité visuelle initiale ───────────────────────────────────────────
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
