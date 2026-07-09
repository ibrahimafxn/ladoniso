import { IsEnum, IsInt, IsOptional, IsNumber, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';
import type { PlanAbonnement } from '../subscription.schema';

/**
 * Octroi manuel d'un abonnement par le SUPER_ADMIN (hors flux CinetPay) :
 * partenariat, pilote gratuit, régularisation.
 */
export class GrantSubscriptionDto {
  @IsEnum(['standard', 'premium'], { message: 'Plan invalide.' })
  plan: PlanAbonnement;

  @Type(() => Number)
  @IsInt()
  @Min(1, { message: 'La durée doit être d’au moins 1 jour.' })
  @Max(3650, { message: 'La durée ne peut pas dépasser 10 ans.' })
  dureeJours: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  montant?: number;
}
