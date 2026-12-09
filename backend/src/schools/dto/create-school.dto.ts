import {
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
import { SchoolThemeDto } from './update-mon-ecole.dto';

/**
 * Fiche signalétique d'un établissement conforme au format STATMEN / MENA-CI.
 * Utilisée par le SUPER_ADMIN (concepteur DONISO) pour enrôler une école
 * directement sans flow d'auto-inscription par email.
 */
export class CreateSchoolDto {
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
  pays?: string;

  @IsEnum(
    [
      'prescolaire',
      'maternelle',
      'maternelle_primaire',
      'primaire',
      'college',
      'lycee',
      'mixte',
    ],
    {
      message: "Type d'établissement invalide.",
    },
  )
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
  /** Type de gestion STATMEN — distingue privé/public/communautaire. */
  @IsEnum(
    [
      'prive_laic',
      'prive_catholique',
      'prive_protestant',
      'prive_musulman',
      'public',
      'communautaire',
    ],
    {
      message: 'Type de gestion invalide.',
    },
  )
  @IsOptional()
  typeGestion?: string;

  /** Numéro d'agrément MENA (privés uniquement) — facultatif à la création. */
  @IsString()
  @IsOptional()
  @MaxLength(60)
  numeroAgrement?: string;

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
  @IsString()
  @IsOptional()
  ieppId?: string;

  // ── Compte de connexion ADMIN (facultatif) ────────────────────────────────
  /**
   * Si fourni, un compte utilisateur de rôle ADMIN est créé en même temps
   * que l'école, rattaché à celle-ci (email = adminEmail). Sinon l'école
   * est créée sans compte de connexion (à provisionner ultérieurement).
   */
  @IsString()
  @IsOptional()
  @MinLength(8, {
    message: 'Le mot de passe administrateur doit faire au moins 8 caractères.',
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
