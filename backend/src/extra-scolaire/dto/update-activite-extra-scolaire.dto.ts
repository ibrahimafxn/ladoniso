import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { CreneauActiviteExtraScolaireDto } from './create-activite-extra-scolaire.dto';
import {
  CategorieActiviteExtraScolaire,
  StatutActiviteExtraScolaire,
} from '../extra-scolaire.schema';

export class UpdateActiviteExtraScolaireDto {
  @IsOptional()
  @IsString()
  nom?: string;

  @IsOptional()
  @IsEnum(CategorieActiviteExtraScolaire)
  categorie?: CategorieActiviteExtraScolaire;

  @IsOptional()
  @IsString()
  description?: string | null;

  @IsOptional()
  @IsString()
  lieu?: string | null;

  @IsOptional()
  @IsString()
  encadrant?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(7)
  @IsString({ each: true })
  jours?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(14)
  @ValidateNested({ each: true })
  @Type(() => CreneauActiviteExtraScolaireDto)
  creneaux?: CreneauActiviteExtraScolaireDto[];

  @IsOptional()
  @IsString()
  heureDebut?: string | null;

  @IsOptional()
  @IsString()
  heureFin?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  capacite?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  cout?: number;

  @IsOptional()
  @IsEnum(StatutActiviteExtraScolaire)
  statut?: StatutActiviteExtraScolaire;
}
