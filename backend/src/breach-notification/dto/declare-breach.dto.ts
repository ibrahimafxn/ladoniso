import {
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { BREACH_GRAVITES } from '../breach-incident.schema';
import type { BreachGravite } from '../breach-incident.schema';

export class DeclareBreachDto {
  @IsString()
  @IsNotEmpty()
  description: string;

  @IsIn(BREACH_GRAVITES)
  gravite: BreachGravite;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  categoriesDonnees?: string[];

  @IsOptional()
  @IsInt()
  @Min(0)
  personnesAffecteesEstimation?: number;
}
