import {
  IsEnum,
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import type { TypeFrais } from '../frais.schema';

const TYPES_FRAIS: TypeFrais[] = [
  'INSCRIPTION',
  'MENSUALITE',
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
  anneeScol: string;

  @IsOptional()
  @IsString()
  dateEcheance?: string;
}
