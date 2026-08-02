import { IsArray, IsDateString, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { PresenceActiviteEntryDto } from './presence-activite-entry.dto';

export class SignerPresencesActiviteDto {
  @IsDateString()
  date: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PresenceActiviteEntryDto)
  entries: PresenceActiviteEntryDto[];
}
