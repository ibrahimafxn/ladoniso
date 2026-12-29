import {
  IsEnum,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  FORMULES_TARIFAIRES,
  MOYENS_PAIEMENT_FINANCIERS,
  NIVEAUX_TARIFAIRES,
  PLANS_PAIEMENT,
  TYPES_DEMANDE_FINANCIERS,
} from '../tarification.types';
import type {
  FormuleTarifaire,
  MoyenPaiementFinancier,
  NiveauTarifaire,
  PlanPaiement,
  TypeDemandeFinancier,
} from '../tarification.types';

export class GenererEngagementFinancierDto {
  @IsMongoId()
  eleveId: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{4}$/)
  anneeScol: string;

  @IsEnum(TYPES_DEMANDE_FINANCIERS)
  typeDemande: TypeDemandeFinancier;

  @IsEnum(NIVEAUX_TARIFAIRES)
  niveauCode: NiveauTarifaire;

  @IsEnum(FORMULES_TARIFAIRES)
  formule: FormuleTarifaire;

  @IsEnum(PLANS_PAIEMENT)
  planPaiement: PlanPaiement;

  @IsOptional()
  @IsEnum(MOYENS_PAIEMENT_FINANCIERS)
  moyenPaiementPrefere?: MoyenPaiementFinancier;

  @IsOptional()
  @IsMongoId()
  foyerId?: string;

  @IsOptional()
  @IsMongoId()
  dossierId?: string;

  @IsOptional()
  @IsMongoId()
  payeurPrincipalId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  signataireNom?: string;
}
