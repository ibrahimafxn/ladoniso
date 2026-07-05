import {
  IsEnum,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { NiveauSection } from '../../sections/section.schema';

export class CreateCompetenceRefDto {
  @IsMongoId()
  ecoleId: string;

  @IsEnum(NiveauSection)
  niveau: NiveauSection;

  @IsString()
  domaine: string;

  @IsString()
  libelle: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  ordre?: number;
}
