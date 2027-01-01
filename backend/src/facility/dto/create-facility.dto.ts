import { PartialType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsString,
  IsOptional,
  IsEnum,
  IsNumber,
  IsInt,
  Matches,
  ValidateIf,
  IsArray,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  TypeLocal,
  EtatLocal,
  SousTypeLocal,
  UsageLocal,
  NiveauUrgenceInfrastructure,
} from '../facility.schema';

export class EquipementLocalDto {
  @IsString()
  @Matches(/\S/)
  nom: string;

  @IsInt()
  @Min(1)
  quantite: number;

  @IsEnum(EtatLocal)
  etat: EtatLocal;
}

export class CreateFacilityDto {
  @IsString()
  @Matches(/\S/)
  nom: string;

  @IsEnum(TypeLocal)
  type: TypeLocal;

  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(SousTypeLocal)
  sousType?: SousTypeLocal;

  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(UsageLocal)
  usage?: UsageLocal;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  superficie?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  capacite?: number;

  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(EtatLocal)
  etat?: EtatLocal;

  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @IsString({ each: true })
  equipements?: string[];

  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => EquipementLocalDto)
  equipementsDetails?: EquipementLocalDto[];

  @IsOptional()
  @IsString()
  site?: string;

  @IsOptional()
  @IsString()
  commentaires?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  besoinUrgent?: boolean;

  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(NiveauUrgenceInfrastructure)
  niveauUrgence?: NiveauUrgenceInfrastructure;

  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @IsString({ each: true })
  photosJustificatives?: string[];
}

export class UpdateFacilityDto extends PartialType(CreateFacilityDto, {
  skipNullProperties: false,
}) {}
