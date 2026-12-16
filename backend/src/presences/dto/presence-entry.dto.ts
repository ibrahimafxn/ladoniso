import {
  IsBoolean,
  IsEnum,
  IsMongoId,
  IsOptional,
  IsString,
} from 'class-validator';
import { StatutPresence, SessionPresence } from '../presence.schema';

export class PresenceEntryDto {
  @IsMongoId()
  eleveId: string;

  @IsEnum(StatutPresence)
  statut: StatutPresence;

  @IsOptional()
  @IsEnum(SessionPresence)
  session?: SessionPresence;

  @IsOptional()
  @IsBoolean()
  enRetard?: boolean;

  @IsOptional()
  @IsString()
  note?: string;
}
