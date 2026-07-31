import { IsEnum, IsOptional, IsString } from 'class-validator';
import { EtatRepas } from '../cantine-repas.schema';

export class SaisirRepasDto {
  @IsEnum(EtatRepas)
  etat: EtatRepas;

  @IsOptional()
  @IsString()
  notes?: string | null;
}
