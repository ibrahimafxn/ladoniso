import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsInt,
  IsObject,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { FORMULES_TARIFAIRES, NIVEAUX_TARIFAIRES } from '../tarification.types';
import type { FormuleTarifaire, NiveauTarifaire } from '../tarification.types';

class EcheanceEcoleDto {
  @Matches(/^(MOIS_JUIN|M\d\d|T[123]|ANNUEL)$/) code: string;
  @IsInt() @Min(0) @Max(999999999) montant: number;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) dateLimite: string;
}

class FormuleEcoleDto {
  @IsIn(FORMULES_TARIFAIRES) formule: FormuleTarifaire;
  @IsBoolean() juinInscription: boolean;
  @IsArray()
  @ArrayMinSize(13)
  @ArrayMaxSize(14)
  @Type(() => EcheanceEcoleDto)
  @ValidateNested({ each: true })
  echeances: EcheanceEcoleDto[];
}

class NiveauEcoleDto {
  @IsIn(NIVEAUX_TARIFAIRES) niveau: NiveauTarifaire;
  @IsInt() @Min(0) @Max(999999999) inscription: number;
  @IsInt() @Min(0) @Max(999999999) reinscription: number;
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(2)
  @Type(() => FormuleEcoleDto)
  @ValidateNested({ each: true })
  formules: FormuleEcoleDto[];
}

class RemisesDto {
  @IsInt() @Min(0) @Max(999999999) MENSUEL: number;
  @IsInt() @Min(0) @Max(999999999) TRIMESTRIEL: number;
  @IsInt() @Min(0) @Max(999999999) ANNUEL: number;
}

class FratrieDto {
  @IsBoolean() active: boolean;
  @IsInt() @Min(2) @Max(100) seuilEnfants: number;
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => RemisesDto)
  montantParPlan: RemisesDto;
}

class RetardDto {
  @IsBoolean() active: boolean;
  @IsInt() @Min(0) @Max(999999999) montant: number;
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) heureLimite: string;
  @IsInt() @Min(0) @Max(1440) toleranceMinutes: number;
}

export class GrilleEcoleDto {
  @Matches(/^\d{4}-\d{4}$/) anneeScol: string;
  @IsInt() @Min(0) versionBase: number;
  @IsBoolean() publier: boolean;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(NIVEAUX_TARIFAIRES.length)
  @Type(() => NiveauEcoleDto)
  @ValidateNested({ each: true })
  niveaux: NiveauEcoleDto[];
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => FratrieDto)
  remiseFratrie: FratrieDto;
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => RetardDto)
  penaliteRetard: RetardDto;
}
