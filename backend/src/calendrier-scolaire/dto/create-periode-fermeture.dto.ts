import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import { TypeFermeture } from '../periode-fermeture.schema';

export class CreatePeriodeFermetureDto {
  @IsString()
  @IsNotEmpty()
  anneeScolaireCode: string;

  @IsString()
  @IsNotEmpty()
  libelle: string;

  @IsEnum(TypeFermeture)
  type: TypeFermeture;

  @IsDateString()
  dateDebut: string;

  @IsDateString()
  dateFin: string;

  @IsOptional()
  @IsBoolean()
  recurrenceAnnuelle?: boolean;

  @IsOptional()
  @IsBoolean()
  excluPresences?: boolean;

  @IsOptional()
  @IsBoolean()
  visibleAgenda?: boolean;
}
