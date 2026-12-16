import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  MaxLength,
  Max,
  Matches,
  Min,
} from 'class-validator';
import { MOYENS_VERSEMENT } from '../dossier-scolarite.schema';
import type { MoyenVersement } from '../dossier-scolarite.schema';

/**
 * Encaissement du premier versement des frais d'inscription, saisi par la
 * direction. La famille ne déclare jamais son propre paiement : ce serait
 * une attestation sans contrepartie, et le point de complétude qu'elle
 * alimente perdrait toute valeur.
 */
export class EnregistrerVersementDto {
  /** En francs CFA, entier : la monnaie n'a pas de centimes en usage. */
  @IsInt()
  @Min(1)
  montant: number;

  @IsIn(MOYENS_VERSEMENT)
  moyen: MoyenVersement;

  /** Référence Mobile Money, numéro de chèque ou de reçu papier. */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  reference?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(4)
  justificatifIndex?: number;

  /** Date d'encaissement si elle diffère du jour de la saisie. */
  @IsOptional()
  @IsISO8601()
  recuLe?: string;
}

export class RefuserJustificatifDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(300)
  motif: string;
}
