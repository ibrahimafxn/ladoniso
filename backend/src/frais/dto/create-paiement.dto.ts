import {
  IsEnum,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { MOYENS_PAIEMENT_FINANCIERS } from '../tarification.types';
import type { MoyenPaiementFinancier } from '../tarification.types';

export class CreatePaiementDto {
  @IsMongoId()
  fraisId: string;

  @IsNumber()
  @Min(0.01)
  montant: number;

  @IsEnum(MOYENS_PAIEMENT_FINANCIERS)
  modePaiement: MoyenPaiementFinancier;

  @IsOptional()
  @IsString()
  reference?: string;
}
