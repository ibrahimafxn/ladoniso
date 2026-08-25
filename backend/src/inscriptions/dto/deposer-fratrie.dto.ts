import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsString,
  Length,
  ValidateNested,
} from 'class-validator';
import { DeposerDossierDto } from './deposer-dossier.dto';

/**
 * Lot familial de dossiers enfants.
 *
 * Le client ne fournit jamais `groupeFratrieId`. Le serveur le construit à
 * partir du compte parent, de l'école et d'une clé stable du lot.
 */
export class DeposerFratrieDto {
  @IsString()
  @Length(16, 128)
  idempotencyKey: string;

  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => DeposerDossierDto)
  dossiers: DeposerDossierDto[];
}
