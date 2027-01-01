import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  ValidateIf,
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

  @IsDateString({ strict: true })
  dateDebut: string;

  @IsDateString({ strict: true })
  dateFin: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  recurrenceAnnuelle?: boolean;

  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  excluPresences?: boolean;

  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  visibleAgenda?: boolean;
}
