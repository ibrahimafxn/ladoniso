import { Type } from 'class-transformer';
import {
  IsArray,
  ArrayNotEmpty,
  ArrayUnique,
  IsBoolean,
  IsDate,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  Min,
  ValidateNested,
} from 'class-validator';
import type { TypeDemande } from '../dossier-scolarite.schema';
import { NIVEAUX_INSCRIPTION } from './deposer-dossier.dto';
import { EstAnneeScolaire } from '../../common/validators/annee-scolaire.validator';

/** Barème des frais d'inscription d'une campagne, en francs CFA. */
export class FraisInscriptionDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  INSCRIPTION?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  REINSCRIPTION?: number;
}

export class DefinirCampagneDto {
  /**
   * Deux années CONSÉCUTIVES, pas deux nombres.
   *
   * Le format seul acceptait « 2026-2030 » ou « 2027-2026 » : une campagne
   * ainsi enregistrée ne correspond à l'année d'aucun dossier, et le portail
   * public reste muet sans que rien ne le signale.
   */
  @EstAnneeScolaire()
  @IsNotEmpty()
  anneeScol: string;

  @IsOptional()
  @IsBoolean()
  ouverte?: boolean;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  dateOuverture?: Date | null;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  dateFermeture?: Date | null;

  /**
   * Montants attendus par type d'entrée, en francs CFA entiers.
   *
   * Le contrôle est volontairement large : les écoles pratiquent des
   * arrangements, et le logiciel n'a pas à trancher un barème. Il refuse
   * seulement l'absurde — un montant négatif.
   */
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => FraisInscriptionDto)
  fraisInscription?: FraisInscriptionDto;

  /** Une sélection explicite contient au moins un type. */
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsIn(['INSCRIPTION', 'REINSCRIPTION'], { each: true })
  typesDemandeOuverts?: TypeDemande[];

  /**
   * Vide ou absent = cursus à CP unique. CP1 et CP2 nécessitent une sélection explicite.
   *
   * Contraint au référentiel : un niveau mal orthographié n'ouvrait aucune
   * inscription tout en affichant une campagne « ouverte ».
   */
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(NIVEAUX_INSCRIPTION, { each: true })
  niveauxOuverts?: string[];
}
