import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export const ANNEE_SCOLAIRE_RE = /^\d{4}-\d{4}$/;

export class PeriodeScolaireDto {
  @IsString()
  @MaxLength(12)
  code: string;

  @IsString()
  @MaxLength(80)
  libelle: string;

  @IsISO8601({ strict: true })
  dateDebut: string;

  @IsISO8601({ strict: true })
  dateFin: string;
}

export class AnneeScolaireConfigDto {
  @Matches(ANNEE_SCOLAIRE_RE, {
    message: 'code doit être au format "2026-2027"',
  })
  code: string;

  @IsEnum(['preparation', 'active', 'cloturee', 'archivee'])
  statut: 'preparation' | 'active' | 'cloturee' | 'archivee';

  @IsISO8601({ strict: true })
  dateDebut: string;

  @IsISO8601({ strict: true })
  dateFin: string;

  @IsBoolean()
  verrouillee: boolean;

  @IsArray()
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => PeriodeScolaireDto)
  periodes: PeriodeScolaireDto[];
}

export class UpdateAnneesScolairesDto {
  @IsOptional()
  @Matches(ANNEE_SCOLAIRE_RE, {
    message: 'anneeScolaireActive doit être au format "2026-2027"',
  })
  anneeScolaireActive?: string;

  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => AnneeScolaireConfigDto)
  anneesScolaires: AnneeScolaireConfigDto[];
}
