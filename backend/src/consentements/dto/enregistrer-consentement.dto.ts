import {
  IsBoolean,
  IsIn,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { TYPES_CONSENTEMENT } from '../consentement.schema';
import type { TypeConsentement } from '../consentement.schema';
import {
  CODES_DOCUMENT_ECOLE,
  type CodeDocumentEcole,
} from '../document-ecole.schema';

export class EnregistrerConsentementDto {
  @IsMongoId()
  eleveId: string;

  @IsIn([...TYPES_CONSENTEMENT])
  type: TypeConsentement;

  /** `false` est un REFUS explicite, distinct d'une absence de réponse. */
  @IsBoolean()
  accord: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  signataireNom?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  preuve?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  motif?: string;

  /**
   * Seuil de fièvre du consentement `ADMINISTRATION_DOLIPRANE`. Borné : une
   * valeur hors plage physiologique rendrait l'autorisation soit
   * inopérante, soit dangereuse.
   */
  @IsOptional()
  @IsNumber()
  @Min(37)
  @Max(41)
  seuilTemperature?: number;
}

export class RetirerConsentementDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  motif?: string;
}

export class DefinirDocumentEcoleDto {
  @IsIn([...CODES_DOCUMENT_ECOLE])
  code: CodeDocumentEcole;

  @IsString()
  @MaxLength(60)
  version: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  minioPath?: string;
}
