import { IsEnum, IsMongoId, IsOptional, IsString } from 'class-validator';
import { StatutPresenceActivite } from '../presence-activite.schema';

export class PresenceActiviteEntryDto {
  @IsMongoId()
  eleveId: string;

  @IsEnum(StatutPresenceActivite)
  statut: StatutPresenceActivite;

  @IsOptional()
  @IsString()
  note?: string;
}
