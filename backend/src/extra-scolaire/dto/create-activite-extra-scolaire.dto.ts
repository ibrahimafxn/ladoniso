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
import { CategorieActiviteExtraScolaire } from '../extra-scolaire.schema';

export class CreneauActiviteExtraScolaireDto {
  @IsString()
  jour: string;

  @IsString()
  heureDebut: string;

  @IsString()
  heureFin: string;
}

export class CreateActiviteExtraScolaireDto {
  @IsString()
  nom: string;

  @IsOptional()
  @IsEnum(CategorieActiviteExtraScolaire)
  categorie?: CategorieActiviteExtraScolaire;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  lieu?: string;

  @IsOptional()
  @IsString()
  encadrant?: string;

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
  heureDebut?: string;

  @IsOptional()
  @IsString()
  heureFin?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  capacite?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  cout?: number;
}
