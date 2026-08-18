import {
  IsDateString,
  IsEnum,
  IsMongoId,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { SessionPresence } from '../presence.schema';

export class CreateAbsenceJustificationDto {
  @IsMongoId()
  eleveId: string;

  @IsDateString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'La date doit être au format YYYY-MM-DD',
  })
  date: string;

  @IsOptional()
  @IsEnum(SessionPresence)
  session?: SessionPresence;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}
