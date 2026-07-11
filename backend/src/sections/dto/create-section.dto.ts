import {
  IsEnum,
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { NiveauSection, SerieLycee } from '../section.schema';

export class CreateSectionDto {
  @IsOptional()
  @IsMongoId()
  ecoleId?: string;

  @IsString()
  @IsNotEmpty()
  nom: string;

  @IsEnum(NiveauSection)
  niveau: NiveauSection;

  @IsOptional()
  @IsEnum(SerieLycee)
  serie?: SerieLycee;

  @IsOptional()
  @IsMongoId()
  enseignantId?: string;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(80)
  capacite?: number;

  @IsString()
  @IsNotEmpty()
  anneeScol: string;
}
