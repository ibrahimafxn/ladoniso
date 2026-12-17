import { IsInt, Min, IsEnum, IsOptional, IsString } from 'class-validator';
import { EtatRepas } from '../cantine-repas.schema';

export class SaisirRepasDto {
  @IsOptional() @IsInt() @Min(0) revision?: number;

  @IsEnum(EtatRepas)
  etat: EtatRepas;

  @IsOptional()
  @IsString()
  notes?: string | null;
}
