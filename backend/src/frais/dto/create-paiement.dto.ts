import {
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class CreatePaiementDto {
  @IsMongoId()
  fraisId: string;

  @IsNumber()
  @Min(0.01)
  montant: number;

  @IsString()
  @IsNotEmpty()
  modePaiement: string;

  @IsOptional()
  @IsString()
  reference?: string;
}
