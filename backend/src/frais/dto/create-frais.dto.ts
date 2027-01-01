import {
  IsEnum,
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Min,
} from 'class-validator';
import type { TypeFrais } from '../frais.schema';

export const TYPES_FRAIS: TypeFrais[] = [
  'INSCRIPTION',
  'MENSUALITE',
  'PENALITE',
  'SORTIE',
  'MATERIEL',
  'CANTINE',
  'AUTRE',
];

export class CreateFraisDto {
  @IsMongoId()
  eleveId: string;

  @IsString()
  @IsNotEmpty()
  libelle: string;

  @IsEnum(TYPES_FRAIS)
  type: TypeFrais;

  @IsNumber()
  @Min(0)
  montantDu: number;

  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{4}$/)
  anneeScol: string;

  @IsOptional()
  @IsString()
  dateEcheance?: string;
}
